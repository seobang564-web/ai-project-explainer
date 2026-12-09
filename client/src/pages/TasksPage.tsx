import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ApiError,
  getProject,
  getTask,
  getTasks,
  revealTaskHint,
  startTaskRound,
  submitTask,
  type DiffRow,
  type TaskAttempt,
  type TaskDetail,
  type TaskLevel,
  type TaskRound,
  type TaskSummary,
  type TasksResponse,
  type TaskVerdict,
} from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { AppHeader } from '../components/AppHeader'
import { FloatingShapes, type ShapeSpec } from '../components/FloatingShapes'
import { FailedCard, PrimaryButton, ProgressSteps } from '../components/GenerationCards'
import { RichText } from '../components/RichText'
import { SHAPES as ICONS } from '../components/Shapes'
import { UsageNote } from '../components/UsageBits'
import { IntroCard, RefLink, SectionHeading, StatPills, ThinkingDots, type IntroPoint } from '../components/VerifyBits'
import { fileKind, POP_CYCLE } from '../fileKinds'
import { rangeText } from '../text'
import { useUsageLeft } from '../usage'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const
const POLL_MS = 2000

const HERO_SHAPES: ShapeSpec[] = [
  { kind: 'braces', top: '8%', left: '66%', size: 52, depth: 0.7, rotate: -8, show: 'hidden md:block' },
  { kind: 'check', top: '44%', left: '78%', size: 54, depth: 0.9, rotate: 6, show: 'hidden md:block' },
  { kind: 'sparkle', top: '6%', left: '88%', size: 34, depth: 1.2, show: 'hidden md:block' },
]

const LEVELS: Record<TaskLevel, { label: string; badge: string }> = {
  easy: { label: '入门', badge: 'bg-pop-green' },
  medium: { label: '进阶', badge: 'bg-pop-purple' },
}

const VERDICTS: Record<TaskVerdict, { label: string; chip: string; tint: string; title: string }> = {
  pass: { label: '通过了', chip: 'bg-pop-green text-ink', tint: 'bg-pop-green/22', title: '改对了！' },
  almost: { label: '差一点', chip: 'bg-pop-yellow text-ink', tint: 'bg-pop-yellow/28', title: '就差一点' },
  fail: { label: '还不行', chip: 'bg-pop-coral text-ink', tint: 'bg-pop-coral/16', title: '还没改对' },
}

function Chip() {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-pop-green/35 px-3 py-1 text-xs font-bold text-ink">
      <span className="size-2 rounded-full bg-pop-green" />
      小改动任务
    </span>
  )
}

// ---------- 任务列表 ----------

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; data: TasksResponse }

// 小改动任务：AI 布置几个小任务，你自己动手改代码，改完让 AI 检查。
export function TasksPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  // 从项目详情页点"布置第一组任务"进来时，自动开始
  const autoStart = (location.state as { autoStart?: boolean } | null)?.autoStart === true
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const noneLeft = useUsageLeft('analysis') === 0
  const reduce = useReducedMotion()

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const data = await startTaskRound(id)
      setState((s) => (s.status === 'ready' ? { ...s, data } : s))
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始布置任务，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id])

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getTasks(id)])
      .then(([project, data]) => {
        if (cancelled) return
        setState({ status: 'ready', projectName: project.project.name, data })
        if (autoStart && data.rounds.length === 0) void start()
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

  const running = state.status === 'ready' && state.data.rounds.some((r) => r.status === 'running')
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      getTasks(id)
        .then((data) => setState((s) => (s.status === 'ready' ? { ...s, data } : s)))
        .catch(() => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [running, id])

  const data = state.status === 'ready' ? state.data : null
  const rounds = data?.rounds ?? []
  const hasFailed = rounds.some((r) => r.status === 'failed')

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
        {state.status === 'ready' && data && (
          <>
            <header className="relative mt-6 pb-2">
              <FloatingShapes shapes={HERO_SHAPES} baseDelay={0.2} />
              <div className="relative">
                <Chip />
                <AnimatedTitle
                  segments={[state.projectName]}
                  className="mt-4 max-w-3xl text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
                />
                {data.stats.total > 0 ? (
                  <StatPills
                    stats={[
                      { value: data.stats.total, label: '个任务', tint: 'bg-pop-blue/20' },
                      { value: data.stats.tried, label: '个动手试过', tint: 'bg-pop-yellow/30' },
                      { value: data.stats.passed, label: '个已经通过', tint: 'bg-pop-green/28' },
                    ]}
                  />
                ) : (
                  <p className="mt-4 max-w-2xl text-muted">能看懂和能动手改是两回事。让 AI 布置几个小改动，自己改出来试试。</p>
                )}
              </div>
            </header>

            {rounds.length === 0 && (
              <IntroCard
                tint="bg-pop-green/18"
                title="让 AI 布置几个小任务"
                text="一次布置 3 个，大约需要一分钟。每个任务只要改一小段代码。"
                points={INTRO}
                button="布置第一组任务"
                onStart={start}
                starting={starting}
                disabled={noneLeft}
                error={startError}
              >
                <p className="mt-3">
                  <UsageNote kind="analysis" />
                </p>
              </IntroCard>
            )}

            {rounds.map((round) => (
              <RoundSection key={round.id} projectId={id} round={round} onRetry={start} starting={starting} />
            ))}

            {rounds.length > 0 && !running && !hasFailed && (
              <div className="mt-10 flex flex-wrap items-center gap-4">
                <motion.button
                  type="button"
                  onClick={start}
                  disabled={starting || noneLeft}
                  whileHover={reduce || starting || noneLeft ? undefined : { y: -2 }}
                  whileTap={reduce || starting || noneLeft ? undefined : { scale: 0.94 }}
                  transition={bouncy}
                  className="rounded-full border-2 border-dashed border-ink bg-pop-green/30 px-5 py-2 font-bold text-ink disabled:opacity-60"
                >
                  {starting ? '正在开始…' : '＋ 再布置一组'}
                </motion.button>
                <UsageNote kind="analysis" />
              </div>
            )}
            {rounds.length > 0 && startError && (
              <p role="alert" className="mt-3 text-sm font-medium text-danger">
                {startError}
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}

const INTRO: IntroPoint[] = [
  { icon: 'braces', title: '改你自己的代码', text: '比如“给这个接口的返回值加一个字段”。' },
  { icon: 'question', title: '卡住了有提示', text: '三条提示一条比一条具体，但不直接给答案。' },
  { icon: 'check', title: 'AI 看你改得对不对', text: '只读代码、不运行，告诉你哪一行还差什么。' },
]

const STEPS = [
  { key: 'reading', title: '读代码', text: '项目较大时，挑一部分文件来布置', color: 'bg-pop-blue' },
  { key: 'writing', title: '想任务', text: '找出改一小段就能完成的改动', color: 'bg-pop-green' },
  { key: 'checking', title: '核对代码位置', text: '位置对不上的任务不要', color: 'bg-pop-yellow' },
] as const

function RoundSection({
  projectId,
  round,
  onRetry,
  starting,
}: {
  projectId: string
  round: TaskRound
  onRetry: () => void
  starting: boolean
}) {
  const [name] = round.stage.split(':')
  return (
    <section className="mt-12" aria-label={`第 ${round.index} 组任务`}>
      <SectionHeading icon={round.index % 2 === 1 ? 'braces' : 'brackets'} title={`第 ${round.index} 组`} />
      {round.status === 'running' && (
        <ProgressSteps
          heading="AI 正在布置任务…"
          hint="大约需要一分钟。可以先离开这个页面，回来时进度还在。"
          steps={[...STEPS]}
          active={Math.max(0, STEPS.findIndex((s) => s.key === name))}
        />
      )}
      {round.status === 'failed' && (
        <div className="max-w-3xl">
          <FailedCard title="这一组任务没有布置成功" message={round.error} onRetry={onRetry} starting={starting} error={null} />
        </div>
      )}
      {round.status === 'done' && (
        <ul className="mt-5 grid gap-4 md:grid-cols-3">
          {round.tasks.map((task, i) => (
            <TaskCard key={task.id} projectId={projectId} task={task} number={i + 1} />
          ))}
        </ul>
      )}
    </section>
  )
}

function statusChip(task: TaskSummary): { text: string; className: string } {
  if (task.status === 'passed') return { text: '✓ 已通过', className: 'bg-pop-green text-ink' }
  if (task.lastVerdict) return { text: `${VERDICTS[task.lastVerdict].label} · 交了 ${task.attemptCount} 次`, className: VERDICTS[task.lastVerdict].chip }
  return { text: '还没动手', className: 'bg-surface text-ink' }
}

function TaskCard({ projectId, task, number }: { projectId: string; task: TaskSummary; number: number }) {
  const reduce = useReducedMotion()
  const level = LEVELS[task.level] ?? LEVELS.easy
  const chip = statusChip(task)
  const kind = fileKind(task.ref.path)
  const passed = task.status === 'passed'
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={reduce ? undefined : { y: -6, rotate: number % 2 === 0 ? 0.6 : -0.6 }}
      transition={{ ...bouncy, delay: reduce ? 0 : (number - 1) * 0.07 }}
    >
      <Link
        to={`/projects/${projectId}/tasks/${task.id}`}
        className={`flex h-full flex-col rounded-card border-2 border-ink p-5 ${passed ? 'bg-pop-green/22' : 'bg-paper'}`}
      >
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`flex size-10 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-bold text-ink ${POP_CYCLE[(number + 2) % POP_CYCLE.length]}`}
          >
            {passed ? '✓' : number}
          </span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${level.badge}`}>{level.label}</span>
          <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold ${chip.className}`}>{chip.text}</span>
        </div>
        <h3 className="mt-4 text-xl leading-snug text-ink">{task.title}</h3>
        <p className="mt-2 flex-1 text-sm text-muted">
          <RichText text={task.description} />
        </p>
        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-ink">
          <span className={`rounded-md px-1.5 py-px font-mono text-[10px] ${kind.badge}`}>{kind.label}</span>
          <span className="font-mono break-all">{task.ref.path.slice(task.ref.path.lastIndexOf('/') + 1)}</span>
          <span className="font-semibold text-muted">{rangeText(task.ref.startLine, task.ref.endLine)}</span>
        </p>
        <span className="mt-4 font-display text-sm font-bold text-ink">{passed ? '回看我的改法 →' : task.attemptCount > 0 ? '接着改 →' : '开始动手 →'}</span>
      </Link>
    </motion.li>
  )
}

// ---------- 一个任务 ----------

type TaskState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; task: TaskDetail }

const draftKey = (taskId: string) => `task-draft:${taskId}`

// 做任务的页面：左边是任务说明和提示，右边直接改那一段代码，改完提交给 AI 检查。
export function TaskPage() {
  const { id = '', taskId = '' } = useParams()
  const [state, setState] = useState<TaskState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    getTask(id, taskId)
      .then(({ task }) => {
        if (!cancelled) setState({ status: 'ready', task })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这个任务' : '加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id, taskId])

  return (
    <div className="min-h-dvh">
      <AppHeader wide />
      <main className="mx-auto max-w-7xl px-6 pb-24 sm:px-10">
        <Link to={`/projects/${id}/tasks`} className="link-underline mt-8 inline-block text-sm">
          ← 返回任务列表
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
          <Workbench key={state.task.id} projectId={id} task={state.task} onChange={(task) => setState({ status: 'ready', task })} />
        )}
      </main>
    </div>
  )
}

function Workbench({ projectId, task, onChange }: { projectId: string; task: TaskDetail; onChange: (task: TaskDetail) => void }) {
  const reduce = useReducedMotion()
  const original = useMemo(() => (task.code?.lines ?? []).join('\n'), [task.code])
  const last = task.attempts.at(-1) ?? null
  const passed = task.status === 'passed'
  // 编辑框里一开始放什么：没交过的草稿 > 上次提交的版本 > 原代码
  const [code, setCode] = useState(() => (passed ? (last?.code ?? original) : (localStorage.getItem(draftKey(task.id)) ?? last?.code ?? original)))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hinting, setHinting] = useState(false)
  const noneLeft = useUsageLeft('chat') === 0
  const resultRef = useRef<HTMLDivElement>(null)
  const level = LEVELS[task.level] ?? LEVELS.easy
  const unchanged = code.replace(/\s+/g, '') === original.replace(/\s+/g, '')

  function edit(next: string) {
    setCode(next)
    localStorage.setItem(draftKey(task.id), next)
  }

  async function submit() {
    setSubmitting(true)
    setError(null)
    try {
      const result = await submitTask(projectId, task.id, code)
      localStorage.removeItem(draftKey(task.id))
      onChange(result.task)
      // 等结果卡片出现后滚过去
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '没能提交，请检查网络后重试')
    } finally {
      setSubmitting(false)
    }
  }

  async function moreHint() {
    setHinting(true)
    try {
      onChange((await revealTaskHint(projectId, task.id)).task)
    } catch {
      // 看提示失败不影响做任务，再点一次就行
    } finally {
      setHinting(false)
    }
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      {/* 左边：任务说明、提示 */}
      <div className="space-y-5 lg:sticky lg:top-6">
        <motion.section
          className={`rounded-card p-6 sm:p-8 ${passed ? 'bg-pop-green/22' : 'bg-pop-green/14'}`}
          initial={reduce ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Chip />
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${level.badge}`}>{level.label}</span>
            {passed && (
              <motion.span
                className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-paper"
                initial={reduce ? false : { scale: 0 }}
                animate={{ scale: 1 }}
                transition={bouncy}
              >
                ✓ 已通过
              </motion.span>
            )}
          </div>
          <h1 className="mt-4 text-3xl leading-tight text-ink sm:text-4xl">{task.title}</h1>
          <p className="mt-4 text-lg leading-relaxed font-medium text-ink">
            <RichText text={task.description} />
          </p>
          <div className="mt-5">
            <p className="text-sm font-bold text-ink">要改的地方（点开可以先看这段代码的讲解）</p>
            <div className="mt-2">
              <RefLink projectId={projectId} target={task.ref} newTab />
            </div>
          </div>
        </motion.section>

        <section className="rounded-card bg-pop-yellow/22 p-6">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="block size-8 shrink-0 [&>svg]:size-full">
              {ICONS.question}
            </span>
            <h2 className="text-xl text-ink">卡住了？看提示</h2>
          </div>
          <ol className="mt-4 space-y-3">
            <AnimatePresence initial={false}>
              {task.hints.map((hint, i) => (
                <motion.li
                  key={i}
                  className="flex gap-3 rounded-field bg-paper p-4"
                  initial={reduce ? false : { opacity: 0, y: -10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={bouncy}
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold text-ink ${POP_CYCLE[i % POP_CYCLE.length]}`}
                  >
                    {i + 1}
                  </span>
                  <p className="text-ink">
                    <span className="sr-only">提示 {i + 1}：</span>
                    <RichText text={hint} />
                  </p>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
          {task.hints.length < task.hintsTotal ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                onClick={moreHint}
                disabled={hinting}
                whileHover={reduce ? undefined : { scale: 1.05 }}
                whileTap={reduce ? undefined : { scale: 0.94 }}
                transition={bouncy}
                className="rounded-full border-2 border-ink bg-paper px-4 py-1.5 text-sm font-bold text-ink disabled:opacity-60"
              >
                {task.hints.length === 0 ? '看第 1 条提示' : `再看一条（第 ${task.hints.length + 1} 条）`}
              </motion.button>
              <span className="text-sm text-ink/75">共 {task.hintsTotal} 条，一条比一条具体。看提示不占次数。</span>
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink/75">提示都看完了。还是卡住的话，先提交一次，看看 AI 说差在哪。</p>
          )}
        </section>

        {task.criteria && (
          <section className="rounded-card bg-pop-blue/14 p-6">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="block size-8 shrink-0 [&>svg]:size-full">
                {ICONS.check}
              </span>
              <h2 className="text-xl text-ink">这个任务检查的是这几点</h2>
            </div>
            <ul className="mt-4 space-y-2">
              {task.criteria.map((c, i) => (
                <li key={i} className="flex gap-2 text-ink">
                  <span aria-hidden="true" className="font-bold text-success">
                    ✓
                  </span>
                  <RichText text={c} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* 右边：改代码、提交、看结果 */}
      <div className="min-w-0 space-y-5">
        <section className="overflow-hidden rounded-card border-2 border-ink bg-paper">
          <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b-2 border-ink bg-surface px-5 py-3">
            <p className="min-w-0 text-sm">
              <span className="font-mono font-bold break-all text-ink">{task.ref.path}</span>
              <span className="ml-2 whitespace-nowrap text-muted">原文件{rangeText(task.ref.startLine, task.ref.endLine)}</span>
            </p>
            {!passed && (
              <button
                type="button"
                onClick={() => edit(original)}
                disabled={code === original || submitting}
                className="shrink-0 rounded-full bg-paper px-3 py-1 text-sm font-semibold text-ink hover:bg-surface-strong disabled:opacity-50"
              >
                恢复原样
              </button>
            )}
          </header>
          <CodeEditor
            label={`${task.ref.path} 里要改的这一段代码`}
            value={code}
            onChange={edit}
            startLine={task.ref.startLine}
            readOnly={passed || submitting}
          />
        </section>

        {!passed && (
          <div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <PrimaryButton onClick={submit} disabled={submitting || unchanged || noneLeft}>
                {submitting ? 'AI 正在检查…' : last ? '再提交一次' : '提交检查'}
              </PrimaryButton>
              <UsageNote kind="chat" />
            </div>
            <p className="mt-2 text-sm text-muted">
              {unchanged ? '先在上面的框里改代码，改了才能提交。' : '提交后 AI 只会读你的代码，不会运行它。'}
              也可以在自己的编辑器里改好，再把这一段整个贴进来。
            </p>
            {error && (
              <p role="alert" className="mt-2 text-sm font-medium text-danger">
                {error}
              </p>
            )}
            {submitting && (
              <div className="mt-4">
                <ThinkingDots text="AI 正在看你改了什么，一般十几秒…" />
              </div>
            )}
          </div>
        )}

        <div ref={resultRef} className="scroll-mt-6 space-y-5">
          {last && <AttemptCard key={last.index} attempt={last} latest projectId={projectId} passed={passed} />}
          {task.attempts.length > 1 && (
            <details className="rounded-card bg-surface p-5">
              <summary className="cursor-pointer font-display text-base font-bold text-ink">之前的 {task.attempts.length - 1} 次提交</summary>
              <div className="mt-4 space-y-4">
                {task.attempts
                  .slice(0, -1)
                  .reverse()
                  .map((a) => (
                    <AttemptCard key={a.index} attempt={a} latest={false} projectId={projectId} passed={false} />
                  ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  )
}

// 带行号的代码编辑框。行号从这一段在原文件里的起始行开始，和 AI 反馈里说的"第几行"对得上。
function CodeEditor({
  label,
  value,
  onChange,
  startLine,
  readOnly,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  startLine: number
  readOnly: boolean
}) {
  const lineCount = value.split('\n').length
  // Tab 键默认用来缩进。按一下 Esc 之后，Tab 恢复成"跳到下一个控件"，方便只用键盘的人离开编辑框
  const [tabIndents, setTabIndents] = useState(true)

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Escape') {
      setTabIndents(false)
      return
    }
    if (e.key !== 'Tab' || !tabIndents || readOnly || e.shiftKey) return
    e.preventDefault()
    const el = e.currentTarget
    const { selectionStart: from, selectionEnd: to } = el
    onChange(`${value.slice(0, from)}  ${value.slice(to)}`)
    requestAnimationFrame(() => el.setSelectionRange(from + 2, from + 2))
  }

  return (
    <div className="flex max-h-[34rem] overflow-y-auto font-mono text-[13px] leading-6">
      <div aria-hidden="true" className="shrink-0 bg-surface py-3 pr-3 pl-4 text-right text-muted select-none">
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i}>{startLine + i}</div>
        ))}
      </div>
      <textarea
        aria-label={label}
        aria-describedby="editor-keys"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => setTabIndents(true)}
        readOnly={readOnly}
        rows={lineCount}
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className={`min-w-0 flex-1 resize-none overflow-x-auto bg-paper py-3 pr-4 pl-3 whitespace-pre text-ink outline-none focus-visible:bg-pop-yellow/8 ${
          readOnly ? 'cursor-default' : ''
        }`}
      />
      <span id="editor-keys" className="sr-only">
        按 Tab 缩进两格。想用 Tab 离开编辑框时，先按一下 Esc。
      </span>
    </div>
  )
}

// 一次提交的检查结果：结论、逐条说明、下一步，以及你改了哪几行
function AttemptCard({
  attempt,
  latest,
  projectId,
  passed,
}: {
  attempt: TaskAttempt
  latest: boolean
  projectId: string
  passed: boolean
}) {
  const reduce = useReducedMotion()
  const verdict = VERDICTS[attempt.verdict] ?? VERDICTS.fail
  const changed = attempt.diff.filter((r) => r.type !== 'same').length
  return (
    <motion.section
      aria-label={`第 ${attempt.index} 次提交的检查结果`}
      className={`rounded-card p-6 ${latest ? 'sm:p-8' : ''} ${verdict.tint}`}
      initial={reduce || !latest ? false : { opacity: 0, y: 24, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={bouncy}
    >
      <div className="flex flex-wrap items-center gap-3">
        {latest && (
          <motion.span
            aria-hidden="true"
            className="block size-12 shrink-0 [&>svg]:size-full"
            initial={reduce ? false : { scale: 0, rotate: -60 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ ...bouncy, delay: reduce ? 0 : 0.15 }}
          >
            {attempt.verdict === 'pass' ? ICONS.sparkle : attempt.verdict === 'almost' ? ICONS.magnifier : ICONS.question}
          </motion.span>
        )}
        <div>
          <p className="text-xs font-bold text-ink/70">第 {attempt.index} 次提交</p>
          <h2 className={latest ? 'text-3xl text-ink' : 'text-xl text-ink'}>{verdict.title}</h2>
        </div>
        <span className={`ml-auto rounded-full px-3 py-1 text-sm font-bold ${verdict.chip}`}>{verdict.label}</span>
      </div>

      <p className={`mt-4 font-medium text-ink ${latest ? 'text-lg leading-relaxed' : ''}`}>
        <RichText text={attempt.feedback.summary} />
      </p>

      <ul className="mt-4 space-y-2">
        {attempt.feedback.points.map((p, i) => (
          <motion.li
            key={i}
            className="flex items-start gap-3 rounded-field bg-paper p-3.5"
            initial={reduce || !latest ? false : { opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ ...spring, delay: reduce || !latest ? 0 : 0.2 + i * 0.07 }}
          >
            <span
              aria-hidden="true"
              className={`flex size-7 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold ${
                p.ok ? 'bg-pop-green text-ink' : 'bg-danger text-paper'
              }`}
            >
              {p.ok ? '✓' : '✗'}
            </span>
            <p className="min-w-0 flex-1 text-ink">
              <span className="sr-only">{p.ok ? '做到了：' : '还没做到：'}</span>
              <RichText text={p.text} />
              {p.line !== null && (
                <span className="ml-2 inline-block rounded-full bg-surface px-2 py-px text-xs font-bold whitespace-nowrap text-ink">第 {p.line} 行</span>
              )}
            </p>
          </motion.li>
        ))}
      </ul>

      {attempt.feedback.nextStep && (
        <p className="mt-4 rounded-field border-2 border-ink bg-paper p-4 text-ink">
          <span className="font-display font-bold">{attempt.verdict === 'pass' ? '这个改动的作用：' : '下一步：'}</span>
          <RichText text={attempt.feedback.nextStep} />
        </p>
      )}

      <details className="mt-4" open={latest && attempt.verdict !== 'pass' ? true : undefined}>
        <summary className="cursor-pointer text-sm font-bold text-ink">看看这次改了哪几行（{changed} 行有变化）</summary>
        <DiffView rows={attempt.diff} />
      </details>

      {latest && passed && (
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to={`/projects/${projectId}/tasks`} className="rounded-full bg-ink px-5 py-2.5 font-semibold text-paper">
            做下一个任务
          </Link>
          <Link to={`/projects/${projectId}/mastery`} className="rounded-full border-2 border-ink bg-paper px-5 py-2.5 font-semibold text-ink">
            去看掌握度地图
          </Link>
        </div>
      )}
      <p className="mt-4 text-xs text-ink/70">AI 只读了代码，没有运行。它的判断也可能出错，拿不准时自己在项目里跑一下。</p>
    </motion.section>
  )
}

// 你改了哪几行：绿色是加的，红色是删的；没变的行只留改动前后各两行
function DiffView({ rows }: { rows: DiffRow[] }) {
  const visible = useMemo(() => {
    const keep = new Set<number>()
    rows.forEach((r, i) => {
      if (r.type !== 'same') for (let j = i - 2; j <= i + 2; j++) keep.add(j)
    })
    const out: ({ kind: 'row'; row: DiffRow; key: number } | { kind: 'gap'; key: number })[] = []
    let lastIndex = -1
    rows.forEach((row, i) => {
      if (!keep.has(i)) return
      if (i > lastIndex + 1) out.push({ kind: 'gap', key: -i - 1 })
      out.push({ kind: 'row', row, key: i })
      lastIndex = i
    })
    if (lastIndex !== -1 && lastIndex < rows.length - 1) out.push({ kind: 'gap', key: -rows.length - 1 })
    return out
  }, [rows])

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="这次提交改了哪几行"
      className="mt-3 max-h-80 overflow-auto rounded-field border border-line-strong/50 bg-paper py-2 font-mono text-[13px] leading-6"
    >
      <table className="w-full border-separate border-spacing-0">
        <tbody>
          {visible.map((item) =>
            item.kind === 'gap' ? (
              <tr key={item.key}>
                <td colSpan={3} className="px-4 text-muted select-none">
                  ⋯
                </td>
              </tr>
            ) : (
              <tr key={item.key} className={item.row.type === 'add' ? 'bg-pop-green/25' : item.row.type === 'del' ? 'bg-pop-coral/20' : undefined}>
                <td aria-hidden="true" className="w-px pr-2 pl-4 text-right whitespace-nowrap text-muted select-none">
                  {item.row.type === 'del' ? '' : item.row.newLine}
                </td>
                <td className="w-px pr-2 font-bold text-ink select-none">
                  <span aria-hidden="true">{item.row.type === 'add' ? '+' : item.row.type === 'del' ? '−' : ' '}</span>
                  <span className="sr-only">{item.row.type === 'add' ? '加了：' : item.row.type === 'del' ? '删了：' : ''}</span>
                </td>
                <td className={`pr-4 whitespace-pre text-ink ${item.row.type === 'del' ? 'line-through decoration-ink/40' : ''}`}>
                  {item.row.text || '​'}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  )
}
