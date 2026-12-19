// 封装 fetch：统一处理错误。
// 本机模式下后端就在这台电脑上，不需要登录；登录模式下登录凭证在 cookie 里，浏览器会自动带上（见 session.ts）
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// session.ts 会填上这两项。放在这里是为了不让这个文件反过来依赖 session.ts
export const apiHooks = {
  hosted: false, // 是不是登录模式（后端在服务器上）。只影响连不上时的提示怎么写
  onUnauthorized: () => {}, // 后端说"请先登录"时调用
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  // 上传文件用 FormData，浏览器会自己设置 Content-Type（带分隔符），这里不能覆盖
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')

  let res: Response
  try {
    res = await fetch(`/api${path}`, { ...options, headers })
  } catch {
    throw new ApiError(
      0,
      apiHooks.hosted ? '连不上服务器，请检查网络后重试' : '连不上本机的后端。请确认 server 已经启动（见 README 的“启动”一节）',
    )
  }
  if (res.status === 204) return undefined as T // 没有内容（比如退出登录、删除）
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    // 登录页自己会显示"邮箱或密码错误"，其他地方收到 401 说明登录失效了
    if (res.status === 401 && !path.startsWith('/auth/')) apiHooks.onUnauthorized()
    // 后端没开时，开发服务器的转发会返回 5xx 且没有内容
    const down = apiHooks.hosted ? '服务器没有响应，请稍后再试' : '本机的后端没有响应。请确认 server 已经启动'
    const fallback = res.status >= 500 ? down : `请求失败（${res.status}）`
    throw new ApiError(res.status, data.error ?? fallback)
  }
  return data as T
}

// ---------- 设置：用哪家 AI、使用者自己的 API key ----------

export type ProviderId = 'anthropic' | 'openai' | 'deepseek' | 'qwen' | 'kimi' | 'ollama' | 'custom'

// 后端只告诉前端"有没有、从哪来、末四位"，不会返回完整的 key
export interface ClaudeKeyStatus {
  configured: boolean
  source: 'app' | 'env' | null // app：在设置里填的；env：写在 server/.env 里的（只有本机模式才会用）
  hint: string | null // 末四位
}

// 现在用的这家能不能用了。claude 单独给 Claude 那一栏用
export interface ApiKeyStatus extends ClaudeKeyStatus {
  provider: ProviderId
  providerName: string
  claude: ClaudeKeyStatus
}

// 美元 / 每百万 token
export interface Price {
  input: number
  output: number
}

export interface TierPrices {
  strong: Price | null // null：没填价格
  fast: Price | null
}

export interface ProviderPreset {
  id: ProviderId
  name: string
  baseUrl: string
  strongModel: string
  fastModel: string
  prices: TierPrices
  needsKey: boolean
  keyUrl: string | null
  note: string
  baseUrlChoices: string[] | null // 登录模式下地址只能从这几个里选；null 表示可以随便填
}

export interface SavedProvider {
  provider: ProviderId
  baseUrl: string
  strongModel: string
  fastModel: string
  prices: TierPrices
  hasKey: boolean
  keyHint: string | null
}

export interface ProviderSettings {
  active: ProviderId
  presets: ProviderPreset[]
  saved: Partial<Record<ProviderId, SavedProvider>>
}

export type ProviderInput =
  | { provider: 'anthropic' }
  | {
      provider: Exclude<ProviderId, 'anthropic'>
      baseUrl: string
      apiKey?: string // 不填就用之前保存的
      strongModel: string
      fastModel: string
      prices: TierPrices
    }

// 累计花了多少钱（每次调用 Claude 后端都会记一笔）
export interface Spending {
  totalUsd: number
  monthUsd: number
  calls: number
  unpricedCalls: number // 没填价格的服务调用的次数，没算进金额
  since: string | null // 第一笔记录的时间；还没花过钱时为空
}

export function getSettings() {
  return api<{ apiKey: ApiKeyStatus; provider: ProviderSettings; spending: Spending }>('/settings')
}

// 切换用哪家 AI。换成别家时后端会先检测，不能用时抛出带原因的错误
export function saveProvider(input: ProviderInput) {
  return api<{ apiKey: ApiKeyStatus; provider: ProviderSettings }>('/settings/provider', { method: 'PUT', body: JSON.stringify(input) })
}

// 保存 key。后端会先检测它能不能用，不能用时抛出带原因的错误
export function saveApiKey(key: string) {
  return api<{ apiKey: ApiKeyStatus }>('/settings/api-key', { method: 'PUT', body: JSON.stringify({ key }) })
}

export function clearApiKey() {
  return api<{ apiKey: ApiKeyStatus }>('/settings/api-key', { method: 'DELETE' })
}

export function testApiKey() {
  return api<{ ok: true }>('/settings/api-key/test', { method: 'POST' })
}

// ---------- 项目 ----------

export interface LanguageStat {
  name: string
  files: number
  lines: number
}

export interface Technology {
  name: string
  category: string
  // 出处：在哪个文件的第几行看出来用了这项技术
  evidence: { path: string; line: number | null }
}

export interface Dependency {
  name: string
  version: string | null
  kind: 'runtime' | 'dev'
  ecosystem: string
  manifest: string
  line: number | null
}

export interface ProjectSummary {
  id: string
  name: string
  source: 'zip' | 'github'
  sourceUrl: string | null
  fileCount: number
  totalLines: number
  totalTokens: number
  chunkCount: number
  skippedCount: number
  createdAt: string
  techStack: { languages: LanguageStat[]; technologies: Technology[] }
}

export interface CodeChunk {
  index: number
  startLine: number
  endLine: number
  tokenEstimate: number
}

export interface ProjectFile {
  id: string
  path: string
  language: string
  lineCount: number
  sizeBytes: number
  tokenEstimate: number
  chunks: CodeChunk[]
}

export interface SkippedCounts {
  ignoredDir: number
  ignoredFile: number
  binary: number
  tooLarge?: number // 旧版本导入的项目才有
  generated: number
  encoding: number
  overLimit?: number // 旧版本导入的项目才有
}

export interface ProjectDetail extends ProjectSummary {
  dependencies: Dependency[]
  skipped: SkippedCounts
  chunkMaxTokens: number
  // 全景图的状态：null 表示还没生成过
  overviewStatus: OverviewStatus | null
  // 按功能追踪的功能清单状态：null 表示还没列过
  featureListStatus: OverviewStatus | null
  // 文件讲解的状态：null 表示还没生成过
  fileGuideStatus: OverviewStatus | null
  // 概念清单的状态：null 表示还没生成过
  conceptListStatus: OverviewStatus | null
  // 出过几组题、开过几场答辩模拟
  quizRoundCount: number
  defenseCount: number
  // 布置过几组小改动任务
  taskRoundCount: number
  // 掌握度地图的准备状态：null 表示还没打开过
  masteryMapStatus: OverviewStatus | null
  files: ProjectFile[]
}

export interface ImportResponse {
  project: ProjectDetail
  // true 表示这份代码之前导入过，直接用了已有的解析结果
  cached: boolean
}

export function listProjects() {
  return api<{ projects: ProjectSummary[] }>('/projects')
}

export function getProject(id: string) {
  return api<{ project: ProjectDetail }>(`/projects/${encodeURIComponent(id)}`)
}

export function uploadProjectZip(file: File) {
  const body = new FormData()
  body.append('file', file)
  return api<ImportResponse>('/projects/upload', { method: 'POST', body })
}

// 删除项目和它的所有讲解、答题、答辩记录，不能恢复
export function deleteProject(id: string) {
  return api<Record<string, never>>(`/projects/${id}`, { method: 'DELETE' })
}

// ---------- 生成前估算花费 ----------

export type EstimateKind = 'overview' | 'guide' | 'features' | 'trace' | 'concepts' | 'quiz' | 'defense' | 'tasks' | 'mastery'

export interface Estimate {
  kind: EstimateKind
  provider: string // 现在用的是哪家
  typicalUsd: number | null // 大约。没填价格时为 null，算不出金额
  highUsd: number | null // 最多
  free: boolean // 本机模型，不花钱
  inputTokens: number // 大约要发给 AI 读多少 token
  summaryBatches: number // 要先分几批写文件摘要
  needsConfirm: boolean // 比较贵，点按钮后要再确认一次
}

export function getEstimate(projectId: string, kind: EstimateKind) {
  return api<{ estimate: Estimate }>(`/projects/${projectId}/estimate?kind=${kind}`)
}

export function importProjectFromGithub(url: string) {
  return api<ImportResponse>('/projects/github', { method: 'POST', body: JSON.stringify({ url }) })
}

// ---------- 项目全景图（AI 生成） ----------

export type OverviewStatus = 'running' | 'done' | 'failed'

// 代码定位：哪个文件的第几行到第几行
export interface CodeRef {
  path: string
  startLine: number
  endLine: number
}

export type ModuleLayer = 'frontend' | 'backend' | 'database' | 'external' | 'config' | 'other'

export interface OverviewModule {
  id: string
  name: string
  layer: ModuleLayer
  responsibility: string
  refs: CodeRef[]
}

export interface OverviewRelation {
  from: string
  to: string
  label: string
}

export interface OverviewFlowStep {
  // 模块 id，或者 'user'（使用者本人）
  from: string
  to: string
  action: string
  detail: string
  refs: CodeRef[]
}

export interface OverviewFlow {
  name: string
  description: string
  steps: OverviewFlowStep[]
}

export interface OverviewTechnology {
  name: string
  category: string
  what: string
  why: string
  refs: CodeRef[]
}

export interface OverviewContent {
  summary: string
  modules: OverviewModule[]
  relations: OverviewRelation[]
  flows: OverviewFlow[]
  technologies: OverviewTechnology[]
}

export interface OverviewCoverage {
  // full：AI 直接读了全部代码；summary：项目较大，先写文件摘要再汇总
  mode: 'full' | 'summary'
  filesTotal: number
  filesRead: number
  filesListedOnly: number
  requestTokens: number
  droppedRefs: number
}

export interface Overview {
  status: OverviewStatus
  // 生成中走到哪一步：reading / summarizing:3/12 / drawing / checking
  stage: string
  error: string | null
  model: string
  content: OverviewContent | null
  coverage: OverviewCoverage | null
  inputTokens: number
  outputTokens: number
  updatedAt: string
}

export function getOverview(projectId: string) {
  return api<{ overview: Overview | null }>(`/projects/${encodeURIComponent(projectId)}/overview`)
}

// 开始生成（已经生成过或正在生成时，只返回当前状态，不会重复生成）
export function startOverview(projectId: string) {
  return api<{ overview: Overview | null }>(`/projects/${encodeURIComponent(projectId)}/overview`, { method: 'POST' })
}

// ---------- 按功能追踪（AI 生成） ----------

// 链路上的一步发生在哪一层
export type FeatureLayer = 'ui' | 'client' | 'api' | 'logic' | 'data' | 'external' | 'response'

// idle：还没追踪过
export type FeatureStatus = 'idle' | 'running' | 'done' | 'failed'

export interface FeatureSummary {
  id: string
  name: string
  description: string
  // ai：AI 列出来的；custom：自己输入的
  source: 'ai' | 'custom'
  status: FeatureStatus
  stage: string
  error: string | null
  // 追踪完了，但代码里没有这个功能
  notFound: boolean
}

export interface FeaturesResponse {
  // 功能清单的生成状态；null 表示还没让 AI 列过
  list: { status: OverviewStatus; stage: string; error: string | null } | null
  features: FeatureSummary[]
  // 每个项目最多追踪多少个功能、已经用了多少个
}

export interface TraceStep {
  layer: FeatureLayer
  title: string
  explanation: string
  dataPassed: string
  // 这一步对应的代码位置；核对不上或者没有对应代码时为 null
  ref: CodeRef | null
  // 后端按行号从原文件里取出来的代码（不是 AI 写的）
  code: { language: string; lines: string[] } | null
}

export interface TraceContent {
  found: boolean
  notFoundReason: string
  summary: string
  steps: TraceStep[]
}

export interface TraceCoverage {
  // full：AI 读了全部代码；located：项目较大，只读了挑出来的相关文件
  mode: 'full' | 'located'
  filesTotal: number
  filesRead: number
  requestTokens: number
  droppedRefs: number
  adjustedRefs: number
}

export interface FeatureDetail {
  id: string
  name: string
  description: string
  source: 'ai' | 'custom'
  status: FeatureStatus
  // 追踪中走到哪一步：reading / summarizing:1/2 / locating / tracing:full / checking:located
  stage: string
  error: string | null
  model: string
  content: TraceContent | null
  coverage: TraceCoverage | null
  inputTokens: number
  outputTokens: number
  updatedAt: string
}

export const FEATURE_NAME_MAX = 30

function featuresPath(projectId: string) {
  return `/projects/${encodeURIComponent(projectId)}/features`
}

export function getFeatures(projectId: string) {
  return api<FeaturesResponse>(featuresPath(projectId))
}

// 让 AI 列出项目有哪些功能（已经列过或正在列时，只返回当前状态）
export function startFeatureList(projectId: string) {
  return api<FeaturesResponse>(featuresPath(projectId), { method: 'POST' })
}

export function getFeature(projectId: string, featureId: string) {
  return api<{ feature: FeatureDetail }>(`${featuresPath(projectId)}/${encodeURIComponent(featureId)}`)
}

// 开始追踪清单里的一个功能（已经追踪过的不会重新追踪）
export function startFeatureTrace(projectId: string, featureId: string) {
  return api<{ feature: FeatureDetail }>(`${featuresPath(projectId)}/${encodeURIComponent(featureId)}/trace`, {
    method: 'POST',
  })
}

// 自己输入一个功能名并开始追踪
export function addCustomFeature(projectId: string, name: string) {
  return api<{ feature: FeatureDetail }>(`${featuresPath(projectId)}/custom`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
}

// ---------- 文件讲解和代码提问 ----------

// 和某个文件有引用关系的另一个文件
export interface FileLink {
  fileId: string
  path: string
  // 在第几行引入的。"它用到了谁"里是本文件的行号；"谁用到了它"里是对方文件的行号
  line: number | null
  // import：按规则从代码里的 import 语句读出来的；ai：取自 AI 写的文件摘要（这种语言没有规则）
  source: 'import' | 'ai'
}

export interface KeyPart {
  name: string
  what: string
  startLine: number
  endLine: number
}

export interface GuideFile {
  id: string
  path: string
  language: string
  lineCount: number
  // 这个文件是干嘛的；AI 没有读内容的文件（很大的数据文件、空文件）为 null
  purpose: string | null
  keyParts: KeyPart[]
  uses: FileLink[]
  usedBy: FileLink[]
}

export interface FileGuide {
  status: OverviewStatus
  // 生成中走到哪一步：reading / summarizing:1/2 / relating
  stage: string
  error: string | null
  inputTokens: number
  outputTokens: number
  files: GuideFile[]
}

export interface FileAnswer {
  id: string
  startLine: number
  endLine: number
  question: string
  answer: string
  // 逐段说明：行号都在提问时选中的范围内
  lines: { startLine: number; endLine: number; note: string }[]
  related: { path: string; why: string; fileId: string | null }[]
  model: string
  createdAt: string
}

export interface FileContent {
  id: string
  path: string
  language: string
  lineCount: number
  lines: string[]
  // 在这个文件里问过的问题，最新的在前
  questions: FileAnswer[]
  // 每个项目最多提多少个问题、已经提了多少个、一次最多选多少行
  limit: { maxLines: number }
}

export const QUESTION_MAX = 300

export function getGuide(projectId: string) {
  return api<{ guide: FileGuide | null }>(`/projects/${encodeURIComponent(projectId)}/guide`)
}

// 开始生成文件讲解（已经生成过或正在生成时，只返回当前状态）
export function startGuide(projectId: string) {
  return api<{ guide: FileGuide | null }>(`/projects/${encodeURIComponent(projectId)}/guide`, { method: 'POST' })
}

export function getFileContent(projectId: string, fileId: string) {
  return api<{ file: FileContent }>(`/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`)
}

// 对选中的几行提问。question 留空表示"这几行代码是什么意思？"。要等 AI 答完才返回，一般几秒钟
export function askFileQuestion(projectId: string, fileId: string, startLine: number, endLine: number, question: string) {
  return api<{ question: FileAnswer; cached: boolean }>(
    `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/questions`,
    { method: 'POST', body: JSON.stringify({ startLine, endLine, question }) },
  )
}

// ---------- 概念清单（AI 生成） ----------

// 带文件 id 的代码位置：可以直接跳到文件讲解页的那几行
export interface LinkedRef extends CodeRef {
  fileId: string | null
}

export type ConceptCategory = 'language' | 'frontend' | 'backend' | 'database' | 'network' | 'security' | 'tooling' | 'other'

export interface Concept {
  name: string
  category: ConceptCategory
  // must：答辩很可能问到，必须能讲清楚；good：了解即可
  level: 'must' | 'good'
  what: string
  inProject: string
  askedLike: string
  refs: (LinkedRef & { note: string })[]
}

export interface ConceptList {
  status: OverviewStatus
  // 生成中走到哪一步：reading / summarizing:1/2 / listing:full / checking:summary
  stage: string
  error: string | null
  concepts: Concept[]
  coverage: {
    mode: 'full' | 'summary'
    filesTotal: number
    requestTokens: number
    droppedRefs: number
    adjustedRefs: number
    droppedConcepts: number
  } | null
  inputTokens: number
  outputTokens: number
}

export function getConcepts(projectId: string) {
  return api<{ concepts: ConceptList | null }>(`/projects/${encodeURIComponent(projectId)}/concepts`)
}

// 开始生成概念清单（已经生成过或正在生成时，只返回当前状态）
export function startConcepts(projectId: string) {
  return api<{ concepts: ConceptList | null }>(`/projects/${encodeURIComponent(projectId)}/concepts`, { method: 'POST' })
}

// 文件讲解页的链接；带上行号的话，打开后会自动选中并滚到那几行
export function fileLink(projectId: string, fileId: string, startLine?: number, endLine?: number): string {
  const base = `/projects/${projectId}/files/${fileId}`
  return startLine ? `${base}?lines=${startLine}-${endLine ?? startLine}` : base
}

// ---------- 针对代码出题 ----------

export type QuizKind = 'remove' | 'change' | 'purpose' | 'flow'

export interface QuizQuestion {
  id: string
  index: number
  kind: QuizKind
  question: string
  options: string[]
  ref: LinkedRef
  // 后端按行号从原文件里取出来的代码（不是 AI 写的）
  code: { language: string; lines: string[] } | null
  // 选了第几个；还没作答时为 null
  chosenIndex: number | null
  // 作答之后才有
  correctIndex: number | null
  explanation: string | null
}

export interface QuizRound {
  id: string
  index: number
  status: OverviewStatus
  // 出题中走到哪一步：reading / writing:full / checking:picked
  stage: string
  error: string | null
  coverage: { mode: 'full' | 'picked'; filesTotal: number; filesRead: number; requestTokens: number; droppedQuestions: number } | null
  questions: QuizQuestion[]
}

export interface QuizResponse {
  rounds: QuizRound[]
  stats: { total: number; answered: number; correct: number }
  // 最多出几组、已经出了几组、每组几题
  perRound: number
}

export function getQuiz(projectId: string) {
  return api<QuizResponse>(`/projects/${encodeURIComponent(projectId)}/quiz`)
}

// 出新的一组题（正在出题时只返回当前状态；上一组失败了会重试那一组）
export function startQuizRound(projectId: string) {
  return api<QuizResponse>(`/projects/${encodeURIComponent(projectId)}/quiz`, { method: 'POST' })
}

// 作答一道题，返回带正确答案和讲解的题目。每道题只记第一次选的答案
export function answerQuizQuestion(projectId: string, questionId: string, choice: number) {
  return api<{ question: QuizQuestion }>(
    `/projects/${encodeURIComponent(projectId)}/quiz/questions/${encodeURIComponent(questionId)}/answer`,
    { method: 'POST', body: JSON.stringify({ choice }) },
  )
}

// ---------- 答辩模拟 ----------

// good 答对 / partial 不完整 / wrong 答错 / skipped 答不上来
export type Verdict = 'good' | 'partial' | 'wrong' | 'skipped'
export type DefenseStatus = 'preparing' | 'active' | 'finished' | 'failed'
export type VerdictCounts = Record<Verdict, number>

export interface DefenseSummary {
  id: string
  status: DefenseStatus
  stage: string
  error: string | null
  createdAt: string
  answered: number
  verdicts: VerdictCounts
}

export interface DefenseTurn {
  id: string
  index: number
  topic: string
  // 是不是接着上一问的追问
  followUp: boolean
  question: string
  ref: LinkedRef | null
  // 还没回答时为 null；答不上来时是空字符串
  answer: string | null
  verdict: Verdict | null
  feedback: string
  keyPoints: string[]
}

export interface DefenseSession {
  id: string
  status: DefenseStatus
  // 准备中走到哪一步：reading / summarizing:1/2 / planning:full / checking:summary
  stage: string
  error: string | null
  // 结束时老师的总评；提前结束的没有
  closing: string
  coverage: { mode: 'full' | 'summary'; filesTotal: number; requestTokens: number; droppedRefs: number } | null
  createdAt: string
  // 这一场大概一共几问
  plannedTurns: number
  verdicts: VerdictCounts
  turns: DefenseTurn[]
  limits: { answerMax: number }
}

function defensePath(projectId: string) {
  return `/projects/${encodeURIComponent(projectId)}/defense`
}

export function listDefenses(projectId: string) {
  return api<{ sessions: DefenseSummary[] }>(defensePath(projectId))
}

// 开始一场答辩模拟（有还没结束的那一场时，直接返回那一场）
export function startDefense(projectId: string) {
  return api<{ session: DefenseSession }>(defensePath(projectId), { method: 'POST' })
}

export function getDefense(projectId: string, sessionId: string) {
  return api<{ session: DefenseSession }>(`${defensePath(projectId)}/${encodeURIComponent(sessionId)}`)
}

// 回答当前这一问（giveUp 表示答不上来）。要等 AI 评价完才返回，一般十秒左右
export function answerDefense(projectId: string, sessionId: string, answer: string, giveUp: boolean) {
  return api<{ session: DefenseSession }>(`${defensePath(projectId)}/${encodeURIComponent(sessionId)}/answer`, {
    method: 'POST',
    body: JSON.stringify({ answer, giveUp }),
  })
}

// 提前结束一场答辩
export function finishDefense(projectId: string, sessionId: string) {
  return api<{ session: DefenseSession }>(`${defensePath(projectId)}/${encodeURIComponent(sessionId)}/finish`, {
    method: 'POST',
  })
}

// ---------- 小改动任务 ----------

export type TaskLevel = 'easy' | 'medium'
export type TaskVerdict = 'pass' | 'almost' | 'fail'

export interface TaskSummary {
  id: string
  index: number
  level: TaskLevel
  title: string
  description: string
  ref: LinkedRef
  status: 'open' | 'passed'
  attemptCount: number
  lastVerdict: TaskVerdict | null
}

export interface TaskRound {
  id: string
  index: number
  status: OverviewStatus
  // 布置中走到哪一步：reading / writing:full / checking:picked
  stage: string
  error: string | null
  tasks: TaskSummary[]
}

export interface TasksResponse {
  rounds: TaskRound[]
  stats: { total: number; tried: number; passed: number }
  perRound: number
}

// 逐行对比的一行：same 没变 / add 你加的 / del 你删的
export interface DiffRow {
  type: 'same' | 'add' | 'del'
  text: string
  oldLine: number | null
  newLine: number | null
}

export interface TaskAttempt {
  index: number
  verdict: TaskVerdict
  feedback: {
    summary: string
    points: { ok: boolean; text: string; line: number | null }[]
    nextStep: string
  }
  diff: DiffRow[]
  code: string
  createdAt: string
}

export interface TaskDetail extends TaskSummary {
  roundIndex: number
  // 要改的那一段原代码（按行）
  code: { language: string; lines: string[] } | null
  // 已经看过的提示
  hints: string[]
  hintsTotal: number
  // 验收要点：通过之后才有
  criteria: string[] | null
  attempts: TaskAttempt[]
  limits: { maxChars: number }
}

const tasksPath = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/tasks`
const taskPath = (projectId: string, taskId: string) => `${tasksPath(projectId)}/${encodeURIComponent(taskId)}`

export function getTasks(projectId: string) {
  return api<TasksResponse>(tasksPath(projectId))
}

// 布置新的一组任务（正在布置时只返回当前状态）
export function startTaskRound(projectId: string) {
  return api<TasksResponse>(tasksPath(projectId), { method: 'POST' })
}

export function getTask(projectId: string, taskId: string) {
  return api<{ task: TaskDetail }>(taskPath(projectId, taskId))
}

// 再看一条提示
export function revealTaskHint(projectId: string, taskId: string) {
  return api<{ task: TaskDetail }>(`${taskPath(projectId, taskId)}/hint`, { method: 'POST' })
}

// 提交改好的代码，等 AI 检查完再返回
export function submitTask(projectId: string, taskId: string, code: string) {
  return api<{ task: TaskDetail }>(`${taskPath(projectId, taskId)}/submit`, { method: 'POST', body: JSON.stringify({ code }) })
}

// ---------- 掌握度地图 ----------

// unknown 还没有记录 / weak 盲区 / partial 半懂 / mastered 已掌握
export type MasteryState = 'unknown' | 'weak' | 'partial' | 'mastered'

export interface MasteryModule {
  id: string
  name: string
  layer: ModuleLayer
  responsibility: string
  refs: LinkedRef[]
  fileCount: number
  state: MasteryState
  // 0–100；还没有记录时是 null
  score: number | null
  records: number
  quiz: {
    answered: number
    correct: number
    wrong: { id: string; question: string; chosen: string; correct: string; explanation: string; ref: LinkedRef }[]
  }
  defense: {
    answered: number
    good: number
    weak: {
      sessionId: string
      topic: string
      question: string
      verdict: 'partial' | 'wrong' | 'skipped'
      feedback: string
      keyPoints: string[]
      ref: LinkedRef | null
    }[]
  }
  tasks: { tried: number; passed: number; open: { id: string; title: string }[] }
  concepts: { name: string; must: boolean; what: string; askedLike: string }[]
}

export interface Mastery {
  projectName: string
  overviewStatus: OverviewStatus | null
  // "每个文件属于哪个模块"整理到哪了；null 表示还没整理过
  map: { status: OverviewStatus; stage: string; error: string | null } | null
  rules: { masteredAt: number; weakBelow: number; minRecords: number }
  modules: MasteryModule[] | null
  totals: { modules: number; mastered: number; partial: number; weak: number; unknown: number; records: number } | null
  unplaced: { defense: number } | null
}

export function getMastery(projectId: string) {
  return api<{ mastery: Mastery }>(`/projects/${encodeURIComponent(projectId)}/mastery`)
}

// 第一次打开地图时调用：让 AI 把每个文件归到模块里（已经整理过时只返回当前状态）
export function startMastery(projectId: string) {
  return api<{ mastery: Mastery }>(`/projects/${encodeURIComponent(projectId)}/mastery`, { method: 'POST' })
}
