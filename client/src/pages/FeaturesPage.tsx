import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import {
  addCustomFeature,
  ApiError,
  FEATURE_NAME_MAX,
  getFeatures,
  getProject,
  startFeatureList,
  type FeaturesResponse,
  type FeatureSummary,
} from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { AppHeader } from '../components/AppHeader'
import { FailedCard, PrimaryButton, ProgressSteps, type ProgressStep } from '../components/GenerationCards'
import { UsageNote } from '../components/UsageBits'
import { POP_COLORS } from '../format'
import { useUsageLeft } from '../usage'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const POLL_MS = 2000

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; data: FeaturesResponse }

// 按功能追踪的第一页：这个项目有哪些功能。AI 列一份清单，也可以自己输入一个。
// 点一个功能进入它的链路页面。
export function FeaturesPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  // 从项目详情页点"找出功能"进来时，自动开始
  const autoStart = (location.state as { autoStart?: boolean } | null)?.autoStart === true
  const [state, setState] = useState<State>({ status: 'loading' })
  const full = useUsageLeft('analysis') === 0
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const data = await startFeatureList(id)
      setState((s) => (s.status === 'ready' ? { ...s, data } : s))
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id])

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getFeatures(id)])
      .then(([project, data]) => {
        if (cancelled) return
        setState({ status: 'ready', projectName: project.project.name, data })
        if (autoStart && data.list === null) void start()
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这个项目' : '加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id, autoStart, start])

  // 清单还在列，或者有功能正在追踪：每 2 秒查一次
  const busy =
    state.status === 'ready' &&
    (state.data.list?.status === 'running' || state.data.features.some((f) => f.status === 'running'))
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => {
      getFeatures(id)
        .then((data) => setState((s) => (s.status === 'ready' ? { ...s, data } : s)))
        .catch(() => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [busy, id])

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-6 pb-24 sm:px-10">
        <Link to={`/projects/${id}`} className="link-underline mt-8 inline-block text-sm">
          ← 返回项目
        </Link>

        {state.status === 'loading' && (
          <p role="status" className="mt-10 text-sm text-muted">
            正在加载…
          </p>
        )}
        {state.status === 'error' && (
          <div className="mt-10">
            <h1 className="text-4xl text-ink">{state.message}</h1>
            <p className="mt-3 text-muted">它可能已经不存在，或者不属于当前账号。</p>
          </div>
        )}
        {state.status === 'ready' && (
          <>
            <header className="mt-6">
              <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
                <span className="size-2 rounded-full bg-pop-coral" />
                按功能追踪
              </span>
              <AnimatedTitle
                segments={[state.projectName]}
                className="mt-4 text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
              />
              <p className="mt-4 max-w-2xl text-muted">
                选一个功能，看它从你在界面上点下去开始，经过前端、接口、数据库，再回到你眼前的每一步，以及每一步对应的代码。
              </p>
            </header>

            {state.data.list === null && state.data.features.length === 0 && (
              <StartCard onStart={start} starting={starting} error={startError} />
            )}
            {state.data.list?.status === 'running' && <ListProgress stage={state.data.list.stage} />}
            {state.data.list?.status === 'failed' && (
              <FailedCard
                title="这次没能列出功能"
                message={state.data.list.error}
                onRetry={start}
                starting={starting}
                error={startError}
              />
            )}

            {state.data.features.length > 0 && (
              <section aria-label="功能列表" className="mt-10">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-2xl text-ink">这个项目能做的事</h2>
                  <p className="text-sm text-muted">
                    已追踪 {state.data.features.filter((f) => f.status !== 'idle').length} 个 · <UsageNote kind="analysis" />
                  </p>
                </div>
                <ul className="mt-5 grid gap-4 sm:grid-cols-2">
                  {state.data.features.map((f, i) => (
                    <FeatureCard key={f.id} projectId={id} feature={f} index={i} />
                  ))}
                </ul>
              </section>
            )}

            {/* 清单还没列、但想直接输入功能名也可以 */}
            <CustomFeature
              projectId={id}
              full={full}
              hasList={state.data.features.length > 0}
            />
            {state.data.list === null && state.data.features.length > 0 && (
              <p className="mt-6 text-sm text-muted">
                还没让 AI 列过功能清单。
                <button type="button" onClick={start} disabled={starting} className="link-underline ml-1">
                  让 AI 找一找
                </button>
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function StartCard({ onStart, starting, error }: { onStart: () => void; starting: boolean; error: string | null }) {
  return (
    <section className="mt-10 rounded-card bg-surface p-6 sm:p-8">
      <h2 className="text-2xl text-ink">先让 AI 找出这个项目的功能</h2>
      <p className="mt-2 max-w-2xl text-muted">
        AI 会读一遍代码，列出使用者能做的几件事，比如"登录""上传文件"。大约需要半分钟，每个项目只列一次。
      </p>
      <div className="mt-6">
        <PrimaryButton onClick={onStart} disabled={starting}>
          {starting ? '正在开始…' : '找出功能'}
        </PrimaryButton>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </section>
  )
}

const LIST_STEPS = [
  { key: 'reading', title: '读代码', text: '数一数代码量，决定怎么读', color: 'bg-pop-blue' },
  { key: 'summarizing', title: '写文件摘要', text: '项目较大时，先给每个文件写摘要', color: 'bg-pop-coral' },
  { key: 'listing', title: '列出功能', text: '从使用者的角度找出能做的事', color: 'bg-pop-yellow' },
] as const

function ListProgress({ stage }: { stage: string }) {
  // stage 形如 reading、summarizing:1/2、listing:full
  const [name, extra] = stage.split(':')
  const active = Math.max(0, LIST_STEPS.findIndex((s) => s.key === name))
  const steps: ProgressStep[] = LIST_STEPS.map((s) => {
    if (s.key !== 'summarizing') return s
    if (extra === 'full') return { ...s, skipped: true, text: '代码不多，可以一次读完，跳过这一步' }
    return { ...s, extra: name === 'summarizing' ? extra : undefined }
  })
  return (
    <ProgressSteps
      heading="AI 正在找这个项目的功能…"
      hint="大约需要半分钟，项目较大时会久一些。可以先离开这个页面，回来时进度还在。"
      steps={steps}
      active={active}
    />
  )
}

function statusChip(f: FeatureSummary): { text: string; className: string } {
  if (f.status === 'running') return { text: '追踪中…', className: 'bg-pop-yellow text-ink' }
  if (f.status === 'failed') return { text: '没成功，可重试', className: 'bg-danger/8 text-danger' }
  if (f.notFound) return { text: '代码里没找到', className: 'bg-surface-strong text-ink' }
  if (f.status === 'done') return { text: '已追踪', className: 'bg-pop-green text-ink' }
  return { text: '还没追踪', className: 'bg-surface text-muted' }
}

function FeatureCard({ projectId, feature, index }: { projectId: string; feature: FeatureSummary; index: number }) {
  const reduce = useReducedMotion()
  const chip = statusChip(feature)
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 20, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...spring, delay: reduce ? 0 : Math.min(index, 10) * 0.05 }}
      whileHover={reduce ? undefined : { y: -4 }}
      whileTap={reduce ? undefined : { scale: 0.98 }}
    >
      <Link
        to={`/projects/${projectId}/features/${feature.id}`}
        // 还没追踪过的功能，点进去就自动开始
        state={feature.status === 'idle' ? { autoStart: true } : undefined}
        className="flex h-full items-start gap-4 rounded-card border border-line bg-paper p-5 hover:border-ink"
      >
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-bold text-ink"
          style={{ background: POP_COLORS[index % POP_COLORS.length] }}
        >
          {index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display text-xl font-bold break-words text-ink">{feature.name}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip.className}`}>{chip.text}</span>
          </span>
          <span className="mt-1 block text-sm text-muted">
            {feature.description || (feature.source === 'custom' ? '你自己输入的功能' : '')}
          </span>
        </span>
        <span aria-hidden="true" className="mt-2 shrink-0 font-display text-lg font-bold text-ink">
          →
        </span>
      </Link>
    </motion.li>
  )
}

// 自己输入一个功能名。提交后后端会新建这个功能并开始追踪，这里直接跳到它的链路页面看进度
function CustomFeature({ projectId, full, hasList }: { projectId: string; full: boolean; hasList: boolean }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '') {
      setError('先输入一个功能名，比如"登录"')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const { feature } = await addCustomFeature(projectId, trimmed)
      navigate(`/projects/${projectId}/features/${feature.id}`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '没能开始追踪，请检查网络后重试')
      setSubmitting(false)
    }
  }

  return (
    <section aria-label="自己输入功能" className="mt-10 rounded-card bg-surface p-6 sm:p-8">
      <h2 className="text-2xl text-ink">{hasList ? '没有你想看的？' : '已经知道想看哪个功能？'}</h2>
      <p className="mt-1.5 max-w-2xl text-sm text-muted">
        自己输入一个功能名，AI 会去代码里找它的链路。代码里没有这个功能的话，会如实告诉你没找到。
      </p>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor="custom-feature" className="block text-sm font-semibold text-ink">
            功能名
          </label>
          <input
            id="custom-feature"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={FEATURE_NAME_MAX}
            placeholder="例如：修改密码"
            autoComplete="off"
            disabled={full || submitting}
            className="mt-1.5 w-full rounded-field border border-line-strong bg-paper px-4 py-3 text-ink placeholder:text-muted disabled:opacity-60"
          />
        </div>
        <PrimaryButton type="submit" disabled={full || submitting}>
          {submitting ? '正在开始…' : '追踪这个功能'}
        </PrimaryButton>
      </form>
      {full && <p className="mt-3 text-sm text-muted">今天的分析次数用完了，明天 0 点恢复。上面已经追踪过的功能仍然可以看。</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </section>
  )
}
