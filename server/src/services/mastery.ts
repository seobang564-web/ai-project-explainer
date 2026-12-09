// 掌握度地图：哪些模块已经掌握、哪些是盲区。
//
// 模块来自全景图（每个模块属于六层之一：界面、服务端、数据库、第三方服务、配置和构建、其他）。
// 掌握度不靠 AI 打分，而是按学生自己留下的三种记录算出来的：
//   选择题（答对 / 答错）、答辩模拟的每一问（老师的评价）、小改动任务（有没有通过）。
// 每条记录都指向一个代码文件，所以只要知道"每个文件属于哪个模块"，就能把记录归到模块上。
// 这个归属关系第一次打开地图时让 Haiku 分一次，存进 MasteryMap 表，之后复用。
import { z } from "zod";
import { AiError, askJson, countRequestTokens, describeAiError, MODELS, REQUEST_TOKEN_BUDGET } from "../lib/anthropic";
import { prisma } from "../lib/prisma";
import type { ConceptContent } from "./concepts";
import { attr, DATA_NOTICE, isUniqueViolation, normalizePath, type FileSummary, type OverviewContent } from "./overview";
import type { TaskVerdict } from "./tasks";

type Module = OverviewContent["modules"][number];
export type Layer = Module["layer"];

// ---------- 第一步：每个文件属于哪个模块 ----------

const assignSchema = z.object({
  files: z
    .array(
      z.object({
        path: z.string().describe("文件路径，必须和材料里的写法完全一致"),
        moduleId: z.string().describe("这个文件属于哪个模块，必须是 <modules> 里出现过的 id"),
      }),
    )
    .describe("材料里的每个文件各一条"),
});

const ASSIGN_SYSTEM = `你在帮一个学习平台整理一个学生的代码项目。项目已经被划分成了几个模块，现在要把每个文件归到其中一个模块里。

要求：
- <files> 里的每个文件都要归到一个模块，moduleId 必须是 <modules> 里出现过的 id，不要自己造。
- 按文件实际负责的事情来分，参考模块的职责说明和代表文件；同一个目录下的文件不一定属于同一个模块。
- 哪个模块都不太像的文件（例如说明文档、杂项配置），归到最接近的那个模块。

${DATA_NOTICE}`;

const MAX_FILES_FOR_AI = 400; // 更多的文件按目录猜

export interface MasteryCoverage {
  filesTotal: number;
  byAi: number; // AI 分的
  byGuess: number; // AI 没给出有效答案、按目录猜的
  requestTokens: number;
}

// 两个路径开头有几段目录是一样的
function sharedDepth(a: string, b: string): number {
  const x = a.split("/");
  const y = b.split("/");
  let n = 0;
  while (n < x.length - 1 && n < y.length - 1 && x[n] === y[n]) n++;
  return n;
}

const FRONTEND_FILES = /\.(tsx|jsx|vue|svelte|css|scss|less|html)$/i;
const DATABASE_FILES = /\.(prisma|sql)$|(^|\/)(migrations|models?)\//i;
const CONFIG_FILES = /\.(json|ya?ml|toml|ini|env|lock)$|(^|\/)\.[^/]+$|config\.[a-z]+$|(^|\/)Dockerfile$/i;

// AI 没分到的文件：先看它和哪个模块的代表文件在同一个目录下，再按文件类型猜一层
function guessModule(path: string, modules: Module[]): string {
  let best: Module | null = null;
  let bestDepth = 0;
  for (const m of modules) {
    for (const ref of m.refs) {
      const depth = sharedDepth(path, normalizePath(ref.path));
      if (depth > bestDepth) {
        best = m;
        bestDepth = depth;
      }
    }
  }
  if (best) return best.id;
  const layer: Layer = DATABASE_FILES.test(path)
    ? "database"
    : FRONTEND_FILES.test(path)
      ? "frontend"
      : CONFIG_FILES.test(path)
        ? "config"
        : "backend";
  return (modules.find((m) => m.layer === layer) ?? modules.find((m) => m.layer === "other") ?? modules[0]!).id;
}

function parseSummary(json: string | null): FileSummary | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as FileSummary;
  } catch {
    return null;
  }
}

async function loadModules(projectId: string): Promise<Module[] | null> {
  const overview = await prisma.projectOverview.findUnique({ where: { projectId }, select: { status: true, content: true } });
  if (overview?.status !== "done" || !overview.content) return null;
  const modules = (JSON.parse(overview.content) as OverviewContent).modules;
  return modules.length > 0 ? modules : null;
}

async function assignFiles(projectId: string): Promise<void> {
  const modules = await loadModules(projectId);
  if (!modules) throw new AiError("要先生成项目全景图，地图上的模块是从全景图来的");
  const files = await prisma.projectFile.findMany({
    where: { projectId },
    orderBy: { path: "asc" },
    select: { path: true, language: true, lineCount: true, content: true, summary: true },
  });

  const moduleBlock = modules
    .map((m) => {
      const refs = [...new Set(m.refs.map((r) => normalizePath(r.path)))].join("、");
      return `<module id="${attr(m.id)}" name="${attr(m.name)}" layer="${m.layer}">\n职责：${attr(m.responsibility)}\n代表文件：${refs || "无"}\n</module>`;
    })
    .join("\n");
  // 每个文件给 AI 看：路径、语言、行数，再加一句"它是干嘛的"（有文件摘要用摘要，没有就给开头几行）
  const forAi = files.slice(0, MAX_FILES_FOR_AI);
  const fileLine = (f: (typeof files)[number], withHint: boolean) => {
    let hint = "";
    if (withHint) {
      const purpose = parseSummary(f.summary)?.purpose;
      const head = f.content
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l !== "")
        .slice(0, 3)
        .join(" ⏎ ")
        .slice(0, 160);
      hint = ` — ${attr(purpose ?? head)}`;
    }
    return `${attr(f.path)}（${f.language}，${f.lineCount} 行）${hint}`;
  };
  const build = (withHint: boolean) =>
    `<project>\n<modules>\n${moduleBlock}\n</modules>\n\n<files>\n${forAi.map((f) => fileLine(f, withHint)).join("\n")}\n</files>\n</project>\n\n请把 <files> 里的每个文件归到一个模块。`;

  let user = build(true);
  let tokens = await countRequestTokens(MODELS.mastery, ASSIGN_SYSTEM, user, assignSchema);
  if (tokens > REQUEST_TOKEN_BUDGET) {
    user = build(false);
    tokens = await countRequestTokens(MODELS.mastery, ASSIGN_SYSTEM, user, assignSchema);
    if (tokens > REQUEST_TOKEN_BUDGET) throw new AiError("这个项目的文件太多了，暂时没法画地图");
  }
  await prisma.masteryMap.update({ where: { projectId }, data: { stage: "sorting" } });
  const result = await askJson({
    model: MODELS.mastery,
    system: ASSIGN_SYSTEM,
    user,
    schema: assignSchema,
    maxTokens: 16_000,
    effort: "low",
    knownTokens: tokens,
  });

  // 核对：路径必须是真实文件，模块 id 必须存在；没分到的按目录猜
  const moduleIds = new Set(modules.map((m) => m.id));
  const realPaths = new Set(files.map((f) => f.path));
  const assignments: Record<string, string> = {};
  for (const item of result.data.files) {
    const path = normalizePath(item.path);
    if (realPaths.has(path) && moduleIds.has(item.moduleId) && !(path in assignments)) assignments[path] = item.moduleId;
  }
  const byAi = Object.keys(assignments).length;
  for (const f of files) assignments[f.path] ??= guessModule(f.path, modules);

  const coverage: MasteryCoverage = { filesTotal: files.length, byAi, byGuess: files.length - byAi, requestTokens: tokens };
  await prisma.masteryMap.update({
    where: { projectId },
    data: {
      status: "done",
      stage: "",
      error: null,
      assignments: JSON.stringify(assignments),
      coverage: JSON.stringify(coverage),
      inputTokens: { increment: result.usage.inputTokens },
      outputTokens: { increment: result.usage.outputTokens },
    },
  });
}

export type StartMasteryResult = "started" | "exists" | "no_overview";

// 开始整理"文件属于哪个模块"。整理过、或者正在整理，就什么都不做。
// 每个项目只做一次，而且只发文件名和一句说明，很便宜，所以不占每日的分析次数。
// 调用前要先确认项目属于当前用户。
export async function startMastery(projectId: string): Promise<StartMasteryResult> {
  if (!(await loadModules(projectId))) return "no_overview";
  const existing = await prisma.masteryMap.findUnique({ where: { projectId }, select: { status: true } });
  if (existing && existing.status !== "failed") return "exists";
  if (!existing) {
    try {
      await prisma.masteryMap.create({ data: { projectId, status: "running", stage: "reading" } });
    } catch (err) {
      if (isUniqueViolation(err)) return "exists"; // 两个请求同时到达，另一个已经开始了
      throw err;
    }
  } else {
    const claimed = await prisma.masteryMap.updateMany({
      where: { projectId, status: "failed" },
      data: { status: "running", stage: "reading", error: null },
    });
    if (claimed.count === 0) return "exists";
  }
  void (async () => {
    try {
      await assignFiles(projectId);
    } catch (err) {
      console.error("[mastery] failed", projectId, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      await prisma.masteryMap
        .update({ where: { projectId }, data: { status: "failed", stage: "", error: describeAiError(err) } })
        .catch(() => undefined);
    }
  })();
  return "started";
}

// ---------- 第二步：按记录算掌握度 ----------

// unknown 还没有记录（未探索）/ weak 盲区 / partial 半懂 / mastered 已掌握
export type MasteryState = "unknown" | "weak" | "partial" | "mastered";

// 三种记录的分量：自己动手改出来 > 能讲给老师听 > 选对选择题
const WEIGHTS = { quiz: 1, defense: 1.5, task: 2 } as const;
const DEFENSE_SCORE: Record<string, number> = { good: 1, partial: 0.5, wrong: 0, skipped: 0 };
const TASK_SCORE: Record<TaskVerdict, number> = { pass: 1, almost: 0.5, fail: 0 };
const MASTERED_AT = 0.8; // 得分到 80% 并且至少有 2 条记录，才算已掌握
const WEAK_BELOW = 0.5; // 得分不到 50% 算盲区
const MIN_RECORDS_FOR_MASTERED = 2;

function stateOf(score: number | null, records: number): MasteryState {
  if (score === null || records === 0) return "unknown";
  if (score < WEAK_BELOW) return "weak";
  if (score >= MASTERED_AT && records >= MIN_RECORDS_FOR_MASTERED) return "mastered";
  return "partial";
}

interface Ref {
  path: string;
  startLine: number;
  endLine: number;
  fileId: string | null;
}

// 掌握度地图的全部数据。地图页和"导出答辩准备材料"页都用它。
export async function getMastery(projectId: string) {
  const [project, map, modules] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { name: true, overview: { select: { status: true } }, conceptList: { select: { status: true, content: true } } },
    }),
    prisma.masteryMap.findUnique({ where: { projectId } }),
    loadModules(projectId),
  ]);
  const base = {
    projectName: project?.name ?? "",
    overviewStatus: (project?.overview?.status ?? null) as "running" | "done" | "failed" | null,
    map: map ? { status: map.status as "running" | "done" | "failed", stage: map.stage, error: map.error } : null,
    coverage: map?.coverage ? (JSON.parse(map.coverage) as MasteryCoverage) : null,
    rules: { masteredAt: MASTERED_AT * 100, weakBelow: WEAK_BELOW * 100, minRecords: MIN_RECORDS_FOR_MASTERED },
  };
  if (!modules || map?.status !== "done" || !map.assignments) return { ...base, modules: null, totals: null, unplaced: null };

  const assignments = JSON.parse(map.assignments) as Record<string, string>;
  const [files, quiz, turns, tasks] = await Promise.all([
    prisma.projectFile.findMany({ where: { projectId }, select: { id: true, path: true } }),
    prisma.quizQuestion.findMany({ where: { projectId, chosenIndex: { not: null } }, orderBy: { answeredAt: "asc" } }),
    prisma.defenseTurn.findMany({
      where: { session: { projectId }, verdict: { not: null } },
      orderBy: { answeredAt: "asc" },
    }),
    prisma.changeTask.findMany({
      where: { projectId, attempts: { some: {} } },
      orderBy: { createdAt: "asc" },
      include: { attempts: { orderBy: { index: "asc" }, select: { verdict: true } } },
    }),
  ]);
  const fileIds = new Map(files.map((f) => [f.path, f.id]));
  const linked = (path: string, startLine: number, endLine: number): Ref => ({ path, startLine, endLine, fileId: fileIds.get(path) ?? null });
  const moduleOf = (path: string | null): string | null => (path ? (assignments[path] ?? null) : null);

  const concepts =
    project?.conceptList?.status === "done" && project.conceptList.content
      ? (JSON.parse(project.conceptList.content) as ConceptContent).concepts
      : [];

  let unplacedDefense = 0;
  const result = modules.map((m) => {
    let weighted = 0;
    let weight = 0;
    const add = (kind: keyof typeof WEIGHTS, score: number) => {
      weighted += WEIGHTS[kind] * score;
      weight += WEIGHTS[kind];
    };

    const myQuiz = quiz.filter((q) => moduleOf(q.refPath) === m.id);
    for (const q of myQuiz) add("quiz", q.chosenIndex === q.correctIndex ? 1 : 0);
    const myTurns = turns.filter((t) => moduleOf(t.refPath) === m.id);
    for (const t of myTurns) add("defense", DEFENSE_SCORE[t.verdict ?? "wrong"] ?? 0);
    const myTasks = tasks.filter((t) => moduleOf(t.refPath) === m.id);
    for (const t of myTasks) add("task", t.status === "passed" ? 1 : TASK_SCORE[(t.attempts.at(-1)?.verdict ?? "fail") as TaskVerdict]);

    const records = myQuiz.length + myTurns.length + myTasks.length;
    const score = weight > 0 ? weighted / weight : null;
    const modulePaths = Object.keys(assignments).filter((p) => assignments[p] === m.id);
    return {
      id: m.id,
      name: m.name,
      layer: m.layer,
      responsibility: m.responsibility,
      refs: m.refs.map((r) => linked(normalizePath(r.path), r.startLine, r.endLine)),
      fileCount: modulePaths.length,
      state: stateOf(score, records),
      score: score === null ? null : Math.round(score * 100),
      records,
      quiz: {
        answered: myQuiz.length,
        correct: myQuiz.filter((q) => q.chosenIndex === q.correctIndex).length,
        // 答错的题：题目、正确答案、解析（都已经作答过，所以可以给）
        wrong: myQuiz
          .filter((q) => q.chosenIndex !== q.correctIndex)
          .map((q) => {
            const options = JSON.parse(q.options) as string[];
            return {
              id: q.id,
              question: q.question,
              chosen: options[q.chosenIndex ?? -1] ?? "",
              correct: options[q.correctIndex] ?? "",
              explanation: q.explanation,
              ref: linked(q.refPath, q.refStart, q.refEnd),
            };
          }),
      },
      defense: {
        answered: myTurns.length,
        good: myTurns.filter((t) => t.verdict === "good").length,
        // 没答好的问题：老师的点评和要点
        weak: myTurns
          .filter((t) => t.verdict !== "good")
          .map((t) => ({
            sessionId: t.sessionId,
            topic: t.topic,
            question: t.question,
            verdict: t.verdict as "partial" | "wrong" | "skipped",
            feedback: t.feedback,
            keyPoints: JSON.parse(t.keyPoints) as string[],
            ref: t.refPath && t.refStart && t.refEnd ? linked(t.refPath, t.refStart, t.refEnd) : null,
          })),
      },
      tasks: {
        tried: myTasks.length,
        passed: myTasks.filter((t) => t.status === "passed").length,
        open: myTasks.filter((t) => t.status !== "passed").map((t) => ({ id: t.id, title: t.title })),
      },
      // 这个模块里出现的知识点（来自概念清单）
      concepts: concepts
        .filter((c) => c.refs.some((r) => moduleOf(r.path) === m.id))
        .map((c) => ({ name: c.name, must: c.level === "must", what: c.what, askedLike: c.askedLike })),
    };
  });
  for (const t of turns) if (moduleOf(t.refPath) === null) unplacedDefense++;

  const count = (state: MasteryState) => result.filter((m) => m.state === state).length;
  return {
    ...base,
    modules: result,
    totals: {
      modules: result.length,
      mastered: count("mastered"),
      partial: count("partial"),
      weak: count("weak"),
      unknown: count("unknown"),
      records: result.reduce((sum, m) => sum + m.records, 0),
    },
    // 没有对应代码位置的答辩问题（例如"介绍一下你的项目"），归不到任何模块
    unplaced: { defense: unplacedDefense },
  };
}

// 服务器启动时调用：上次还没跑完服务器就停了的任务，标记为失败，让用户可以重试
export async function markInterruptedMastery(): Promise<void> {
  await prisma.masteryMap.updateMany({
    where: { status: "running" },
    data: { status: "failed", stage: "", error: "整理过程被中断了，请重试" },
  });
}
