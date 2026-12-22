import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ApiError,
  getOverview,
  getProject,
  startOverview,
  type CodeRef,
  type Overview,
  type OverviewContent,
  type OverviewFlow,
  type OverviewModule,
} from '../api'
import { CostConfirmDialog, CostLine } from '../components/CostEstimate'
import { useCostGate, type CostGate } from '../costGate'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { FeatureFrame } from '../components/FeatureFrame'
import { FailedCard, PrimaryButton, ProgressSteps, type ProgressStep } from '../components/GenerationCards'
import { MermaidDiagram } from '../components/MermaidDiagram'
import { formatNumber } from '../format'
import { architectureDiagram, flowDiagram, LAYER_ORDER, LAYERS, USER_ID } from '../overviewDiagrams'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const POLL_MS = 2000

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; overview: Overview | null }

// 项目全景图页面：AI 生成的"项目是做什么的 + 架构图 + 数据流 + 技术选型"。
// 生成需要一两分钟，所以页面每 2 秒问一次后端"好了没有"；结果存在数据库里，下次打开直接显示。
export function OverviewPage() {
  const { id = '' } = useParams()
  const cost = useCostGate(id, 'overview')
  const location = useLocation()
  // 从项目详情页点"生成全景图"进来时，自动开始生成
  const autoStart = (location.state as { autoStart?: boolean } | null)?.autoStart === true
  const [state, setState] = useState<State>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const { overview } = await startOverview(id)
      setState((s) => (s.status === 'ready' ? { ...s, overview } : s))
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始生成，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id])

  // 进入页面：读取项目名和已有的全景图
  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getOverview(id)])
      .then(([project, result]) => {
        if (cancelled) return
        setState({ status: 'ready', projectName: project.project.name, overview: result.overview })
        if (autoStart && result.overview === null) void start()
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

  // 生成中：每 2 秒查一次状态，直到完成或失败
  const running = state.status === 'ready' && state.overview?.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      getOverview(id)
        .then(({ overview }) => setState((s) => (s.status === 'ready' ? { ...s, overview } : s)))
        .catch(() => undefined) // 偶尔一次查询失败没关系，下一次再查
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [running, id])

  return (
    <FeatureFrame guide="overview">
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
          <header className="mt-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
              <span className="size-2 rounded-full bg-pop-blue" />
              项目全景图
            </span>
            <AnimatedTitle
              segments={[state.projectName]}
              className="mt-4 text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
            />
          </header>

          {state.overview === null && (
            <>
              <StartCard onStart={() => void cost.request(start)} starting={starting} error={startError} estimate={cost.estimate} />
              <CostConfirmDialog gate={cost} what="全景图" />
            </>
          )}
          {state.overview?.status === 'running' && <Generating stage={state.overview.stage} />}
          {state.overview?.status === 'failed' && (
            <FailedCard message={state.overview.error} onRetry={start} starting={starting} error={startError} />
          )}
          {state.overview?.status === 'done' && state.overview.content && (
            <OverviewView overview={state.overview} content={state.overview.content} />
          )}
        </>
      )}
    </FeatureFrame>
  )
}

// ---------- 通用小组件 ----------

function Section({ title, hint, delay, children }: { title: string; hint?: string; delay: number; children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      className="mt-14"
      initial={reduce ? false : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: reduce ? 0 : delay }}
    >
      <h2 className="text-2xl text-ink">{title}</h2>
      {hint && <p className="mt-1.5 max-w-2xl text-sm text-muted">{hint}</p>}
      <div className="mt-5">{children}</div>
    </motion.section>
  )
}

// 代码定位标签：告诉学生这段讲解对应哪个文件的第几行，方便自己去核对
function RefChips({ refs, onSurface = false }: { refs: CodeRef[]; onSurface?: boolean }) {
  if (refs.length === 0) return null
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label="对应的代码位置">
      {refs.map((r) => (
        <li
          key={`${r.path}:${r.startLine}-${r.endLine}`}
          className={`rounded-full px-3 py-1 text-xs break-all text-muted ${onSurface ? 'bg-paper' : 'bg-surface'}`}
        >
          <span className="font-mono font-semibold text-ink">{r.path}</span>{' '}
          {r.startLine === r.endLine ? `第 ${r.startLine} 行` : `第 ${r.startLine}–${r.endLine} 行`}
        </li>
      ))}
    </ul>
  )
}

// ---------- 还没生成 / 生成中 / 失败 ----------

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
    <section className="mt-10 rounded-card bg-surface p-6 sm:p-8">
      <h2 className="text-2xl text-ink">让 AI 画一张全景图</h2>
      <p className="mt-2 max-w-2xl text-muted">
        AI 会读一遍这个项目的代码，告诉你它由哪几块组成、它们怎么配合、数据怎么流动、用了哪些技术以及为什么。大约需要一两分钟，每个项目只生成一次。
      </p>
      <div className="mt-6">
        <PrimaryButton onClick={onStart} disabled={starting}>
          {starting ? '正在开始…' : '生成全景图'}
        </PrimaryButton>
      </div>
      <CostLine estimate={estimate} />
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </section>
  )
}

const STEPS = [
  { key: 'reading', title: '读代码', text: '数一数代码量，决定怎么读', color: 'bg-pop-blue' },
  { key: 'summarizing', title: '写文件摘要', text: '项目较大时，先给每个文件写摘要', color: 'bg-pop-coral' },
  { key: 'drawing', title: '画全景图', text: '梳理模块、关系和数据流', color: 'bg-pop-yellow' },
  { key: 'checking', title: '核对行号', text: '检查每个代码位置是否真实存在', color: 'bg-pop-green' },
] as const

function Generating({ stage }: { stage: string }) {
  // stage 形如 reading、summarizing:3/12、drawing:full、checking:summary
  const [name, extra] = stage.split(':')
  const active = Math.max(0, STEPS.findIndex((s) => s.key === name))
  // 代码不多、能一次读完时，不需要"写文件摘要"这一步
  const skipSummary = extra === 'full'
  const steps: ProgressStep[] = STEPS.map((s) => {
    if (s.key !== 'summarizing') return s
    if (skipSummary) return { ...s, skipped: true, text: '代码不多，可以一次读完，跳过这一步' }
    return { ...s, extra }
  })
  return (
    <ProgressSteps
      heading="AI 正在读你的项目…"
      hint="大约需要一两分钟。可以先离开这个页面，回来时进度还在。"
      steps={steps}
      active={active}
    />
  )
}

// ---------- 生成好的全景图 ----------

function OverviewView({ overview, content }: { overview: Overview; content: OverviewContent }) {
  const reduce = useReducedMotion()
  const architecture = useMemo(() => architectureDiagram(content), [content])
  const usedLayers = LAYER_ORDER.filter((layer) => content.modules.some((m) => m.layer === layer))
  const coverage = overview.coverage

  return (
    <>
      <motion.section
        aria-label="项目简介"
        className="mt-8 rounded-card bg-surface p-6 sm:p-8"
        initial={reduce ? false : { opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={spring}
      >
        <p className="text-lg text-ink sm:text-xl sm:leading-relaxed">{content.summary}</p>
        {coverage && (
          <p className="mt-5 border-t border-ink/10 pt-4 text-sm text-muted">
            {coverage.mode === 'full'
              ? `AI 直接读了全部 ${formatNumber(coverage.filesRead)} 个文件的代码。`
              : `项目比较大，AI 先给 ${formatNumber(coverage.filesRead)} 个文件各写了一份摘要，再汇总成这张全景图。`}
            {coverage.filesListedOnly > 0 &&
              `另有 ${formatNumber(coverage.filesListedOnly)} 个文件（很大的数据文件等）只看了文件名。`}
            {coverage.droppedRefs > 0 && `有 ${formatNumber(coverage.droppedRefs)} 处代码位置核对不上，已经去掉。`}
            AI 也可能讲错，每段讲解下面都标了对应的文件和行号，可以自己去核对。
          </p>
        )}
      </motion.section>

      <Section title="架构图" hint="每个方块是一个模块，箭头表示谁调用谁。颜色代表它属于哪一层。" delay={0.1}>
        <MermaidDiagram code={architecture} label="项目架构图，内容与下方的模块列表一致" />
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
          {usedLayers.map((layer) => (
            <li key={layer} className="flex items-center gap-2">
              <span className={`size-3 rounded-full ${LAYERS[layer].dot}`} />
              {LAYERS[layer].label}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="每个模块管什么" delay={0.15}>
        <ul className="grid gap-4 sm:grid-cols-2">
          {content.modules.map((m, i) => (
            <ModuleCard key={m.id} module={m} index={i} />
          ))}
        </ul>
      </Section>

      {content.flows.length > 0 && (
        <Section
          title="数据是怎么流动的"
          hint="选一个操作，看它从你点下去开始，一步一步经过了哪些模块。图上的编号和下面的步骤一一对应。"
          delay={0.2}
        >
          <Flows flows={content.flows} modules={content.modules} />
        </Section>
      )}

      {content.technologies.length > 0 && (
        <Section title="用了什么技术，为什么" delay={0.25}>
          <ul className="grid gap-4 sm:grid-cols-2">
            {content.technologies.map((t) => (
              <li key={t.name} className="rounded-card border border-line bg-paper p-6">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-xl text-ink">{t.name}</h3>
                  <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">{t.category}</span>
                </div>
                <dl className="mt-4 space-y-3 text-sm">
                  <div>
                    <dt className="font-semibold text-muted">这是什么</dt>
                    <dd className="mt-0.5 text-ink">{t.what}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-muted">在这个项目里为什么用它</dt>
                    <dd className="mt-0.5 text-ink">{t.why}</dd>
                  </div>
                </dl>
                <RefChips refs={t.refs} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="mt-14 text-xs text-muted">
        由 {overview.model} 生成 · 共使用 {formatNumber(overview.inputTokens)} 输入 token、
        {formatNumber(overview.outputTokens)} 输出 token
      </p>
    </>
  )
}

function ModuleCard({ module, index }: { module: OverviewModule; index: number }) {
  const reduce = useReducedMotion()
  const layer = LAYERS[module.layer]
  return (
    <motion.li
      className="rounded-card border border-line bg-paper p-6"
      initial={reduce ? false : { opacity: 0, y: 20, scale: 0.97 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ ...spring, delay: reduce ? 0 : (index % 2) * 0.06 }}
    >
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${layer.dot}`} />
        <h3 className="text-xl text-ink">{module.name}</h3>
      </div>
      <p className="mt-1 text-xs font-semibold text-muted">{layer.label}</p>
      <p className="mt-3 text-sm text-ink">{module.responsibility}</p>
      <RefChips refs={module.refs} />
    </motion.li>
  )
}

function Flows({ flows, modules }: { flows: OverviewFlow[]; modules: OverviewModule[] }) {
  const reduce = useReducedMotion()
  const [selected, setSelected] = useState(0)
  const flow = flows[Math.min(selected, flows.length - 1)]!
  const diagram = useMemo(() => flowDiagram(flow, modules), [flow, modules])
  const names = useMemo(() => new Map(modules.map((m) => [m.id, m.name])), [modules])
  const nameOf = (id: string) => (id === USER_ID ? '你' : (names.get(id) ?? id))

  return (
    <div>
      {flows.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-2">
          {flows.map((f, i) => (
            <motion.button
              key={f.name}
              type="button"
              aria-pressed={i === selected}
              onClick={() => setSelected(i)}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 420, damping: 20 }}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                i === selected ? 'bg-ink text-paper' : 'bg-surface text-ink hover:bg-surface-strong'
              }`}
            >
              {f.name}
            </motion.button>
          ))}
        </div>
      )}

      <p className="mb-4 text-ink">{flow.description}</p>
      <MermaidDiagram code={diagram} label={`${flow.name}的时序图，内容与下方的步骤列表一致`} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.ol
          key={flow.name}
          className="mt-6 space-y-3"
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
        >
          {flow.steps.map((step, i) => (
            <li key={i} className="flex gap-4 rounded-card bg-surface p-5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink font-display text-sm font-bold text-paper">
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted">
                  {nameOf(step.from)} → {nameOf(step.to)}
                </p>
                <h3 className="mt-0.5 text-lg text-ink">{step.action}</h3>
                <p className="mt-1 text-sm text-ink">{step.detail}</p>
                <RefChips refs={step.refs} onSurface />
              </div>
            </li>
          ))}
        </motion.ol>
      </AnimatePresence>
    </div>
  )
}
