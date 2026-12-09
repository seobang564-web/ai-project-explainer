// 概念清单：列出这个项目涉及的知识点（如 JWT、ORM、状态管理），每个知识点讲清楚"它是什么"
// 和"在这个项目里怎么用的"，并且链接到代码里出现的位置。一个项目只生成一次，结果存库。
//
// 用 Haiku。小项目直接读全部代码；大项目读文件摘要（已经写过的直接复用）。
// 两条路线都保证单次请求不超过 10 万 token。
// AI 给出的每个代码位置都要核对，对不上的丢掉；一处能核对的位置都没有的知识点不展示。
import { z } from "zod";
import { AiError, askJson, describeAiError, MODELS, type AiUsage } from "../lib/anthropic";
import { prisma } from "../lib/prisma";
import { summaryMaterial, TraceRefChecker, tryFullMaterial } from "./features";
import { DATA_NOTICE, isUniqueViolation, loadProject, summarizeFiles, TEACHER_ROLE } from "./overview";
import type { StartResult, UsageGate } from "./usage";

const MAX_CONCEPTS = 16;
const MAX_REFS_PER_CONCEPT = 3;

// ---------- AI 返回内容的结构 ----------

const CATEGORIES = ["language", "frontend", "backend", "database", "network", "security", "tooling", "other"] as const;
export type ConceptCategory = (typeof CATEGORIES)[number];

const conceptsSchema = z.object({
  concepts: z
    .array(
      z.object({
        name: z.string().describe("知识点的名字，用通用叫法，例如 JWT、ORM、状态管理、中间件、密码哈希、路由、异步请求"),
        category: z
          .enum(CATEGORIES)
          .describe(
            "language 语言基础；frontend 前端界面；backend 后端服务；database 数据库；network 网络与接口；security 安全；tooling 工程化和工具；other 其他",
          ),
        level: z.enum(["must", "good"]).describe("must：答辩时很可能被问到、必须能讲清楚；good：了解即可"),
        what: z.string().describe("它是什么，1–2 句话，零基础也能听懂，可以打一个生活里的比方"),
        inProject: z.string().describe("在这个项目里它具体用来做什么、是怎么用的，1–2 句话。可以提到函数名和文件名，不要粘贴代码"),
        askedLike: z.string().describe("答辩时老师可能就这个知识点问的一个问题，要结合这个项目来问，一句话"),
        refs: z
          .array(
            z.object({
              path: z.string().describe("文件路径，必须和材料里 <file path=\"...\"> 的写法完全一致"),
              startLine: z.number().int().describe("起始行号（从 1 开始）"),
              endLine: z.number().int().describe("结束行号（包含这一行）"),
              firstLine: z.string().describe("startLine 那一行的代码原文，原样照抄，不要带开头的行号和竖线；材料里没有代码原文时留空字符串"),
              note: z.string().describe("这个位置体现了这个知识点的什么，不超过 20 个字"),
            }),
          )
          .describe("这个知识点在代码里出现的 1–3 个最典型的位置"),
      }),
    )
    .describe("这个项目涉及的 8–16 个知识点（很小的项目可以更少），最重要的排在前面"),
});

interface StoredConceptRef {
  path: string;
  startLine: number;
  endLine: number;
  note: string;
}

export interface ConceptContent {
  concepts: {
    name: string;
    category: ConceptCategory;
    level: "must" | "good";
    what: string;
    inProject: string;
    askedLike: string;
    refs: StoredConceptRef[];
  }[];
}

export interface ConceptCoverage {
  mode: "full" | "summary"; // full：读了全部代码；summary：项目较大，读的是文件摘要
  filesTotal: number;
  requestTokens: number;
  droppedRefs: number; // 核对不上而丢掉的代码位置
  adjustedRefs: number; // 行号有偏差、按原文纠正过的代码位置
  droppedConcepts: number; // 因为一处位置都核对不上而没有展示的知识点
}

// ---------- 提示词 ----------

const CONCEPTS_SYSTEM = `${TEACHER_ROLE}

你的任务是给他列一份"概念清单"：这个项目涉及哪些知识点。学生看完应该知道，要讲清楚这个项目自己需要懂哪些概念，每个概念在自己的代码里长什么样。

写法：
- 全部用简体中文，像给同学讲解一样直白。
- 知识点是"可以脱离这个项目单独去学"的概念或技术，例如 JWT、密码哈希、ORM、数据库迁移、REST 接口、中间件、路由、组件、状态管理、异步请求、环境变量、跨域。不要把项目自己的功能（如"登录功能""导入项目"）或者文件名当成知识点。
- 只列代码里确实用到的。一个框架或库值得讲就单独列出来，但不要把每个依赖都列一遍。
- 覆盖项目的各个部分：项目里有前端、后端、数据库、安全、工程化等几块的话，每一块都要有知识点，不要全部集中在某一块。
- 名字相近的合并成一个，彼此不重复。
- what 讲概念本身，inProject 讲它在这个项目里的具体用法，两者不要写成一样的话。
- 学生会拿着你的讲解去答辩，讲错比讲少更糟。拿不准的不写。
- 文字里不要粘贴代码，不要用 Markdown 符号，不要写行号（行号只填在 refs 里）。

代码位置（学生会点它跳到代码去核对，所以要准确）：
- path 必须和材料里 <file path="..."> 的写法完全一致。
- 每处指向最能体现这个知识点的一小段，通常 1–20 行，不要指向整个文件。
- 行号用材料里给出的行号。材料里有代码原文时，firstLine 把 startLine 那一行原样抄下来（不含行号和竖线），我们会用它和原文件核对。

${DATA_NOTICE}`;

const SUMMARY_NOTE = `材料里只有每个文件的摘要，没有代码原文：代码位置只能使用摘要里"关键部分"给出的行号范围，firstLine 留空字符串。<file_list_only> 里的文件没有读过内容，不要引用它们。`;

// ---------- 生成 ----------

// 进度阶段。summarizing 后面是"已完成批数/总批数"；listing、checking 后面是走的哪条路线
type Stage =
  | "reading"
  | `summarizing:${number}/${number}`
  | `listing:${ConceptCoverage["mode"]}`
  | `checking:${ConceptCoverage["mode"]}`;

async function generate(projectId: string): Promise<void> {
  const project = await loadProject(projectId);
  if (!project) return;

  const setStage = (stage: Stage) => prisma.conceptList.update({ where: { projectId }, data: { stage } });
  const addUsage = async (usage: AiUsage) => {
    await prisma.conceptList.update({
      where: { projectId },
      data: { inputTokens: { increment: usage.inputTokens }, outputTokens: { increment: usage.outputTokens } },
    });
  };

  // 1. 全部代码放得进一次请求就直接读代码，否则读文件摘要
  await setStage("reading");
  const tail = "请列出这个项目涉及的知识点。";
  let material = await tryFullMaterial(project, MODELS.concepts, CONCEPTS_SYSTEM, conceptsSchema, tail);
  const mode: ConceptCoverage["mode"] = material ? "full" : "summary";
  if (!material) {
    const { summaries, listedOnly } = await summarizeFiles(project, addUsage, (done, total) =>
      setStage(`summarizing:${done}/${total}`),
    );
    if (summaries.size === 0) throw new AiError("没能读懂这个项目的任何文件，请重试");
    material = await summaryMaterial(
      project,
      summaries,
      listedOnly,
      MODELS.concepts,
      CONCEPTS_SYSTEM,
      conceptsSchema,
      `${SUMMARY_NOTE}\n\n${tail}`,
    );
  }

  // 2. 让 Haiku 列清单
  await setStage(`listing:${mode}`);
  const result = await askJson({
    model: MODELS.concepts,
    system: CONCEPTS_SYSTEM,
    user: material.user,
    schema: conceptsSchema,
    maxTokens: 16_000,
    effort: "medium",
    knownTokens: material.tokens,
  });
  await addUsage(result.usage);

  // 3. 核对代码位置；去掉重名的和一处位置都对不上的
  await setStage(`checking:${mode}`);
  const checker = new TraceRefChecker(project.files);
  const seen = new Set<string>();
  let droppedConcepts = 0;
  const concepts: ConceptContent["concepts"] = [];
  for (const raw of result.data.concepts) {
    const name = raw.name.replace(/\s+/g, " ").trim().slice(0, 40);
    const key = name.toLowerCase();
    if (name === "" || seen.has(key) || concepts.length >= MAX_CONCEPTS) continue;
    seen.add(key);
    const refs: StoredConceptRef[] = [];
    for (const r of raw.refs) {
      // 读的是摘要时 AI 没见过代码原文，不拿它抄的"第一行"去核对，只检查行号范围
      const ref = checker.check(mode === "summary" ? { ...r, firstLine: "" } : r);
      if (!ref || refs.some((x) => x.path === ref.path && x.startLine === ref.startLine)) continue;
      refs.push({ ...ref, note: r.note.trim().slice(0, 60) });
      if (refs.length >= MAX_REFS_PER_CONCEPT) break;
    }
    if (refs.length === 0) {
      droppedConcepts++;
      continue;
    }
    concepts.push({
      name,
      category: raw.category,
      level: raw.level,
      what: raw.what.trim(),
      inProject: raw.inProject.trim(),
      askedLike: raw.askedLike.trim(),
      refs,
    });
  }
  if (concepts.length === 0) throw new AiError("AI 列出的知识点都没法对应到代码，请重试");

  const content: ConceptContent = { concepts };
  const coverage: ConceptCoverage = {
    mode,
    filesTotal: project.files.length,
    requestTokens: material.tokens,
    droppedRefs: checker.dropped,
    adjustedRefs: checker.adjusted,
    droppedConcepts,
  };
  await prisma.conceptList.update({
    where: { projectId },
    data: { status: "done", stage: "", content: JSON.stringify(content), coverage: JSON.stringify(coverage), error: null },
  });
}

// 开始生成。已经生成过、或者正在生成，就什么都不做。调用前要先确认项目属于当前用户。
export async function startConcepts(projectId: string, gate: UsageGate): Promise<StartResult> {
  const existing = await prisma.conceptList.findUnique({ where: { projectId }, select: { status: true } });
  if (existing && existing.status !== "failed") return "exists";
  // 到这里才是真的要让 AI 干活了：先占一次今天的分析次数
  if (!(await gate.reserve())) return "limit";
  if (!existing) {
    try {
      await prisma.conceptList.create({ data: { projectId, status: "running", stage: "reading" } });
    } catch (err) {
      await gate.refund();
      if (isUniqueViolation(err)) return "exists"; // 两个请求同时到达，另一个已经开始了
      throw err;
    }
  } else {
    const claimed = await prisma.conceptList.updateMany({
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
      console.error("[concepts] failed", projectId, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      await prisma.conceptList
        .update({ where: { projectId }, data: { status: "failed", stage: "", error: describeAiError(err) } })
        .catch(() => undefined);
    }
  })();
  return "started";
}

// 概念清单的状态和内容；还没生成过时返回 null。每个代码位置带上文件 id，前端用它跳到文件讲解页。
export async function getConcepts(projectId: string) {
  const row = await prisma.conceptList.findUnique({ where: { projectId } });
  if (!row) return null;
  const content = row.content ? (JSON.parse(row.content) as ConceptContent) : null;
  let concepts: (Omit<ConceptContent["concepts"][number], "refs"> & { refs: (StoredConceptRef & { fileId: string | null })[] })[] = [];
  if (content) {
    const paths = [...new Set(content.concepts.flatMap((c) => c.refs.map((r) => r.path)))];
    const files = await prisma.projectFile.findMany({ where: { projectId, path: { in: paths } }, select: { id: true, path: true } });
    const idByPath = new Map(files.map((f) => [f.path, f.id]));
    concepts = content.concepts.map((c) => ({ ...c, refs: c.refs.map((r) => ({ ...r, fileId: idByPath.get(r.path) ?? null })) }));
  }
  return {
    status: row.status as "running" | "done" | "failed",
    stage: row.stage,
    error: row.error,
    concepts,
    coverage: row.coverage ? (JSON.parse(row.coverage) as ConceptCoverage) : null,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
  };
}

// 服务器启动时调用：上次还没跑完服务器就停了的任务，标记为失败，让用户可以重试
export async function markInterruptedConcepts(): Promise<void> {
  await prisma.conceptList.updateMany({
    where: { status: "running" },
    data: { status: "failed", stage: "", error: "生成过程被中断了，请重试" },
  });
}
