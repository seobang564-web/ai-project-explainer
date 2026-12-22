import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import {
  answerDefense,
  ApiError,
  fileLink,
  finishDefense,
  getDefense,
  getProject,
  listDefenses,
  startDefense,
  type DefenseSession,
  type DefenseSummary,
  type DefenseTurn,
  type Verdict,
  type VerdictCounts,
} from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { CostConfirmDialog, CostLine } from '../components/CostEstimate'
import { useCostGate, type CostGate } from '../costGate'
import { FeatureFrame } from '../components/FeatureFrame'
import { FloatingShapes, type ShapeSpec } from '../components/FloatingShapes'
import { FailedCard, PrimaryButton, ProgressSteps, type ProgressStep } from '../components/GenerationCards'
import { RichText } from '../components/RichText'
import { SHAPES as ICONS } from '../components/Shapes'
import { IntroCard, RefLink, SectionHeading, ThinkingDots, type IntroPoint } from '../components/VerifyBits'
import type { GuideKey } from '../featureGuides'
import { formatDate } from '../format'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const
const POLL_MS = 2000

const HERO_SHAPES: ShapeSpec[] = [
  { kind: 'question', top: '4%', left: '64%', size: 60, depth: 0.7, rotate: -8, show: 'hidden md:block' },
  { kind: 'check', top: '42%', left: '76%', size: 48, depth: 0.9, rotate: 6, show: 'hidden md:block' },
  { kind: 'braces', top: '6%', left: '87%', size: 52, depth: 0.6, rotate: 8, show: 'hidden md:block' },
  { kind: 'dot', top: '64%', left: '91%', size: 14, depth: 1.3, show: 'hidden md:block' },
]

// 评价的中文说法和颜色
const VERDICTS: Record<Verdict, { label: string; badge: string; tint: string }> = {
  good: { label: '答对了', badge: 'bg-pop-green text-ink', tint: 'bg-pop-green/16' },
  partial: { label: '不完整', badge: 'bg-pop-yellow text-ink', tint: 'bg-pop-yellow/22' },
  wrong: { label: '答错了', badge: 'bg-danger text-paper', tint: 'bg-pop-coral/12' },
  skipped: { label: '答不上来', badge: 'bg-surface-strong text-ink', tint: 'bg-surface' },
}

function PageShell({
  projectId,
  guide,
  back,
  children,
}: {
  projectId: string
  // 两边侧栏放哪一份说明：答辩大厅，还是进行中的一场
  guide: GuideKey
  back?: { to: string; text: string }
  children: React.ReactNode
}) {
  return (
    <FeatureFrame guide={guide} width="narrow">
      <Link to={back?.to ?? `/projects/${projectId}`} className="link-underline mt-8 inline-block text-sm">
        ← {back?.text ?? '返回项目'}
      </Link>
      {children}
    </FeatureFrame>
  )
}

function Chip() {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-pop-pink/30 px-3 py-1 text-xs font-bold text-ink">
      <span className="size-2 rounded-full bg-pop-pink" />
      答辩模拟
    </span>
  )
}

// 三个数字：答对 / 不完整 / 答错或答不上来
function VerdictPills({ counts, large = false }: { counts: VerdictCounts; large?: boolean }) {
  const items = [
    { n: counts.good, label: '答对', tint: 'bg-pop-green/25' },
    { n: counts.partial, label: '不完整', tint: 'bg-pop-yellow/30' },
    { n: counts.wrong + counts.skipped, label: '没答上', tint: 'bg-pop-coral/18' },
  ]
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item.label} className={`flex items-baseline gap-1.5 rounded-2xl ${large ? 'px-4 py-2' : 'px-3 py-1'} ${item.tint}`}>
          <span className={`font-display leading-none font-bold text-ink ${large ? 'text-3xl' : 'text-lg'}`}>{item.n}</span>
          <span className={`font-semibold text-ink ${large ? 'text-sm' : 'text-xs'}`}>{item.label}</span>
        </li>
      ))}
    </ul>
  )
}

// ---------- 入口页：开始一场，或者回看以前的 ----------

type LobbyState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; sessions: DefenseSummary[] }

export function DefensePage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const cost = useCostGate(id, 'defense')
  const [state, setState] = useState<LobbyState>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), listDefenses(id)])
      .then(([project, data]) => {
        if (!cancelled) setState({ status: 'ready', projectName: project.project.name, ...data })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这个项目' : '加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id])

  async function start() {
    setStarting(true)
    setStartError(null)
    try {
      const { session } = await startDefense(id)
      navigate(`/projects/${id}/defense/${session.id}`)
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始，请检查网络后重试')
      setStarting(false)
    }
  }

  return (
    <PageShell projectId={id} guide="defense">
      {state.status === 'loading' && (
        <p role="status" className="mt-10 text-sm text-muted">
          正在加载…
        </p>
      )}
      {state.status === 'error' && (
        <div className="mt-10">
          <h1 className="text-4xl text-ink">{state.message}</h1>
          <p className="mt-3 text-muted">它可能已经被删除了。可以回到首页，看看现在有哪些项目。</p>
        </div>
      )}
      {state.status === 'ready' && (
        <Lobby
          projectId={id}
          projectName={state.projectName}
          sessions={state.sessions}
          // 接着上次那场不花新的准备费用，只有开新的一场才先看花费
          onStart={(resume) => (resume ? void start() : void cost.request(start))}
          starting={starting}
          error={startError}
          estimate={cost.estimate}
        />
      )}
      <CostConfirmDialog gate={cost} what="一场答辩" />
    </PageShell>
  )
}

const INTRO: IntroPoint[] = [
  { icon: 'question', title: '老师一问，你一答', text: '由浅入深，一次只问一个问题，你打字回答。' },
  { icon: 'nodes', title: '答得好会追问', text: '像真实答辩那样，顺着你的回答往深处问。' },
  { icon: 'magnifier', title: '答不上来不要紧', text: '给你要点，并带你回到那段代码的讲解。' },
]

function Lobby({
  projectId,
  projectName,
  sessions,
  onStart,
  starting,
  error,
  estimate,
}: {
  projectId: string
  projectName: string
  sessions: DefenseSummary[]
  onStart: (resume: boolean) => void
  starting: boolean
  error: string | null
  estimate: CostGate['estimate']
}) {
  const reduce = useReducedMotion()
  const open = sessions.find((s) => s.status === 'active' || s.status === 'preparing' || s.status === 'failed')
  return (
    <>
      <header className="relative mt-6 pb-2">
        <FloatingShapes shapes={HERO_SHAPES} baseDelay={0.2} />
        <div className="relative">
          <Chip />
          <AnimatedTitle
            segments={[projectName]}
            className="mt-4 max-w-2xl text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
          />
          <p className="mt-4 max-w-xl text-muted">AI 扮演答辩老师，针对你的项目连续提问。练一场，就知道哪些地方还讲不清楚。</p>
        </div>
      </header>

      <IntroCard
        tint="bg-pop-pink/16"
        title={open ? '你有一场还没结束的答辩' : '来一场模拟答辩'}
        text={
          open
            ? '可以接着上次的进度继续。'
            : '一场 6 到 8 个问题，大约 10 分钟。老师先用半分钟左右读你的项目、准备问题。'
        }
        points={INTRO}
        button={open ? '继续这一场' : '开始答辩'}
        onStart={() => onStart(open !== undefined)}
        starting={starting}
        error={error}
      >
        {!open && <CostLine estimate={estimate} />}
      </IntroCard>

      {sessions.length > 0 && (
        <section className="mt-12">
          <SectionHeading icon="check" title="答辩记录" hint="点进去可以回看每一问的点评和要点。" />
          <ul className="mt-5 space-y-3">
            {sessions.map((s, i) => (
              <motion.li
                key={s.id}
                initial={reduce ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...spring, delay: reduce ? 0 : i * 0.05 }}
                whileHover={reduce ? undefined : { y: -3 }}
              >
                <Link
                  to={`/projects/${projectId}/defense/${s.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border-2 border-line bg-paper p-5 hover:border-ink"
                >
                  <span className="font-display text-xl font-bold text-ink">第 {sessions.length - i} 场</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${sessionChip(s).className}`}>{sessionChip(s).text}</span>
                  <span className="text-sm text-muted">{formatDate(s.createdAt)}</span>
                  <span className="ml-auto flex items-center gap-3">
                    {s.answered > 0 && <VerdictPills counts={s.verdicts} />}
                    <span aria-hidden="true" className="font-display text-lg font-bold text-ink">
                      →
                    </span>
                  </span>
                </Link>
              </motion.li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function sessionChip(s: DefenseSummary): { text: string; className: string } {
  if (s.status === 'preparing') return { text: '老师准备中…', className: 'bg-pop-yellow text-ink' }
  if (s.status === 'active') return { text: `进行中，已答 ${s.answered} 问`, className: 'bg-pop-pink text-ink' }
  if (s.status === 'failed') return { text: '没准备成功，可重试', className: 'bg-danger/8 text-danger' }
  return { text: `已结束，共 ${s.answered} 问`, className: 'bg-pop-green text-ink' }
}

// ---------- 一场答辩 ----------

type SessionState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; session: DefenseSession }

export function DefenseSessionPage() {
  const { id = '', sessionId = '' } = useParams()
  const [state, setState] = useState<SessionState>({ status: 'loading' })
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getDefense(id, sessionId)])
      .then(([project, data]) => {
        if (!cancelled) setState({ status: 'ready', projectName: project.project.name, session: data.session })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这场答辩' : '加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id, sessionId])

  // 老师还在准备问题：每 2 秒查一次
  const preparing = state.status === 'ready' && state.session.status === 'preparing'
  useEffect(() => {
    if (!preparing) return
    const timer = setInterval(() => {
      getDefense(id, sessionId)
        .then(({ session }) => setState((s) => (s.status === 'ready' ? { ...s, session } : s)))
        .catch(() => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [preparing, id, sessionId])

  const setSession = useCallback((session: DefenseSession) => {
    setState((s) => (s.status === 'ready' ? { ...s, session } : s))
  }, [])

  // 准备失败后重试：后端会重新准备同一场
  async function retry() {
    setRetrying(true)
    setRetryError(null)
    try {
      const { session } = await startDefense(id)
      if (session.id === sessionId) setSession(session)
      else setSession((await getDefense(id, sessionId)).session)
    } catch (err) {
      setRetryError(err instanceof ApiError ? err.message : '没能开始，请检查网络后重试')
    } finally {
      setRetrying(false)
    }
  }

  return (
    <PageShell projectId={id} guide="defenseSession" back={{ to: `/projects/${id}/defense`, text: '返回答辩模拟' }}>
      {state.status === 'loading' && (
        <p role="status" className="mt-10 text-sm text-muted">
          正在加载…
        </p>
      )}
      {state.status === 'error' && (
        <div className="mt-10">
          <h1 className="text-4xl text-ink">{state.message}</h1>
          <p className="mt-3 text-muted">它可能已经被删除了。可以回到首页，看看现在有哪些项目。</p>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          <header className="mt-6">
            <Chip />
            <h1 className="mt-4 text-[2rem] leading-[1.15] break-words text-ink sm:text-4xl">{state.projectName}</h1>
          </header>
          {state.session.status === 'preparing' && <Preparing stage={state.session.stage} />}
          {state.session.status === 'failed' && (
            <FailedCard
              title="老师这次没能准备好问题"
              message={state.session.error}
              onRetry={retry}
              starting={retrying}
              error={retryError}
            />
          )}
          {(state.session.status === 'active' || state.session.status === 'finished') && (
            <Conversation projectId={id} session={state.session} onUpdate={setSession} />
          )}
        </>
      )}
    </PageShell>
  )
}

const STEPS = [
  { key: 'reading', title: '读项目', text: '数一数代码量，决定怎么读', color: 'bg-pop-blue' },
  { key: 'summarizing', title: '写文件摘要', text: '项目较大时，先给每个文件写摘要', color: 'bg-pop-coral' },
  { key: 'planning', title: '准备问题', text: '由浅入深准备 6 个话题', color: 'bg-pop-pink' },
  { key: 'checking', title: '核对代码位置', text: '每个问题对应到真实的代码', color: 'bg-pop-green' },
] as const

function Preparing({ stage }: { stage: string }) {
  const [name, extra] = stage.split(':')
  const active = Math.max(0, STEPS.findIndex((s) => s.key === name))
  const steps: ProgressStep[] = STEPS.map((s) => {
    if (s.key !== 'summarizing') return s
    if (extra === 'full') return { ...s, skipped: true, text: '代码不多，可以一次读完，跳过这一步' }
    return { ...s, extra: name === 'summarizing' ? extra : undefined }
  })
  return (
    <ProgressSteps
      heading="老师正在看你的项目、准备问题…"
      hint="大约需要半分钟，项目较大时会久一些。可以先离开这个页面，回来时进度还在。"
      steps={steps}
      active={active}
    />
  )
}

function Conversation({
  projectId,
  session,
  onUpdate,
}: {
  projectId: string
  session: DefenseSession
  onUpdate: (session: DefenseSession) => void
}) {
  const reduce = useReducedMotion()
  const [answer, setAnswer] = useState('')
  const [sending, setSending] = useState<'answer' | 'giveUp' | 'finish' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const current = session.turns.find((t) => t.answer === null) ?? null
  const answeredCount = session.turns.filter((t) => t.answer !== null).length
  const total = Math.max(session.plannedTurns, session.turns.length)
  const finished = session.status === 'finished'

  // 新的一问出现时，滚到它那里
  const currentRef = useRef<HTMLDivElement>(null)
  const summaryRef = useRef<HTMLElement>(null)
  const seen = useRef<string | null>(null)
  useEffect(() => {
    const key = finished ? 'finished' : (current?.id ?? null)
    if (seen.current !== null && seen.current !== key) {
      // 先让上一问的点评留在视野里：滚到点评的位置（它就在新问题的上方）
      const target = finished ? summaryRef.current : document.getElementById(`turn-${answeredCount - 1}-feedback`)
      target?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    }
    seen.current = key
  }, [current?.id, finished, answeredCount, reduce])

  async function send(giveUp: boolean) {
    if (sending) return
    const text = answer.trim()
    if (!giveUp && text === '') {
      setError('先写下你的回答；实在答不上来可以点“我答不上来”。')
      return
    }
    setSending(giveUp ? 'giveUp' : 'answer')
    setError(null)
    try {
      const result = await answerDefense(projectId, session.id, giveUp ? '' : text, giveUp)
      setAnswer('')
      onUpdate(result.session)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '没能提交，请检查网络后重试')
    } finally {
      setSending(null)
    }
  }

  async function finishEarly() {
    if (sending) return
    setSending('finish')
    setError(null)
    try {
      onUpdate((await finishDefense(projectId, session.id)).session)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '没能结束，请检查网络后重试')
    } finally {
      setSending(null)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(false)
  }

  const max = session.limits.answerMax
  return (
    <>
      {/* 进度：第几问 / 共几问 */}
      <div className="mt-6 flex items-center gap-4" aria-label="答辩进度">
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => {
            const turn = session.turns[i]
            const color = turn?.verdict
              ? { good: 'bg-pop-green', partial: 'bg-pop-yellow', wrong: 'bg-pop-coral', skipped: 'bg-line-strong' }[turn.verdict]
              : turn
                ? 'bg-ink'
                : 'bg-surface-strong'
            return <span key={i} className={`h-2.5 flex-1 rounded-full ${color}`} />
          })}
        </div>
        <p className="shrink-0 font-display text-sm font-bold text-ink">
          {finished ? `共 ${answeredCount} 问` : `第 ${Math.min(answeredCount + 1, total)} 问 / 约 ${total} 问`}
        </p>
      </div>

      <ol className="mt-8 space-y-8">
        {session.turns.map((turn) => (
          <li key={turn.id}>
            <TurnView projectId={projectId} turn={turn} currentRef={turn.id === current?.id ? currentRef : undefined} />
          </li>
        ))}
      </ol>

      {current && !finished && (
        <form onSubmit={submit} className="mt-5 ml-0 rounded-card border-2 border-ink bg-paper p-5 sm:ml-14 sm:p-6">
          <label htmlFor="defense-answer" className="block font-display text-base font-bold text-ink">
            你的回答
          </label>
          <textarea
            id="defense-answer"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            maxLength={max}
            rows={5}
            disabled={sending !== null}
            placeholder="像在答辩现场那样，用自己的话讲。不用很长，讲清楚关键的几点就行。"
            className="mt-2 w-full resize-y rounded-field border border-line-strong bg-paper px-4 py-3 text-ink placeholder:text-muted disabled:opacity-60"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" disabled={sending !== null}>
              {sending === 'answer' ? '老师在听…' : '提交回答'}
            </PrimaryButton>
            <motion.button
              type="button"
              onClick={() => void send(true)}
              disabled={sending !== null}
              whileHover={reduce || sending ? undefined : { scale: 1.04 }}
              whileTap={reduce || sending ? undefined : { scale: 0.95 }}
              transition={bouncy}
              className="rounded-full bg-surface px-5 py-3 font-semibold text-ink hover:bg-surface-strong disabled:opacity-60"
            >
              我答不上来
            </motion.button>
            <span className="ml-auto text-sm text-muted">
              {answer.length} / {max}
            </span>
          </div>
          {sending && sending !== 'finish' && (
            <div className="mt-4">
              <ThinkingDots text={sending === 'giveUp' ? '老师正在给你讲这一问…' : '老师正在看你的回答，大约十秒…'} />
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <p className="mt-4 text-xs text-muted">
            不想答完？
            <button type="button" onClick={finishEarly} disabled={sending !== null} className="link-underline ml-1 disabled:opacity-60">
              {sending === 'finish' ? '正在结束…' : '提前结束这一场'}
            </button>
            ，已经答过的问题会保留。
          </p>
        </form>
      )}

      {finished && <Summary projectId={projectId} session={session} summaryRef={summaryRef} />}
    </>
  )
}

function TurnView({
  projectId,
  turn,
  currentRef,
}: {
  projectId: string
  turn: DefenseTurn
  currentRef?: React.RefObject<HTMLDivElement | null>
}) {
  const reduce = useReducedMotion()
  const verdict = turn.verdict ? VERDICTS[turn.verdict] : null
  const needsReview = turn.verdict !== null && turn.verdict !== 'good'
  return (
    <div ref={currentRef} className="scroll-mt-6">
      {/* 老师的问题 */}
      <motion.div
        className="flex items-start gap-3"
        initial={reduce ? false : { opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={spring}
      >
        <span aria-hidden="true" className="mt-1 block size-11 shrink-0 [&>svg]:size-full">
          {ICONS.question}
        </span>
        <div className="min-w-0 flex-1 rounded-card rounded-tl-md bg-pop-pink/16 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">
            <span className="rounded-full bg-ink px-2.5 py-0.5 text-paper">第 {turn.index + 1} 问</span>
            <span className="rounded-full bg-paper px-2.5 py-0.5">{turn.topic}</span>
            {turn.followUp && <span className="rounded-full bg-pop-pink px-2.5 py-0.5">追问</span>}
          </div>
          <p className="mt-3 font-display text-xl leading-snug font-bold text-ink sm:text-2xl">
            <span className="sr-only">老师问：</span>
            <RichText text={turn.question} />
          </p>
          {turn.ref && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs font-bold text-ink/70">这一问说的是这段代码（点开会在新标签页显示讲解）</p>
              <RefLink projectId={projectId} target={turn.ref} newTab />
            </div>
          )}
        </div>
      </motion.div>

      {/* 学生的回答 */}
      {turn.answer !== null && (
        <div className="mt-4 flex justify-end pl-14">
          <div className="max-w-[92%] rounded-card rounded-tr-md bg-ink px-5 py-4 text-paper">
            <p className="sr-only">你的回答：</p>
            {turn.verdict === 'skipped' ? <p className="font-semibold">（我答不上来）</p> : <p className="break-words whitespace-pre-wrap">{turn.answer}</p>}
          </div>
        </div>
      )}

      {/* 老师的点评 */}
      {verdict && (
        <motion.div
          id={`turn-${turn.index}-feedback`}
          className="mt-4 scroll-mt-6 sm:ml-14"
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
        >
          <div className={`overflow-hidden rounded-card border-2 border-ink ${verdict.tint}`}>
            <div className="p-5 sm:p-6">
              <motion.span
                className={`inline-block rounded-full px-3 py-1 font-display text-sm font-bold ${verdict.badge}`}
                initial={reduce ? false : { scale: 0, rotate: -12 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={bouncy}
              >
                {verdict.label}
              </motion.span>
              <p className="mt-3 text-ink">
                <RichText text={turn.feedback} />
              </p>

              {turn.keyPoints.length > 0 && (
                <div className="mt-5 rounded-field bg-paper p-4">
                  <p className="font-display text-base font-bold text-ink">这一问的要点</p>
                  <ul className="mt-2 space-y-1.5">
                    {turn.keyPoints.map((point, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-ink">
                        <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-ink" />
                        <span className="min-w-0">
                          <RichText text={point} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* 没答好：带学生回到对应的讲解 */}
            {needsReview && turn.ref?.fileId && (
              <Link
                to={fileLink(projectId, turn.ref.fileId, turn.ref.startLine, turn.ref.endLine)}
                target="_blank"
                rel="noreferrer"
                className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink bg-pop-yellow px-5 py-3.5 font-display font-bold text-ink hover:bg-pop-yellow/80 sm:px-6"
              >
                <span>这一问没答好，回去看这段代码的讲解</span>
                <span className="font-mono text-xs break-all">
                  {turn.ref.path} · 第 {turn.ref.startLine}–{turn.ref.endLine} 行 →
                </span>
              </Link>
            )}
          </div>
        </motion.div>
      )}
    </div>
  )
}

function Summary({
  projectId,
  session,
  summaryRef,
}: {
  projectId: string
  session: DefenseSession
  summaryRef: React.RefObject<HTMLElement | null>
}) {
  const reduce = useReducedMotion()
  const weak = session.turns.filter((t) => t.verdict !== null && t.verdict !== 'good')
  const answered = session.turns.filter((t) => t.verdict !== null).length
  return (
    <motion.section
      ref={summaryRef}
      aria-label="答辩小结"
      className="mt-12 scroll-mt-6 overflow-hidden rounded-card border-2 border-ink bg-paper"
      initial={reduce ? false : { opacity: 0, y: 28, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={bouncy}
    >
      <header className="bg-pop-pink/20 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="block size-10 shrink-0 [&>svg]:size-full">
            {ICONS.sparkle}
          </span>
          <h2 className="text-3xl text-ink">这一场答完了</h2>
        </div>
        <div className="mt-5">
          <VerdictPills counts={session.verdicts} large />
        </div>
        {session.closing ? (
          <p className="mt-5 font-display text-lg leading-relaxed font-bold text-ink">{session.closing}</p>
        ) : (
          <p className="mt-5 text-ink">
            {answered === 0 ? '这一场提前结束了，还没有回答任何问题。' : '这一场提前结束了，所以没有老师的总评。上面每一问的点评和要点都还在。'}
          </p>
        )}
      </header>

      <div className="p-6 sm:p-8">
        {weak.length > 0 ? (
          <>
            <SectionHeading icon="magnifier" title="先补这几块" hint="这几问没答好。点一下回到对应代码的讲解，看完可以再来一场。" />
            <ul className="mt-4 space-y-3">
              {weak.map((t) => (
                <li key={t.id} className="rounded-field bg-surface p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${VERDICTS[t.verdict!].badge}`}>{VERDICTS[t.verdict!].label}</span>
                    <span className="font-display text-base font-bold text-ink">{t.topic}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-ink">{t.question}</p>
                  {t.ref && (
                    <div className="mt-2.5">
                      <RefLink projectId={projectId} target={t.ref} tone="bg-pop-yellow/40" />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          answered > 0 && <p className="font-display text-xl font-bold text-ink">每一问都答对了，没有需要补的地方。</p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <Link to={`/projects/${projectId}/defense`} className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">
            再来一场
          </Link>
          <Link to={`/projects/${projectId}/quiz`} className="rounded-full bg-surface px-6 py-3 font-semibold text-ink hover:bg-surface-strong">
            去做几道题
          </Link>
          <Link to={`/projects/${projectId}`} className="rounded-full bg-surface px-6 py-3 font-semibold text-ink hover:bg-surface-strong">
            返回项目
          </Link>
        </div>
        <p className="mt-5 text-xs text-muted">点评由 AI 给出，也可能有不准确的地方，拿不准时以代码为准。</p>
      </div>
    </motion.section>
  )
}
