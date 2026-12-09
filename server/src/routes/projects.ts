import { Router, type Response } from "express";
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
  MAX_TRACES_PER_PROJECT,
  startFeatureList,
  startTrace,
  type StartTraceResult,
} from "../services/features";
import { getGuide, startGuide } from "../services/guide";
import { getProject, importProject, listProjects, ownsProject } from "../services/projects";
import { askQuestion, getFile, QUESTION_MAX, QuestionError } from "../services/questions";
import { getConcepts, startConcepts } from "../services/concepts";
import { answerQuiz, getQuiz, MAX_QUIZ_ROUNDS, startQuizRound } from "../services/quiz";
import {
  ANSWER_MAX,
  answerDefense,
  DefenseError,
  finishDefense,
  getDefense,
  listDefenses,
  MAX_DEFENSES_PER_PROJECT,
  startDefense,
} from "../services/defense";

export const projectsRouter = Router();

// 下面所有接口都需要登录
projectsRouter.use(requireAuth);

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
  await startOverview(req.params.id);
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
const TRACE_LIMIT = { error: `每个项目最多追踪 ${MAX_TRACES_PER_PROJECT} 个功能，这个项目已经用完了` };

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
  await startFeatureList(req.params.id);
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
    res.status(429).json(TRACE_LIMIT);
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
  const { result, featureId } = await addCustomFeature(req.params.id, parsed.data.name);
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
  const result = await startTrace(req.params.id, req.params.featureId);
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
  await startGuide(req.params.id);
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
    const result = await askQuestion({ projectId: req.params.id, fileId: req.params.fileId, ...parsed.data });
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
  await startConcepts(req.params.id);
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
  const result = await startQuizRound(req.params.id);
  if (result === "limit") {
    res.status(429).json({ error: `每个项目最多出 ${MAX_QUIZ_ROUNDS} 组题，这个项目已经用完了` });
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
  const started = await startDefense(req.params.id);
  if (started.result === "limit") {
    res.status(429).json({ error: `每个项目最多 ${MAX_DEFENSES_PER_PROJECT} 场答辩模拟，这个项目已经用完了` });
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
    await answerDefense({ projectId: req.params.id, sessionId: req.params.sessionId, ...parsed.data });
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
