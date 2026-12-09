// 封装 fetch：自动带上 token，统一处理错误
const TOKEN_KEY = 'token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  // 上传文件用 FormData，浏览器会自己设置 Content-Type（带分隔符），这里不能覆盖
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(`/api${path}`, { ...options, headers })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new ApiError(res.status, data.error ?? `请求失败（${res.status}）`)
  }
  return data as T
}

export interface User {
  id: string
  email: string
}

export interface AuthResponse {
  token: string
  user: User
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
  tooLarge: number
  generated: number
  encoding: number
  overLimit: number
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
  files: ProjectFile[]
}

export interface ImportResponse {
  project: ProjectDetail
  // true 表示这份代码之前导入过，直接用了已有的解析结果
  cached: boolean
}

export const MAX_ZIP_BYTES = 100 * 1024 * 1024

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
  limit: { max: number; used: number }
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
  limit: { max: number; used: number; maxLines: number }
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
