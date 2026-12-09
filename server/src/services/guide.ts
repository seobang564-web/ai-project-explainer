// 文件讲解：告诉学生项目里每个文件是干嘛的、文件之间谁用到了谁。
//
//   - "每个文件是干嘛的"：Haiku 给每个文件写的摘要（存在 ProjectFile.summary）。
//     全景图、按功能追踪已经写过的直接复用，没写过的在这里补上。
//   - "谁用到了谁"：按规则读代码里的 import 语句得到（见 relations.ts），不让 AI 猜。
//     规则不支持的语言才退回去用 AI 摘要里写的依赖，而且只保留项目里确实存在的文件。
//
// 一个项目只生成一次，结果存库。
import { AiError, describeAiError, type AiUsage } from "../lib/anthropic";
import { prisma } from "../lib/prisma";
import { isUniqueViolation, loadProject, summarizeFiles, type FileSummary } from "./overview";
import { findImportRelations, hasImportRules, matchSummaryDependencies, type FileRelation } from "./relations";
import type { StartResult, UsageGate } from "./usage";

// 进度阶段。summarizing 后面是"已完成批数/总批数"
type GuideStage = "reading" | `summarizing:${number}/${number}` | "relating";

async function generate(projectId: string): Promise<void> {
  const project = await loadProject(projectId);
  if (!project) return;

  const setStage = (stage: GuideStage) => prisma.fileGuide.update({ where: { projectId }, data: { stage } });
  const addUsage = async (usage: AiUsage) => {
    await prisma.fileGuide.update({
      where: { projectId },
      data: { inputTokens: { increment: usage.inputTokens }, outputTokens: { increment: usage.outputTokens } },
    });
  };

  // 1. 给每个文件写摘要（已经有的不会重写）
  await setStage("reading");
  const { summaries } = await summarizeFiles(project, addUsage, (done, total) => setStage(`summarizing:${done}/${total}`));
  if (summaries.size === 0) throw new AiError("没能读懂这个项目的任何文件，请重试");

  // 2. 找出文件之间的引用关系
  await setStage("relating");
  const paths = project.files.map((f) => f.path);
  const relations: FileRelation[] = findImportRelations(project.files);
  for (const file of project.files) {
    if (hasImportRules(file.path)) continue;
    const summary = summaries.get(file.path);
    if (summary) relations.push(...matchSummaryDependencies(file.path, summary.dependsOn, paths));
  }

  await prisma.fileGuide.update({
    where: { projectId },
    data: { status: "done", stage: "", relations: JSON.stringify(relations), error: null },
  });
}

// 开始生成。已经生成过、或者正在生成，就什么都不做。调用前要先确认项目属于当前用户。
export async function startGuide(projectId: string, gate: UsageGate): Promise<StartResult> {
  const existing = await prisma.fileGuide.findUnique({ where: { projectId }, select: { status: true } });
  if (existing && existing.status !== "failed") return "exists";
  // 到这里才是真的要让 AI 干活了：先占一次今天的分析次数
  if (!(await gate.reserve())) return "limit";
  if (!existing) {
    try {
      await prisma.fileGuide.create({ data: { projectId, status: "running", stage: "reading" } });
    } catch (err) {
      await gate.refund();
      if (isUniqueViolation(err)) return "exists"; // 两个请求同时到达，另一个已经开始了
      throw err;
    }
  } else {
    const claimed = await prisma.fileGuide.updateMany({
      where: { projectId, status: "failed" },
      data: { status: "running", stage: "reading", error: null },
    });
    if (claimed.count === 0) {
      await gate.refund();
      return "exists";
    }
  }
  void (async () => {
    try {
      await generate(projectId);
      await gate.commit();
    } catch (err) {
      await gate.refund(); // 没做成，不算次数
      console.error("[guide] failed", projectId, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      await prisma.fileGuide
        .update({ where: { projectId }, data: { status: "failed", stage: "", error: describeAiError(err) } })
        .catch(() => undefined);
    }
  })();
  return "started";
}

function parseSummary(json: string | null): FileSummary | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as FileSummary;
  } catch {
    return null;
  }
}

export function parseRelations(json: string | null): FileRelation[] {
  if (!json) return [];
  try {
    return JSON.parse(json) as FileRelation[];
  } catch {
    return [];
  }
}

// 文件讲解的状态和内容；还没生成过时返回 null。
// 每个文件带上：作用、关键部分、它用到了谁（uses）、谁用到了它（usedBy）。
export async function getGuide(projectId: string) {
  const row = await prisma.fileGuide.findUnique({ where: { projectId } });
  if (!row) return null;
  const base = {
    status: row.status as "running" | "done" | "failed",
    stage: row.stage,
    error: row.error,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
  };
  if (row.status !== "done") return { ...base, files: [] };

  const files = await prisma.projectFile.findMany({
    where: { projectId },
    orderBy: { path: "asc" },
    select: { id: true, path: true, language: true, lineCount: true, summary: true },
  });
  const idByPath = new Map(files.map((f) => [f.path, f.id]));
  const uses = new Map<string, { fileId: string; path: string; line: number | null; source: string }[]>();
  const usedBy = new Map<string, { fileId: string; path: string; line: number | null; source: string }[]>();
  const push = (map: typeof uses, key: string, other: string, r: FileRelation) => {
    const fileId = idByPath.get(other);
    if (!fileId) return;
    const list = map.get(key) ?? [];
    list.push({ fileId, path: other, line: r.line, source: r.source });
    map.set(key, list);
  };
  for (const r of parseRelations(row.relations)) {
    push(uses, r.from, r.to, r);
    push(usedBy, r.to, r.from, r); // 这里的行号是"对方文件"里引入本文件的那一行
  }

  return {
    ...base,
    files: files.map((f) => {
      const summary = parseSummary(f.summary);
      return {
        id: f.id,
        path: f.path,
        language: f.language,
        lineCount: f.lineCount,
        // 很大的数据文件、空文件，AI 没有读内容，这里就是 null
        purpose: summary?.purpose ?? null,
        keyParts: summary?.keyParts ?? [],
        uses: uses.get(f.path) ?? [],
        usedBy: usedBy.get(f.path) ?? [],
      };
    }),
  };
}

// 服务器启动时调用：上次还没跑完服务器就停了的任务，标记为失败，让用户可以重试
export async function markInterruptedGuides(): Promise<void> {
  await prisma.fileGuide.updateMany({
    where: { status: "running" },
    data: { status: "failed", stage: "", error: "生成过程被中断了，请重试" },
  });
}
