import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import {
  ApiError,
  getConcepts,
  getProject,
  startConcepts,
  type Concept,
  type ConceptCategory,
  type ConceptList,
} from '../api'
import { CostConfirmDialog, CostLine } from '../components/CostEstimate'
import { useCostGate, type CostGate } from '../costGate'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { FeatureFrame } from '../components/FeatureFrame'
import { FloatingShapes, type ShapeSpec } from '../components/FloatingShapes'
import { FailedCard, ProgressSteps, type ProgressStep } from '../components/GenerationCards'
import { RichText } from '../components/RichText'
import { SHAPES as ICONS } from '../components/Shapes'
import { IntroCard, RefLink, StatPills, type IntroPoint } from '../components/VerifyBits'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const
const POLL_MS = 2000

const HERO_SHAPES: ShapeSpec[] = [
  { kind: 'sparkle', top: '6%', left: '64%', size: 44, depth: 0.8, rotate: -8, show: 'hidden md:block' },
  { kind: 'braces', top: '38%', left: '75%', size: 58, depth: 0.6, rotate: 8, show: 'hidden md:block' },
  { kind: 'question', top: '4%', left: '86%', size: 56, depth: 0.9, rotate: 6, show: 'hidden md:block' },
  { kind: 'dot', top: '62%', left: '90%', size: 14, depth: 1.3, show: 'hidden md:block' },
]

// 每个类别的中文名和颜色
const CATEGORIES: Record<ConceptCategory, { label: string; badge: string; tint: string }> = {
  frontend: { label: '前端界面', badge: 'bg-pop-pink', tint: 'bg-pop-pink/14' },
  backend: { label: '后端服务', badge: 'bg-pop-blue', tint: 'bg-pop-blue/12' },
  database: { label: '数据库', badge: 'bg-pop-green', tint: 'bg-pop-green/14' },
  network: { label: '网络与接口', badge: 'bg-pop-purple', tint: 'bg-pop-purple/14' },
  security: { label: '安全', badge: 'bg-pop-coral', tint: 'bg-pop-coral/12' },
  language: { label: '语言基础', badge: 'bg-pop-yellow', tint: 'bg-pop-yellow/20' },
  tooling: { label: '工程化', badge: 'bg-surface-strong', tint: 'bg-surface' },
  other: { label: '其他', badge: 'bg-surface-strong', tint: 'bg-surface' },
}
const CATEGORY_ORDER: ConceptCategory[] = ['frontend', 'backend', 'database', 'network', 'security', 'language', 'tooling', 'other']

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; list: ConceptList | null }

// 概念清单页面：这个项目涉及哪些知识点，每个知识点是什么、在项目里怎么用、出现在代码的哪里。
export function ConceptsPage() {
  const { id = '' } = useParams()
  const cost = useCostGate(id, 'concepts')
  const location = useLocation()
  // 从项目详情页点"生成概念清单"进来时，自动开始
  const autoStart = (location.state as { autoStart?: boolean } | null)?.autoStart === true
  const [state, setState] = useState<State>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const { concepts } = await startConcepts(id)
      setState((s) => (s.status === 'ready' ? { ...s, list: concepts } : s))
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始生成，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id])

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getConcepts(id)])
      .then(([project, result]) => {
        if (cancelled) return
        setState({ status: 'ready', projectName: project.project.name, list: result.concepts })
        if (autoStart && result.concepts === null) void start()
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

  const running = state.status === 'ready' && state.list?.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      getConcepts(id)
        .then(({ concepts }) => setState((s) => (s.status === 'ready' ? { ...s, list: concepts } : s)))
        .catch(() => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [running, id])

  const list = state.status === 'ready' ? state.list : null
  return (
    <FeatureFrame guide="concepts">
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
          <p className="mt-3 text-muted">它可能已经被删除了。可以回到首页，看看现在有哪些项目。</p>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          <header className="relative mt-6 pb-2">
            <FloatingShapes shapes={HERO_SHAPES} baseDelay={0.2} />
            <div className="relative">
              <span className="inline-flex items-center gap-2 rounded-full bg-pop-purple/25 px-3 py-1 text-xs font-bold text-ink">
                <span className="size-2 rounded-full bg-pop-purple" />
                概念清单
              </span>
              <AnimatedTitle
                segments={[state.projectName]}
                className="mt-4 max-w-3xl text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
              />
              {list?.status === 'done' ? (
                <StatPills
                  stats={[
                    { value: list.concepts.length, label: '个知识点', tint: 'bg-pop-purple/22' },
                    { value: list.concepts.filter((c) => c.level === 'must').length, label: '个答辩常问', tint: 'bg-pop-yellow/30' },
                    { value: list.concepts.reduce((n, c) => n + c.refs.length, 0), label: '处代码位置', tint: 'bg-pop-green/22' },
                  ]}
                />
              ) : (
                <p className="mt-4 max-w-2xl text-muted">要讲清楚这个项目，你需要懂哪些概念？每个概念都带你找到它在代码里的位置。</p>
              )}
            </div>
          </header>

          {list === null && (
            <>
              <StartCard onStart={() => void cost.request(start)} starting={starting} error={startError} estimate={cost.estimate} />
              <CostConfirmDialog gate={cost} what="概念清单" />
            </>
          )}
          {list?.status === 'running' && <Generating stage={list.stage} />}
          {list?.status === 'failed' && (
            <div className="max-w-3xl">
              <FailedCard message={list.error} onRetry={start} starting={starting} error={startError} />
            </div>
          )}
          {list?.status === 'done' && <ConceptBoard projectId={id} list={list} />}
        </>
      )}
    </FeatureFrame>
  )
}

const INTRO: IntroPoint[] = [
  { icon: 'sparkle', title: '它是什么', text: '用大白话讲清楚每个概念，零基础也能看懂。' },
  { icon: 'braces', title: '在你的项目里', text: '它在你的代码里具体用来做什么。' },
  { icon: 'magnifier', title: '在代码的哪里', text: '点一下就跳到对应的那几行。' },
]

function StartCard({
  onStart,
  starting,
  error,
  estimate,
}: {
  onStart: () => void
  starting: boolean
  error: string | null
  estimate: CostGate['estimate']
}) {
  return (
    <IntroCard
      tint="bg-pop-purple/14"
      title="让 AI 列出这个项目的知识点"
      text="比如 JWT、ORM、状态管理。大约需要半分钟到一分钟，每个项目只生成一次。"
      points={INTRO}
      button="生成概念清单"
      onStart={onStart}
      starting={starting}
      error={error}
    >
      <CostLine estimate={estimate} />
    </IntroCard>
  )
}

const STEPS = [
  { key: 'reading', title: '读代码', text: '数一数代码量，决定怎么读', color: 'bg-pop-blue' },
  { key: 'summarizing', title: '写文件摘要', text: '项目较大时，先给每个文件写摘要', color: 'bg-pop-coral' },
  { key: 'listing', title: '列出知识点', text: '找出项目用到的概念和技术', color: 'bg-pop-purple' },
  { key: 'checking', title: '核对代码位置', text: '对不上的位置会被丢掉', color: 'bg-pop-green' },
] as const

function Generating({ stage }: { stage: string }) {
  // stage 形如 reading、summarizing:1/2、listing:full、checking:summary
  const [name, extra] = stage.split(':')
  const active = Math.max(0, STEPS.findIndex((s) => s.key === name))
  const steps: ProgressStep[] = STEPS.map((s) => {
    if (s.key !== 'summarizing') return s
    if (extra === 'full') return { ...s, skipped: true, text: '代码不多，可以一次读完，跳过这一步' }
    return { ...s, extra: name === 'summarizing' ? extra : undefined }
  })
  return (
    <ProgressSteps
      heading="AI 正在找这个项目的知识点…"
      hint="大约需要半分钟到一分钟，项目较大时会久一些。可以先离开这个页面，回来时进度还在。"
      steps={steps}
      active={active}
    />
  )
}

type Filter = 'all' | 'must' | ConceptCategory

function ConceptBoard({ projectId, list }: { projectId: string; list: ConceptList }) {
  const reduce = useReducedMotion()
  const [filter, setFilter] = useState<Filter>('all')
  const categories = useMemo(
    () => CATEGORY_ORDER.filter((c) => list.concepts.some((x) => x.category === c)),
    [list.concepts],
  )
  const shown = list.concepts.filter((c) => filter === 'all' || (filter === 'must' ? c.level === 'must' : c.category === filter))
  const mustCount = list.concepts.filter((c) => c.level === 'must').length

  const chips: { key: Filter; label: string; count: number; color: string }[] = [
    { key: 'all', label: '全部', count: list.concepts.length, color: 'bg-ink text-paper' },
    { key: 'must', label: '答辩常问', count: mustCount, color: 'bg-pop-yellow text-ink' },
    ...categories.map((c) => ({
      key: c as Filter,
      label: CATEGORIES[c].label,
      count: list.concepts.filter((x) => x.category === c).length,
      color: `${CATEGORIES[c].badge} text-ink`,
    })),
  ]

  return (
    <>
      <div role="group" aria-label="筛选知识点" className="mt-8 flex flex-wrap gap-2">
        {chips.map((chip) => {
          const active = filter === chip.key
          return (
            <motion.button
              key={chip.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(chip.key)}
              whileHover={reduce ? undefined : { y: -2 }}
              whileTap={reduce ? undefined : { scale: 0.94 }}
              transition={bouncy}
              className={`rounded-full border-2 px-4 py-1.5 text-sm font-bold ${
                active ? `border-ink ${chip.color}` : 'border-line bg-paper text-ink hover:border-ink'
              }`}
            >
              {chip.label}
              <span className={`ml-1.5 ${active ? '' : 'text-muted'}`}>{chip.count}</span>
            </motion.button>
          )
        })}
      </div>

      {/* 换筛选条件时整组卡片重新弹入 */}
      <ul key={filter} className="mt-6 grid gap-5 md:grid-cols-2">
        {shown.map((concept, i) => (
          <ConceptCard key={concept.name} projectId={projectId} concept={concept} index={i} />
        ))}
      </ul>

      {list.coverage && (
        <p className="mt-8 max-w-3xl text-xs text-muted">
          {list.coverage.mode === 'full'
            ? `AI 读了这个项目的全部 ${list.coverage.filesTotal} 个文件。`
            : `这个项目比较大，AI 读的是 ${list.coverage.filesTotal} 个文件的摘要，所以代码位置指向的是摘要里记下的关键部分。`}
          {list.coverage.droppedRefs + list.coverage.droppedConcepts > 0 &&
            `有 ${list.coverage.droppedRefs} 处代码位置核对不上，已经去掉${
              list.coverage.droppedConcepts > 0 ? `，其中 ${list.coverage.droppedConcepts} 个知识点因此没有展示` : ''
            }。`}
          AI 也可能讲错，可以点代码位置对照核对。
        </p>
      )}
    </>
  )
}

function ConceptCard({ projectId, concept, index }: { projectId: string; concept: Concept; index: number }) {
  const reduce = useReducedMotion()
  const category = CATEGORIES[concept.category]
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 24, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...spring, delay: reduce ? 0 : Math.min(index, 8) * 0.04 }}
      whileHover={reduce ? undefined : { y: -4 }}
      className="flex flex-col overflow-hidden rounded-card border-2 border-ink bg-paper"
    >
      <header className={`px-5 pt-5 pb-4 sm:px-6 ${category.tint}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${category.badge}`}>{category.label}</span>
          {concept.level === 'must' && (
            <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-paper">答辩常问</span>
          )}
        </div>
        <h3 className="mt-3 text-[1.75rem] leading-tight break-words text-ink">{concept.name}</h3>
        {/* 它是什么：这张卡片最重要的一句话 */}
        <p className="mt-2 font-display text-lg leading-snug font-bold text-ink">
          <RichText text={concept.what} />
        </p>
      </header>

      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        <div>
          <p className="text-xs font-bold tracking-wide text-muted">在你的项目里</p>
          <p className="mt-1 text-ink">
            <RichText text={concept.inProject} />
          </p>
        </div>

        <div className="flex items-start gap-3 rounded-field bg-pop-yellow/22 p-3.5">
          <span aria-hidden="true" className="mt-0.5 block size-7 shrink-0 [&>svg]:size-full">
            {ICONS.question}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-ink">老师可能会问</p>
            <p className="mt-0.5 font-semibold text-ink">{concept.askedLike}</p>
          </div>
        </div>

        <div className="mt-auto">
          <p className="text-xs font-bold tracking-wide text-muted">在代码的哪里</p>
          <ul className="mt-2 space-y-2">
            {concept.refs.map((r) => (
              <li key={`${r.path}:${r.startLine}`}>
                <RefLink projectId={projectId} target={r} tone={category.tint} />
                {r.note && <p className="mt-1 ml-1 text-sm text-muted">{r.note}</p>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </motion.li>
  )
}
