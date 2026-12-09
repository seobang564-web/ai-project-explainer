import { Router, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { downloadGithubZip, ImportError, LIMITS, parseGithubUrl } from "../services/importer";
import { describeAiError, hasApiKey } from "../lib/anthropic";
import { getOverview, startOverview } from "../services/overview";
import {
  addCustomFeature,
  FEATURE_NAME_MAX,
  getFeature,
  getFeatures,
  startFeatureList,
  startTrace,
  type StartTraceResult,
} from "../services/features";
import { getGuide, startGuide } from "../services/guide";
import { getProject, importProject, listProjects, ownsProject } from "../services/projects";
import { askQuestion, getFile, QUESTION_MAX, QuestionError } from "../services/questions";
import { getConcepts, startConcepts } from "../services/concepts";
import { answerQuiz, getQuiz, startQuizRound } from "../services/quiz";
import {
  ANSWER_MAX,
  answerDefense,
  DefenseError,
  finishDefense,
  getDefense,
  listDefenses,
  startDefense,
} from "../services/defense";
import { limitMessage, UsageGate, type UsageKind } from "../services/usage";
import { CODE_MAX_CHARS, getTask, getTasks, revealHint, startTaskRound, submitTask, TaskError } from "../services/tasks";
import { getMastery, startMastery } from "../services/mastery";

export const projectsRouter = Router();

// 下面所有接口都需要登录
projectsRouter.use(requireAuth);

// 这次请求如果真的要调用 AI，就用它占一次今天的次数（见 services/usage.ts）
function gateFor(req: Request, kind: UsageKind, action: string): UsageGate {
  return new UsageGate(req.userId!, kind, action, typeof req.params.id === "string" ? req.params.id : null);
}

// 今天的次数用完了
function tooMany(res: Response, kind: UsageKind): void {
  res.status(429).json({ error: limitMessage(kind) });
}

// 上传的 zip 只放在内存里，不落盘；超过大小上限时 multer 会直接中断上传
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.maxZipBytes, files: 1 },
  defParamCharset: "utf8", // 让中文文件名不乱码
});

// 项目名：去掉 .zip 后缀，限制长度
function cleanName(raw: string): string {
  const name = raw.replace(/\.zip$/i, "").trim().slice(0, 80);
  return name === "" ? "未命名项目" : name;
}

// 上传 zip 导入
projectsRouter.post("/upload", upload.single("file"), async (req, res) => {
  if (!req.file) throw new ImportError(400, "请选择一个 zip 文件");
  const result = await importProject({
    userId: req.userId!,
    name: cleanName(req.file.originalname),
    source: "zip",
    sourceUrl: null,
    zip: req.file.buffer,
  });
  const project = await getProject(req.userId!, result.id);
  res.status(result.cached ? 200 : 201).json({ project, cached: result.cached });
});

const githubSchema = z.object({ url: z.string().trim().min(1).max(300) });

// 粘贴 GitHub 链接导入
projectsRouter.post("/github", async (req, res) => {
  const parsed = githubSchema.safeParse(req.body);
  if (!parsed.success) throw new ImportError(400, "请粘贴 GitHub 仓库链接");
  const target = parseGithubUrl(parsed.data.url);
  const zip = await downloadGithubZip(target);
  const result = await importProject({
    userId: req.userId!,
    name: cleanName(target.repo),
    source: "github",
    sourceUrl: target.ref ? `${target.url}/tree/${target.ref}` : target.url,
    zip,
  });
  const project = await getProject(req.userId!, result.id);
  res.status(result.cached ? 200 : 201).json({ project, cached: result.cached });
});

// 我的项目列表
projectsRouter.get("/", async (req, res) => {
  res.json({ projects: await listProjects(req.userId!) });
});

// 项目详情（别人的项目一律当作不存在）
projectsRouter.get("/:id", async (req, res) => {
  const project = await getProject(req.userId!, req.params.id);
  if (!project) {
    res.status(404).json({ error: "项目不存在" });
    return;
  }
  res.json({ project });
});

// 开始生成项目全景图。生成要几十秒，所以这里只负责"启动"，马上返回当前状态；
// 前端之后用下面的 GET 接口轮询。已经生成过的项目不会重复生成。
projectsRouter.post("/:id/overview", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json({ error: "项目不存在" });
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json({ error: "服务器还没有配置 AI 密钥（ANTHROPIC_API_KEY）" });
    return;
  }
  if ((await startOverview(req.params.id, gateFor(req, "analysis", "overview"))) === "limit") {
    tooMany(res, "analysis");
    return;
  }
  const overview = await getOverview(req.params.id);
  res.status(overview?.status === "running" ? 202 : 200).json({ overview });
});

// 查询全景图的状态和结果；还没生成过时 overview 为 null
projectsRouter.get("/:id/overview", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json({ error: "项目不存在" });
    return;
  }
  res.json({ overview: await getOverview(req.params.id) });
});

// ---------- 按功能追踪 ----------

const NO_KEY = { error: "服务器还没有配置 AI 密钥（ANTHROPIC_API_KEY）" };
const NO_PROJECT = { error: "项目不存在" };
const NO_FEATURE = { error: "找不到这个功能" };

// 功能清单，以及每个功能追踪到什么状态了；还没列过清单时 list 为 null
projectsRouter.get("/:id/features", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  res.json(await getFeatures(req.params.id));
});

// 让 AI 列出这个项目有哪些功能。只负责"启动"，马上返回；已经列过的不会重复列。
projectsRouter.post("/:id/features", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  if ((await startFeatureList(req.params.id, gateFor(req, "analysis", "feature-list"))) === "limit") {
    tooMany(res, "analysis");
    return;
  }
  const data = await getFeatures(req.params.id);
  res.status(data.list?.status === "running" ? 202 : 200).json(data);
});

// 开始追踪之后怎么回应：刚启动 202，已经有结果 200，超过上限 429
async function respondTrace(
  res: Response,
  projectId: string,
  result: StartTraceResult,
  featureId: string | null,
): Promise<void> {
  if (result === "limit") {
    tooMany(res, "analysis");
    return;
  }
  const feature = featureId ? await getFeature(projectId, featureId) : null;
  if (result === "not_found" || !feature) {
    res.status(404).json(NO_FEATURE);
    return;
  }
  res.status(result === "started" ? 202 : 200).json({ feature });
}

const customSchema = z.object({ name: z.string().trim().min(1).max(FEATURE_NAME_MAX) });

// 自己输入一个功能名并开始追踪（同名的功能已经存在时，直接用已有的）
projectsRouter.post("/:id/features/custom", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const parsed = customSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: `请输入功能名，不超过 ${FEATURE_NAME_MAX} 个字` });
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  const { result, featureId } = await addCustomFeature(req.params.id, parsed.data.name, gateFor(req, "analysis", "trace"));
  await respondTrace(res, req.params.id, result, featureId);
});

// 开始追踪清单里的一个功能。已经追踪过的不会重新追踪。
projectsRouter.post("/:id/features/:featureId/trace", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  const result = await startTrace(req.params.id, req.params.featureId, gateFor(req, "analysis", "trace"));
  await respondTrace(res, req.params.id, result, req.params.featureId);
});

// 一个功能的链路：状态、每一步的讲解，以及每一步对应的代码片段
projectsRouter.get("/:id/features/:featureId", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const feature = await getFeature(req.params.id, req.params.featureId);
  if (!feature) {
    res.status(404).json(NO_FEATURE);
    return;
  }
  res.json({ feature });
});

// ---------- 文件讲解和代码提问 ----------

// 每个文件是干嘛的、文件之间谁用到了谁；还没生成过时 guide 为 null
projectsRouter.get("/:id/guide", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  res.json({ guide: await getGuide(req.params.id) });
});

// 开始生成文件讲解。只负责"启动"，马上返回；已经生成过的不会重复生成。
projectsRouter.post("/:id/guide", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  if ((await startGuide(req.params.id, gateFor(req, "analysis", "guide"))) === "limit") {
    tooMany(res, "analysis");
    return;
  }
  const guide = await getGuide(req.params.id);
  res.status(guide?.status === "running" ? 202 : 200).json({ guide });
});

// 一个文件的完整代码，以及在这个文件里问过的问题
projectsRouter.get("/:id/files/:fileId", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const file = await getFile(req.params.id, req.params.fileId);
  if (!file) {
    res.status(404).json({ error: "找不到这个文件" });
    return;
  }
  res.json({ file });
});

const questionSchema = z.object({
  startLine: z.number().int().min(1),
  endLine: z.number().int().min(1),
  question: z.string().max(QUESTION_MAX).default(""),
});

// 对选中的几行代码提问。回答一般几秒钟就好，所以这个接口等 AI 答完再返回。
// 问过一模一样的问题时直接返回存下来的回答（200），新回答是 201。
projectsRouter.post("/:id/files/:fileId/questions", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const parsed = questionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: `请先选中几行代码；问题不超过 ${QUESTION_MAX} 个字` });
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  try {
    const result = await askQuestion({
      projectId: req.params.id,
      fileId: req.params.fileId,
      ...parsed.data,
      gate: gateFor(req, "chat", "question"),
    });
    res.status(result.cached ? 200 : 201).json(result);
  } catch (err) {
    if (err instanceof QuestionError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    // AI 那边出的问题：只把一句能看懂的原因告诉前端，细节留在服务器日志里
    console.error("[question] failed", req.params.fileId, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    res.status(502).json({ error: describeAiError(err) });
  }
});

// ---------- 概念清单 ----------

// 这个项目涉及的知识点，以及每个知识点在代码里的位置；还没生成过时 concepts 为 null
projectsRouter.get("/:id/concepts", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  res.json({ concepts: await getConcepts(req.params.id) });
});

// 开始生成概念清单。只负责"启动"，马上返回；已经生成过的不会重复生成。
projectsRouter.post("/:id/concepts", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  if ((await startConcepts(req.params.id, gateFor(req, "analysis", "concepts"))) === "limit") {
    tooMany(res, "analysis");
    return;
  }
  const concepts = await getConcepts(req.params.id);
  res.status(concepts?.status === "running" ? 202 : 200).json({ concepts });
});

// ---------- 针对代码出题 ----------

// 出过的所有题（按组）和答题统计。还没作答的题不带正确答案和讲解
projectsRouter.get("/:id/quiz", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  res.json(await getQuiz(req.params.id));
});

// 出新的一组题。只负责"启动"，马上返回；正在出题时不会重复启动。
projectsRouter.post("/:id/quiz", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  const result = await startQuizRound(req.params.id, gateFor(req, "analysis", "quiz"));
  if (result === "limit") {
    tooMany(res, "analysis");
    return;
  }
  res.status(result === "started" ? 202 : 200).json(await getQuiz(req.params.id));
});

const quizAnswerSchema = z.object({ choice: z.number().int().min(0).max(3) });

// 作答一道题：记下选的答案，返回正确答案和讲解。每道题只记第一次选的。
projectsRouter.post("/:id/quiz/questions/:questionId/answer", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const parsed = quizAnswerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "请选择一个选项" });
    return;
  }
  const question = await answerQuiz(req.params.id, req.params.questionId, parsed.data.choice);
  if (!question) {
    res.status(404).json({ error: "找不到这道题" });
    return;
  }
  res.json({ question });
});

// ---------- 答辩模拟 ----------

const NO_DEFENSE = { error: "找不到这场答辩" };

// 这个项目的所有答辩模拟（只有概要）
projectsRouter.get("/:id/defense", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  res.json(await listDefenses(req.params.id));
});

// 开始一场答辩模拟。AI 准备话题要几十秒，所以只负责"启动"，马上返回；
// 有还没结束的那一场时直接返回那一场。
projectsRouter.post("/:id/defense", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  const started = await startDefense(req.params.id, gateFor(req, "analysis", "defense"));
  if (started.result === "limit") {
    tooMany(res, "analysis");
    return;
  }
  const session = await getDefense(req.params.id, started.sessionId);
  res.status(started.result === "started" ? 202 : 200).json({ session });
});

// 一场答辩的全部问答
projectsRouter.get("/:id/defense/:sessionId", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const session = await getDefense(req.params.id, req.params.sessionId);
  if (!session) {
    res.status(404).json(NO_DEFENSE);
    return;
  }
  res.json({ session });
});

const defenseAnswerSchema = z.object({
  answer: z.string().max(ANSWER_MAX * 2).default(""),
  giveUp: z.boolean().default(false),
});

// 回答当前这一问（giveUp 为 true 表示答不上来）。等 AI 评价完再返回，一般十几秒。
projectsRouter.post("/:id/defense/:sessionId/answer", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const parsed = defenseAnswerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: `回答不超过 ${ANSWER_MAX} 个字` });
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  try {
    await answerDefense({
      projectId: req.params.id,
      sessionId: req.params.sessionId,
      ...parsed.data,
      gate: gateFor(req, "chat", "defense-answer"),
    });
    res.json({ session: await getDefense(req.params.id, req.params.sessionId) });
  } catch (err) {
    if (err instanceof DefenseError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error("[defense] review failed", req.params.sessionId, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    res.status(502).json({ error: describeAiError(err) });
  }
});

// 提前结束一场答辩
projectsRouter.post("/:id/defense/:sessionId/finish", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  try {
    if (!(await finishDefense(req.params.id, req.params.sessionId))) {
      res.status(404).json(NO_DEFENSE);
      return;
    }
    res.json({ session: await getDefense(req.params.id, req.params.sessionId) });
  } catch (err) {
    if (err instanceof DefenseError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    throw err;
  }
});

// ---------- 小改动任务 ----------

const NO_TASK = { error: "找不到这个任务" };

// 布置过的所有任务（按组）和完成情况
projectsRouter.get("/:id/tasks", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  res.json(await getTasks(req.params.id));
});

// 布置新的一组任务。只负责"启动"，马上返回；正在布置时不会重复启动。
projectsRouter.post("/:id/tasks", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  const result = await startTaskRound(req.params.id, gateFor(req, "analysis", "tasks"));
  if (result === "limit") {
    tooMany(res, "analysis");
    return;
  }
  res.status(result === "started" ? 202 : 200).json(await getTasks(req.params.id));
});

// 一个任务：说明、要改的那一段代码、看过的提示、每次提交的检查结果
projectsRouter.get("/:id/tasks/:taskId", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const task = await getTask(req.params.id, req.params.taskId);
  if (!task) {
    res.status(404).json(NO_TASK);
    return;
  }
  res.json({ task });
});

// 再看一条提示（提示是布置时就写好的，不调用 AI，不占次数）
projectsRouter.post("/:id/tasks/:taskId/hint", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!(await revealHint(req.params.id, req.params.taskId))) {
    res.status(404).json(NO_TASK);
    return;
  }
  res.json({ task: await getTask(req.params.id, req.params.taskId) });
});

const taskSubmitSchema = z.object({ code: z.string().max(CODE_MAX_CHARS * 2) });

// 提交改好的代码。等 AI 检查完再返回，一般十几秒。代码只读不运行。
projectsRouter.post("/:id/tasks/:taskId/submit", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  const parsed = taskSubmitSchema.safeParse(req.body);
  if (!parsed.success) {
    const tooLong = typeof req.body?.code === "string" && req.body.code.length > CODE_MAX_CHARS;
    res.status(400).json({ error: tooLong ? "提交的代码太长了。只需要提交任务指定的那一段" : "请提交改好的代码" });
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  try {
    await submitTask({
      projectId: req.params.id,
      taskId: req.params.taskId,
      code: parsed.data.code,
      gate: gateFor(req, "chat", "task-check"),
    });
    res.json({ task: await getTask(req.params.id, req.params.taskId) });
  } catch (err) {
    if (err instanceof TaskError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error("[tasks] check failed", req.params.taskId, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    res.status(502).json({ error: describeAiError(err) });
  }
});

// ---------- 掌握度地图 ----------

// 地图的全部数据：每个模块的掌握状态和依据。还没准备好时 modules 为 null
projectsRouter.get("/:id/mastery", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  res.json({ mastery: await getMastery(req.params.id) });
});

// 第一次打开地图时调用：让 AI 把每个文件归到全景图的模块里（每个项目只做一次，不占每日次数）
projectsRouter.post("/:id/mastery", async (req, res) => {
  if (!(await ownsProject(req.userId!, req.params.id))) {
    res.status(404).json(NO_PROJECT);
    return;
  }
  if (!hasApiKey()) {
    res.status(503).json(NO_KEY);
    return;
  }
  const result = await startMastery(req.params.id);
  if (result === "no_overview") {
    res.status(409).json({ error: "要先生成项目全景图，地图上的模块是从全景图来的" });
    return;
  }
  res.status(result === "started" ? 202 : 200).json({ mastery: await getMastery(req.params.id) });
});
