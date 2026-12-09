// 针对代码出题：基于学生自己的代码出选择题，例如"删掉这几行会发生什么"。
//
// 一次出一组（5 道），用 Haiku。小项目读全部代码；大项目每次挑一部分文件的代码（优先挑还没出过题的文件）。
// 两条路线都保证单次请求不超过 10 万 token。
//
// 每道题都指向一小段真实的代码：位置要核对（文件、行号、那一段的第一行原文），对不上的题直接不要。
// 页面上显示的代码是按核对过的行号从数据库里的原文件取出来的，不是 AI 写的。
// 正确答案和讲解只存在后端，学生作答之后才发给前端。
import { randomInt } from "node:crypto";
import { z } from "zod";
import { AiError, askJson, countRequestTokens, describeAiError, MODELS, REQUEST_TOKEN_BUDGET, type AiUsage } from "../lib/anthropic";
import { prisma } from "../lib/prisma";
import { estimateTokens, splitLines } from "./chunker";
import { TraceRefChecker, tryFullMaterial } from "./features";
import type { UsageGate } from "./usage";
import {
  DATA_NOTICE,
  isUniqueViolation,
  loadProject,
  renderFacts,
  renderFile,
  TEACHER_ROLE,
  type LoadedFile,
  type LoadedProject,
} from "./overview";

// ---------- 限制 ----------

export const QUESTIONS_PER_ROUND = 5;
const MAX_SNIPPET_LINES = 30; // 一道题对应的代码最多多少行

// ---------- AI 返回内容的结构 ----------

const KINDS = ["remove", "change", "purpose", "flow"] as const;
export type QuizKind = (typeof KINDS)[number];

const quizSchema = z.object({
  questions: z
    .array(
      z.object({
        kind: z
          .enum(KINDS)
          .describe("remove：删掉这段会发生什么；change：把这里改成另一种写法会怎样；purpose：这段代码在项目里起什么作用；flow：执行顺序、数据从哪来到哪去"),
        question: z.string().describe("题干，1–2 句话。学生能同时看到你指的那段代码（带行号），所以可以说“下面这段代码”“第 N 行”"),
        options: z.array(z.string()).describe("正好 4 个选项，每个 1 句话，长短和语气接近，只有一个正确"),
        correctIndex: z.number().int().describe("正确选项在 options 里的下标（0–3）"),
        explanation: z.string().describe("为什么选这个，2–3 句话，要结合这段代码在项目里的作用来讲，并点出最有迷惑性的错误选项错在哪"),
        ref: z.object({
          path: z.string().describe("文件路径，必须和材料里 <file path=\"...\"> 的写法完全一致"),
          startLine: z.number().int().describe("起始行号（从 1 开始）"),
          endLine: z.number().int().describe("结束行号（包含这一行）"),
          firstLine: z.string().describe("startLine 那一行的代码原文，原样照抄，不要带开头的行号和竖线"),
        }),
      }),
    )
    .describe("7 道题（我们会核对代码位置，留下其中 5 道）"),
});

type RawQuestion = z.infer<typeof quizSchema>["questions"][number];

export interface QuizCoverage {
  mode: "full" | "picked"; // full：读了全部代码；picked：项目较大，这次只读了挑出来的一部分文件
  filesTotal: number;
  filesRead: number;
  requestTokens: number;
  droppedQuestions: number; // 代码位置核对不上、或者选项不合格而没有采用的题
}

// ---------- 提示词 ----------

const QUIZ_SYSTEM = `${TEACHER_ROLE}

你的任务是根据他自己的代码出选择题，检验他是不是真的看懂了，而不是只背了概念。每道题都要指着代码里具体的一小段来问。

出题要求：
- 全部用简体中文。
- 题目要考"理解"：这段代码在项目里起什么作用、删掉或改掉之后会出什么具体的问题、数据从哪来到哪去。不要考死记硬背（例如某个变量叫什么名字、某个函数在第几行），也不要考和这个项目无关的语法知识。
- 正确答案必须能从材料里的代码直接推出来，而且只有一个选项正确。拿不准后果的地方不要出题，学生会拿着你的讲解去答辩，讲错比讲少更糟。
- 错误选项要"看起来有道理"：写成没看懂代码的同学真的会选的说法，不要写一眼就能排除的选项，不要用"以上都对""以上都不对"。
- 4 个选项长短、语气接近，字数相差不超过三分之一。正确答案不能是最长、最详细的那个：写完后检查一遍，如果是，就把它改短或者把错误选项写具体。
- 几道题分散在不同的文件和不同的环节（界面、接口、业务处理、数据库、配置等），题型也尽量多样；优先考项目最核心的逻辑。
- 题干和选项里不要粘贴大段代码（可以提到函数名、变量名），不要用 Markdown 符号。

代码位置（页面会把你指的那几行代码原样显示在题目旁边，所以要准确）：
- 每道题给 1 处，path 必须和材料里 <file path="..."> 的写法完全一致。
- 指向题目问的那一小段，通常 3–15 行，最多 25 行，要包含题干里提到的所有行。
- 行号用每行开头的数字。firstLine 把 startLine 那一行的代码原样抄下来（不含行号和竖线），我们会用它和原文件核对。
- 题干和选项里如果提到行号，必须落在你给的范围内。

${DATA_NOTICE}`;

const PICKED_NOTE = `这个项目比较大，材料里只有其中一部分文件的代码（每行开头的数字和竖线是行号；带 shown_lines 的文件只给出了其中一部分行）。只能针对材料里给出的代码出题。`;

// ---------- 大项目：挑一部分文件 ----------

// 这些不是代码，不值得出题
const NOT_CODE = new Set(["JSON", "YAML", "TOML", "XML", "Markdown", "文本", "CSV", "配置", "其他", "Jupyter Notebook"]);
const WHOLE_FILE_TOKENS = 8000; // 估算不超过这么多的文件整个发；更大的只发第一块
const PICKED_ESTIMATED_TOKENS = 45_000; // 按估算装到这么多（估算偏少，留足余量），发送前再用官方计数确认

export interface Piece {
  file: LoadedFile;
  text: string;
  tokens: number;
}

// 优先挑还没出过题的文件；同样情况下，被别的文件用得多的、内容多一些的排在前面
export function pickPieces(project: LoadedProject, askedCount: Map<string, number>, usedByCount: Map<string, number>): Piece[] {
  const candidates = project.files
    .filter((f) => !NOT_CODE.has(f.language) && f.lineCount >= 8)
    .sort(
      (a, b) =>
        (askedCount.get(a.path) ?? 0) - (askedCount.get(b.path) ?? 0) ||
        (usedByCount.get(b.path) ?? 0) - (usedByCount.get(a.path) ?? 0) ||
        Math.min(b.lineCount, 300) - Math.min(a.lineCount, 300) ||
        a.path.localeCompare(b.path),
    );
  const pieces: Piece[] = [];
  let total = 0;
  for (const file of candidates) {
    const lines = splitLines(file.content);
    const first = file.chunks[0];
    const whole = file.tokenEstimate <= WHOLE_FILE_TOKENS || file.chunks.length <= 1 || !first;
    const text = whole ? renderFile(file, lines, 1, file.lineCount) : renderFile(file, lines, first.startLine, first.endLine);
    const tokens = estimateTokens(text);
    if (pieces.length > 0 && total + tokens > PICKED_ESTIMATED_TOKENS) continue;
    pieces.push({ file, text, tokens });
    total += tokens;
    if (total >= PICKED_ESTIMATED_TOKENS * 0.9) break;
  }
  return pieces;
}

// ---------- 整理 AI 出的题 ----------

interface CleanQuestion {
  kind: QuizKind;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  refPath: string;
  refStart: number;
  refEnd: number;
}

// 文字里提到的行号（"第 12 行""第 12–15 行"）
function mentionedLines(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/第\s*(\d+)(?:\s*[–—\-~到至]\s*(\d+))?\s*行/g)) {
    out.push(Number(m[1]));
    if (m[2] !== undefined) out.push(Number(m[2]));
  }
  return out;
}

function cleanQuestion(raw: RawQuestion, checker: TraceRefChecker): CleanQuestion | null {
  const options = raw.options.map((o) => o.replace(/^\s*[A-Da-d][.、：:)）]\s*/, "").trim());
  if (options.length !== 4 || options.some((o) => o === "") || new Set(options).size !== 4) return null;
  if (!(raw.correctIndex >= 0 && raw.correctIndex <= 3)) return null;
  const question = raw.question.trim();
  const explanation = raw.explanation.trim();
  if (question === "" || explanation === "") return null;

  const ref = checker.check(raw.ref);
  if (!ref || ref.endLine - ref.startLine + 1 > MAX_SNIPPET_LINES) return null;
  // 题目里提到的行号必须就在显示出来的这段代码里。行号被纠正过的话，题目里写的行号就不准了，这道题不要
  const mentions = mentionedLines([question, explanation, ...options].join("\n"));
  if (mentions.length > 0) {
    if (ref.startLine !== Math.trunc(raw.ref.startLine)) return null;
    if (mentions.some((n) => n < ref.startLine || n > ref.endLine)) return null;
  }

  // 打乱选项顺序，免得正确答案总是出现在同一个位置
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return {
    kind: raw.kind,
    question,
    options: order.map((i) => options[i]!),
    correctIndex: order.indexOf(raw.correctIndex),
    explanation,
    refPath: ref.path,
    refStart: ref.startLine,
    refEnd: ref.endLine,
  };
}

// ---------- 出一组题 ----------

// 进度阶段。writing、checking 后面是走的哪条路线
type Stage = "reading" | `writing:${QuizCoverage["mode"]}` | `checking:${QuizCoverage["mode"]}`;

async function generateRound(roundId: string): Promise<void> {
  const round = await prisma.quizRound.findUnique({ where: { id: roundId } });
  if (!round) return;
  const project = await loadProject(round.projectId);
  if (!project) return;

  const setStage = (stage: Stage) => prisma.quizRound.update({ where: { id: roundId }, data: { stage } });
  const addUsage = async (usage: AiUsage) => {
    await prisma.quizRound.update({
      where: { id: roundId },
      data: { inputTokens: { increment: usage.inputTokens }, outputTokens: { increment: usage.outputTokens } },
    });
  };

  await setStage("reading");
  // 之前出过的题：告诉 AI 不要重复
  const previous = await prisma.quizQuestion.findMany({
    where: { projectId: round.projectId },
    orderBy: { createdAt: "asc" },
    select: { question: true, refPath: true, refStart: true, refEnd: true },
  });
  const askedCount = new Map<string, number>();
  for (const q of previous) askedCount.set(q.refPath, (askedCount.get(q.refPath) ?? 0) + 1);
  const previousBlock =
    previous.length > 0
      ? `\n\n<already_asked>\n${previous.map((q) => `${q.refPath} 第 ${q.refStart}–${q.refEnd} 行：${q.question}`).join("\n")}\n</already_asked>\n\n<already_asked> 里是之前已经出过的题。这次换别的代码位置、换别的角度出题，不要重复。`
      : "";
  const tail = `请根据材料出题。${previousBlock}`;

  // 1. 全部代码放得进一次请求就读全部代码，否则挑一部分文件
  let mode: QuizCoverage["mode"] = "full";
  let filesRead = project.files.length;
  let material = await tryFullMaterial(project, MODELS.quiz, QUIZ_SYSTEM, quizSchema, tail);
  if (!material) {
    mode = "picked";
    const guide = await prisma.fileGuide.findUnique({ where: { projectId: round.projectId }, select: { status: true, relations: true } });
    const usedByCount = new Map<string, number>();
    if (guide?.status === "done" && guide.relations) {
      for (const r of JSON.parse(guide.relations) as { to: string }[]) usedByCount.set(r.to, (usedByCount.get(r.to) ?? 0) + 1);
    }
    let pieces = pickPieces(project, askedCount, usedByCount);
    if (pieces.length === 0) throw new AiError("这个项目里没有找到适合出题的代码文件");
    for (;;) {
      const user = `<project>\n${renderFacts(project)}\n\n${pieces.map((p) => p.text).join("\n\n")}\n</project>\n\n${PICKED_NOTE}\n\n${tail}`;
      const tokens = await countRequestTokens(MODELS.quiz, QUIZ_SYSTEM, user, quizSchema);
      if (tokens <= REQUEST_TOKEN_BUDGET) {
        material = { user, tokens };
        break;
      }
      if (pieces.length === 1) throw new AiError("挑出来的文件太大了，暂时没法出题");
      pieces = pieces.slice(0, -1);
    }
    filesRead = pieces.length;
  }

  // 2. 让 Haiku 出题
  await setStage(`writing:${mode}`);
  const result = await askJson({
    model: MODELS.quiz,
    system: QUIZ_SYSTEM,
    user: material.user,
    schema: quizSchema,
    maxTokens: 16_000, // 模型的思考过程也算在里面，留足余量
    effort: "medium",
    knownTokens: material.tokens,
  });
  await addUsage(result.usage);

  // 3. 核对代码位置，留下合格的题
  await setStage(`checking:${mode}`);
  const checker = new TraceRefChecker(project.files);
  const kept: CleanQuestion[] = [];
  let dropped = 0;
  for (const raw of result.data.questions) {
    const clean = kept.length < QUESTIONS_PER_ROUND ? cleanQuestion(raw, checker) : null;
    // 同一段代码不出两道题
    const duplicate =
      clean !== null &&
      (kept.some((k) => k.refPath === clean.refPath && k.refStart === clean.refStart) ||
        previous.some((p) => p.refPath === clean.refPath && p.refStart === clean.refStart && p.refEnd === clean.refEnd));
    if (!clean || duplicate) {
      if (kept.length < QUESTIONS_PER_ROUND) dropped++;
      continue;
    }
    kept.push(clean);
  }
  if (kept.length < 3) throw new AiError("AI 这次出的题大多核对不上代码，请重试");

  const coverage: QuizCoverage = {
    mode,
    filesTotal: project.files.length,
    filesRead,
    requestTokens: material.tokens,
    droppedQuestions: dropped,
  };
  await prisma.$transaction([
    prisma.quizQuestion.createMany({
      data: kept.map((q, index) => ({
        ...q,
        options: JSON.stringify(q.options),
        roundId,
        projectId: round.projectId,
        index,
      })),
    }),
    prisma.quizRound.update({
      where: { id: roundId },
      data: { status: "done", stage: "", coverage: JSON.stringify(coverage), error: null },
    }),
  ]);
}

function runInBackground(roundId: string, gate: UsageGate): void {
  void (async () => {
    try {
      await generateRound(roundId);
      await gate.commit();
    } catch (err) {
      await gate.refund(); // 没做成，不算次数
      console.error("[quiz] failed", roundId, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      await prisma.quizRound
        .update({ where: { id: roundId }, data: { status: "failed", stage: "", error: describeAiError(err) } })
        .catch(() => undefined);
    }
  })();
}

export type StartQuizResult = "started" | "running" | "limit";

// 出新的一组题。正在出题时什么都不做；上一组失败了就重试那一组；今天的分析次数用完了返回 limit。
// 调用前要先确认项目属于当前用户。
export async function startQuizRound(projectId: string, gate: UsageGate): Promise<StartQuizResult> {
  const rounds = await prisma.quizRound.findMany({ where: { projectId }, select: { id: true, index: true, status: true } });
  if (rounds.some((r) => r.status === "running")) return "running";
  // 到这里才是真的要让 AI 干活了：先占一次今天的分析次数
  if (!(await gate.reserve())) return "limit";

  const failed = rounds.find((r) => r.status === "failed");
  if (failed) {
    // 用"只更新失败状态的记录"来保证同时点两次也只会启动一个任务
    const claimed = await prisma.quizRound.updateMany({
      where: { id: failed.id, status: "failed" },
      data: { status: "running", stage: "reading", error: null },
    });
    if (claimed.count === 0) {
      await gate.refund();
      return "running";
    }
    runInBackground(failed.id, gate);
    return "started";
  }

  const index = Math.max(0, ...rounds.map((r) => r.index)) + 1;
  let created;
  try {
    created = await prisma.quizRound.create({ data: { projectId, index, status: "running", stage: "reading" }, select: { id: true } });
  } catch (err) {
    await gate.refund();
    if (isUniqueViolation(err)) return "running"; // 两个请求同时到达，另一个已经开始了
    throw err;
  }
  runInBackground(created.id, gate);
  return "started";
}

// ---------- 读取和作答 ----------

type QuestionRow = Awaited<ReturnType<typeof prisma.quizQuestion.findMany>>[number];

interface FileInfo {
  id: string;
  language: string;
  lines: string[];
}

function present(q: QuestionRow, files: Map<string, FileInfo>) {
  const file = files.get(q.refPath);
  const answered = q.chosenIndex !== null;
  return {
    id: q.id,
    index: q.index,
    kind: q.kind as QuizKind,
    question: q.question,
    options: JSON.parse(q.options) as string[],
    ref: { path: q.refPath, startLine: q.refStart, endLine: q.refEnd, fileId: file?.id ?? null },
    // 代码是按核对过的行号从原文件里取出来的
    code: file ? { language: file.language, lines: file.lines.slice(q.refStart - 1, q.refEnd) } : null,
    chosenIndex: q.chosenIndex,
    // 作答之前不把正确答案和讲解发出去
    correctIndex: answered ? q.correctIndex : null,
    explanation: answered ? q.explanation : null,
  };
}

async function loadFiles(projectId: string, paths: string[]): Promise<Map<string, FileInfo>> {
  const files = await prisma.projectFile.findMany({
    where: { projectId, path: { in: [...new Set(paths)] } },
    select: { id: true, path: true, language: true, content: true },
  });
  return new Map(files.map((f) => [f.path, { id: f.id, language: f.language, lines: splitLines(f.content) }]));
}

// 这个项目出过的所有题（按组），以及答题统计
export async function getQuiz(projectId: string) {
  const rounds = await prisma.quizRound.findMany({
    where: { projectId },
    orderBy: { index: "asc" },
    include: { questions: { orderBy: { index: "asc" } } },
  });
  const all = rounds.flatMap((r) => r.questions);
  const files = await loadFiles(projectId, all.map((q) => q.refPath));
  const answered = all.filter((q) => q.chosenIndex !== null);
  return {
    rounds: rounds.map((r) => ({
      id: r.id,
      index: r.index,
      status: r.status as "running" | "done" | "failed",
      stage: r.stage,
      error: r.error,
      coverage: r.coverage ? (JSON.parse(r.coverage) as QuizCoverage) : null,
      questions: r.questions.map((q) => present(q, files)),
    })),
    stats: {
      total: all.length,
      answered: answered.length,
      correct: answered.filter((q) => q.chosenIndex === q.correctIndex).length,
    },
    perRound: QUESTIONS_PER_ROUND,
  };
}

// 作答一道题。每道题只记第一次选的答案。返回带正确答案和讲解的题目；题目不存在时返回 null。
export async function answerQuiz(projectId: string, questionId: string, choice: number) {
  const existing = await prisma.quizQuestion.findFirst({ where: { id: questionId, projectId }, select: { id: true } });
  if (!existing) return null;
  await prisma.quizQuestion.updateMany({
    where: { id: questionId, chosenIndex: null },
    data: { chosenIndex: choice, answeredAt: new Date() },
  });
  const row = await prisma.quizQuestion.findUniqueOrThrow({ where: { id: questionId } });
  return present(row, await loadFiles(projectId, [row.refPath]));
}

// 服务器启动时调用：上次还没跑完服务器就停了的任务，标记为失败，让用户可以重试
export async function markInterruptedQuizzes(): Promise<void> {
  await prisma.quizRound.updateMany({
    where: { status: "running" },
    data: { status: "failed", stage: "", error: "出题过程被中断了，请重试" },
  });
}
