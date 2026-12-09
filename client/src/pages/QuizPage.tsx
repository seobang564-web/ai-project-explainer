import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import {
  answerQuizQuestion,
  ApiError,
  fileLink,
  getProject,
  getQuiz,
  startQuizRound,
  type QuizKind,
  type QuizQuestion,
  type QuizResponse,
  type QuizRound,
} from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { AppHeader } from '../components/AppHeader'
import { CodeSnippet } from '../components/CodeSnippet'
import { FloatingShapes, type ShapeSpec } from '../components/FloatingShapes'
import { FailedCard, ProgressSteps } from '../components/GenerationCards'
import { RichText } from '../components/RichText'
import { SHAPES as ICONS } from '../components/Shapes'
import { IntroCard, StatPills, type IntroPoint } from '../components/VerifyBits'
import { POP_CYCLE } from '../fileKinds'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const
const POLL_MS = 2000

const HERO_SHAPES: ShapeSpec[] = [
  { kind: 'check', top: '6%', left: '64%', size: 50, depth: 0.7, rotate: -6, show: 'hidden md:block' },
  { kind: 'brackets', top: '40%', left: '76%', size: 58, depth: 0.9, rotate: 8, show: 'hidden md:block' },
  { kind: 'question', top: '4%', left: '87%', size: 56, depth: 0.6, rotate: 6, show: 'hidden md:block' },
  { kind: 'sparkle', top: '62%', left: '91%', size: 28, depth: 1.2, show: 'hidden md:block' },
]

// 题型的中文名和颜色
const KINDS: Record<QuizKind, { label: string; badge: string }> = {
  remove: { label: '删掉会怎样', badge: 'bg-pop-coral' },
  change: { label: '改掉会怎样', badge: 'bg-pop-purple' },
  purpose: { label: '这段在干嘛', badge: 'bg-pop-blue' },
  flow: { label: '数据怎么走', badge: 'bg-pop-green' },
}
const LETTERS = ['A', 'B', 'C', 'D']

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; data: QuizResponse }

// 针对代码出题：AI 指着你自己的代码出选择题。选完马上知道对错，并能跳回那段代码的讲解。
export function QuizPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  // 从项目详情页点"出第一组题"进来时，自动开始
  const autoStart = (location.state as { autoStart?: boolean } | null)?.autoStart === true
  const [state, setState] = useState<State>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  // 正在看第几组；null 表示跟着最新的一组
  const [picked, setPicked] = useState<number | null>(null)

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const data = await startQuizRound(id)
      setState((s) => (s.status === 'ready' ? { ...s, data } : s))
      setPicked(null)
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始出题，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id])

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getQuiz(id)])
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
      getQuiz(id)
        .then((data) => setState((s) => (s.status === 'ready' ? { ...s, data } : s)))
        .catch(() => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [running, id])

  // 作答之后，把这道题换成带答案的版本，并更新统计
  const onAnswered = useCallback((question: QuizQuestion) => {
    setState((s) => {
      if (s.status !== 'ready') return s
      const rounds = s.data.rounds.map((r) => ({
        ...r,
        questions: r.questions.map((q) => (q.id === question.id ? question : q)),
      }))
      const all = rounds.flatMap((r) => r.questions)
      const answered = all.filter((q) => q.chosenIndex !== null)
      const stats = {
        total: all.length,
        answered: answered.length,
        correct: answered.filter((q) => q.chosenIndex === q.correctIndex).length,
      }
      return { ...s, data: { ...s.data, rounds, stats } }
    })
  }, [])

  const data = state.status === 'ready' ? state.data : null
  const rounds = data?.rounds ?? []
  const current = rounds.find((r) => r.index === picked) ?? rounds[rounds.length - 1] ?? null
  const full = data !== null && data.limit.used >= data.limit.max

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
                <span className="inline-flex items-center gap-2 rounded-full bg-pop-yellow/40 px-3 py-1 text-xs font-bold text-ink">
                  <span className="size-2 rounded-full bg-pop-yellow" />
                  针对代码出题
                </span>
                <AnimatedTitle
                  segments={[state.projectName]}
                  className="mt-4 max-w-3xl text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
                />
                {data.stats.total > 0 ? (
                  <StatPills
                    stats={[
                      { value: `${data.stats.answered} / ${data.stats.total}`, label: '已经答了', tint: 'bg-pop-blue/20' },
                      { value: data.stats.correct, label: '道答对', tint: 'bg-pop-green/25' },
                      {
                        value: data.stats.answered > 0 ? `${Math.round((data.stats.correct / data.stats.answered) * 100)}%` : '—',
                        label: '正确率',
                        tint: 'bg-pop-yellow/30',
                      },
                    ]}
                  />
                ) : (
                  <p className="mt-4 max-w-2xl text-muted">看懂了没有，做几道题就知道。每道题都指着你自己代码里的一小段来问。</p>
                )}
              </div>
            </header>

            {rounds.length === 0 && <StartCard onStart={start} starting={starting} error={startError} />}

            {rounds.length > 0 && current && (
              <>
                <RoundTabs
                  rounds={rounds}
                  current={current}
                  onPick={setPicked}
                  onMore={start}
                  starting={starting}
                  running={running}
                  full={full}
                  limit={data.limit}
                />
                {startError && (
                  <p role="alert" className="mt-3 text-sm font-medium text-danger">
                    {startError}
                  </p>
                )}
                {current.status === 'running' && <Generating stage={current.stage} />}
                {current.status === 'failed' && (
                  <div className="max-w-3xl">
                    <FailedCard title="这一组题没有出成功" message={current.error} onRetry={start} starting={starting} error={null} />
                  </div>
                )}
                {current.status === 'done' && (
                  <RoundView key={current.id} projectId={id} round={current} onAnswered={onAnswered} />
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}

const INTRO: IntroPoint[] = [
  { icon: 'brackets', title: '指着你的代码问', text: '每道题旁边都是你项目里的一小段真实代码。' },
  { icon: 'question', title: '考的是理解', text: '比如“删掉这几行会发生什么”，不考死记硬背。' },
  { icon: 'check', title: '选完马上讲', text: '告诉你为什么，还能跳回那段代码的讲解。' },
]

function StartCard({ onStart, starting, error }: { onStart: () => void; starting: boolean; error: string | null }) {
  return (
    <IntroCard
      tint="bg-pop-yellow/22"
      title="让 AI 根据你的代码出题"
      text="一次出一组 5 道选择题，大约需要半分钟。"
      points={INTRO}
      button="出第一组题"
      onStart={onStart}
      starting={starting}
      error={error}
    />
  )
}

const STEPS = [
  { key: 'reading', title: '读代码', text: '项目较大时，挑一部分文件来出题', color: 'bg-pop-blue' },
  { key: 'writing', title: '出题', text: '针对具体的几行代码出选择题', color: 'bg-pop-yellow' },
  { key: 'checking', title: '核对代码位置', text: '位置对不上的题不要', color: 'bg-pop-green' },
] as const

function Generating({ stage }: { stage: string }) {
  const [name] = stage.split(':')
  const active = Math.max(0, STEPS.findIndex((s) => s.key === name))
  return (
    <ProgressSteps
      heading="AI 正在出题…"
      hint="大约需要半分钟。可以先离开这个页面，回来时进度还在。"
      steps={[...STEPS]}
      active={active}
    />
  )
}

function roundScore(round: QuizRound): { answered: number; correct: number; total: number } {
  const answered = round.questions.filter((q) => q.chosenIndex !== null)
  return {
    total: round.questions.length,
    answered: answered.length,
    correct: answered.filter((q) => q.chosenIndex === q.correctIndex).length,
  }
}

function RoundTabs({
  rounds,
  current,
  onPick,
  onMore,
  starting,
  running,
  full,
  limit,
}: {
  rounds: QuizRound[]
  current: QuizRound
  onPick: (index: number) => void
  onMore: () => void
  starting: boolean
  running: boolean
  full: boolean
  limit: QuizResponse['limit']
}) {
  const reduce = useReducedMotion()
  const hasFailed = rounds.some((r) => r.status === 'failed')
  return (
    <div className="mt-8 flex flex-wrap items-center gap-2">
      <div role="tablist" aria-label="第几组题" className="flex flex-wrap gap-2">
        {rounds.map((r) => {
          const active = r.id === current.id
          const score = roundScore(r)
          const finished = r.status === 'done' && score.answered === score.total
          return (
            <motion.button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onPick(r.index)}
              whileHover={reduce ? undefined : { y: -2 }}
              whileTap={reduce ? undefined : { scale: 0.94 }}
              transition={bouncy}
              className={`rounded-full border-2 px-4 py-1.5 text-sm font-bold ${
                active ? 'border-ink bg-ink text-paper' : 'border-line bg-paper text-ink hover:border-ink'
              }`}
            >
              第 {r.index} 组
              {r.status === 'running' && <span className="ml-1.5 font-semibold">出题中…</span>}
              {r.status === 'failed' && <span className="ml-1.5 font-semibold">没成功</span>}
              {finished && (
                <span className="ml-1.5 font-semibold">
                  {score.correct}/{score.total}
                </span>
              )}
            </motion.button>
          )
        })}
      </div>
      {!running && !hasFailed && (
        <motion.button
          type="button"
          onClick={onMore}
          disabled={starting || full}
          whileHover={reduce || starting || full ? undefined : { y: -2 }}
          whileTap={reduce || starting || full ? undefined : { scale: 0.94 }}
          transition={bouncy}
          className="rounded-full border-2 border-dashed border-ink bg-pop-yellow/30 px-4 py-1.5 text-sm font-bold text-ink disabled:opacity-60"
        >
          {starting ? '正在开始…' : '＋ 再出一组'}
        </motion.button>
      )}
      <span className="ml-auto text-sm text-muted">
        已出 {limit.used} / {limit.max} 组
      </span>
    </div>
  )
}

function RoundView({
  projectId,
  round,
  onAnswered,
}: {
  projectId: string
  round: QuizRound
  onAnswered: (question: QuizQuestion) => void
}) {
  const reduce = useReducedMotion()
  const score = roundScore(round)
  const done = score.answered === score.total
  return (
    <>
      <ol className="mt-6 space-y-6">
        {round.questions.map((q, i) => (
          <QuestionCard key={q.id} projectId={projectId} question={q} number={i + 1} onAnswered={onAnswered} />
        ))}
      </ol>

      {done && (
        <motion.section
          aria-label="这一组的成绩"
          className="mt-8 flex flex-wrap items-center gap-5 rounded-card bg-pop-green/18 p-6 sm:p-8"
          initial={reduce ? false : { opacity: 0, y: 24, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={bouncy}
        >
          <span aria-hidden="true" className="block size-14 shrink-0 [&>svg]:size-full">
            {score.correct === score.total ? ICONS.sparkle : ICONS.check}
          </span>
          <div>
            <p className="font-display text-3xl font-bold text-ink">
              这一组答对 {score.correct} / {score.total}
            </p>
            <p className="mt-1 text-ink">
              {score.correct === score.total
                ? '全对！可以再出一组，或者去答辩模拟里试试用自己的话讲出来。'
                : '答错的题下面都有讲解，点“回去看这段代码”可以对照代码再看一遍。'}
            </p>
          </div>
        </motion.section>
      )}

      {round.coverage && (
        <p className="mt-6 max-w-3xl text-xs text-muted">
          {round.coverage.mode === 'full'
            ? `出这一组题时，AI 读了这个项目的全部 ${round.coverage.filesTotal} 个文件。`
            : `这个项目比较大，出这一组题时 AI 读了其中 ${round.coverage.filesRead} 个文件（共 ${round.coverage.filesTotal} 个），每次会优先挑还没出过题的文件。`}
          {round.coverage.droppedQuestions > 0 && `有 ${round.coverage.droppedQuestions} 道题的代码位置核对不上，没有采用。`}
          题目旁边的代码取自你上传的原文件。AI 出的题也可能有不严谨的地方，拿不准时以代码为准。
        </p>
      )}
    </>
  )
}

function QuestionCard({
  projectId,
  question,
  number,
  onAnswered,
}: {
  projectId: string
  question: QuizQuestion
  number: number
  onAnswered: (question: QuizQuestion) => void
}) {
  const reduce = useReducedMotion()
  const [submitting, setSubmitting] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const kind = KINDS[question.kind] ?? KINDS.purpose
  const answered = question.chosenIndex !== null
  const right = answered && question.chosenIndex === question.correctIndex

  async function choose(choice: number) {
    if (answered || submitting !== null) return
    setSubmitting(choice)
    setError(null)
    try {
      const result = await answerQuizQuestion(projectId, question.id, choice)
      onAnswered(result.question)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '没能提交，请检查网络后重试')
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <motion.li
      className="overflow-hidden rounded-card border-2 border-ink bg-paper"
      initial={reduce ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: reduce ? 0 : Math.min(number - 1, 5) * 0.06 }}
    >
      <header className="flex items-start gap-4 bg-surface px-5 py-5 sm:px-6">
        <span
          aria-hidden="true"
          className={`flex size-11 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-bold text-ink ${POP_CYCLE[(number - 1) % POP_CYCLE.length]}`}
        >
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${kind.badge}`}>{kind.label}</span>
            {answered && (
              <motion.span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${right ? 'bg-pop-green text-ink' : 'bg-danger text-paper'}`}
                initial={reduce ? false : { scale: 0 }}
                animate={{ scale: 1 }}
                transition={bouncy}
              >
                {right ? '答对了' : '答错了'}
              </motion.span>
            )}
          </div>
          <h3 className="mt-2 text-xl leading-snug text-ink sm:text-2xl">
            <span className="sr-only">第 {number} 题：</span>
            <RichText text={question.question} />
          </h3>
        </div>
      </header>

      <div className="p-5 sm:p-6">
        {question.code && <CodeSnippet path={question.ref.path} startLine={question.ref.startLine} lines={question.code.lines} />}

        <ul className="mt-5 grid gap-3">
          {question.options.map((option, i) => {
            const isCorrect = answered && i === question.correctIndex
            const isChosen = question.chosenIndex === i
            const tone = !answered
              ? 'border-line-strong/60 bg-paper enabled:hover:border-ink enabled:hover:bg-pop-yellow/20'
              : isCorrect
                ? 'border-ink bg-pop-green/30'
                : isChosen
                  ? 'border-danger bg-danger/8'
                  : 'border-line bg-paper opacity-70'
            return (
              <li key={i}>
                <motion.button
                  type="button"
                  disabled={answered || submitting !== null}
                  onClick={() => choose(i)}
                  whileHover={reduce || answered ? undefined : { x: 4 }}
                  whileTap={reduce || answered ? undefined : { scale: 0.98 }}
                  transition={bouncy}
                  className={`flex w-full items-start gap-3 rounded-field border-2 p-3.5 text-left ${tone}`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold ${
                      isCorrect ? 'bg-ink text-paper' : 'bg-surface-strong text-ink'
                    }`}
                  >
                    {isCorrect ? '✓' : LETTERS[i]}
                  </span>
                  <span className="min-w-0 flex-1 text-ink">
                    <RichText text={option} />
                    {answered && (isCorrect || isChosen) && (
                      <span className="ml-2 text-xs font-bold whitespace-nowrap text-ink">
                        {isCorrect && isChosen ? '（你选的，正确）' : isCorrect ? '（正确答案）' : '（你选的）'}
                      </span>
                    )}
                    {submitting === i && <span className="ml-2 text-xs font-bold text-muted">提交中…</span>}
                  </span>
                </motion.button>
              </li>
            )
          })}
        </ul>
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-danger">
            {error}
          </p>
        )}

        {answered && question.explanation && (
          <motion.div
            className={`mt-5 rounded-field p-4 sm:p-5 ${right ? 'bg-pop-green/16' : 'bg-pop-yellow/25'}`}
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring}
          >
            <p className="font-display text-base font-bold text-ink">为什么</p>
            <p className="mt-1.5 text-ink">
              <RichText text={question.explanation} />
            </p>
            {question.ref.fileId && (
              <Link
                to={fileLink(projectId, question.ref.fileId, question.ref.startLine, question.ref.endLine)}
                className="mt-3 inline-block rounded-full border-2 border-ink bg-paper px-4 py-1.5 text-sm font-bold text-ink hover:bg-pop-yellow/40"
              >
                回去看这段代码的讲解 →
              </Link>
            )}
          </motion.div>
        )}
      </div>
    </motion.li>
  )
}
