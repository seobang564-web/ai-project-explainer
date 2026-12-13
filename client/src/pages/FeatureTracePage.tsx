import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ApiError,
  getFeature,
  startFeatureTrace,
  type FeatureDetail,
  type TraceContent,
  type TraceStep,
} from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { CostConfirmDialog, CostLine } from '../components/CostEstimate'
import { useCostGate } from '../costGate'
import { FeatureFrame } from '../components/FeatureFrame'
import { CodeSnippet } from '../components/CodeSnippet'
import { FailedCard, PrimaryButton, ProgressSteps, type ProgressStep } from '../components/GenerationCards'
import { FEATURE_LAYER_ORDER, FEATURE_LAYERS } from '../featureLayers'
import { formatNumber } from '../format'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const POLL_MS = 2000

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; feature: FeatureDetail }

// 一个功能的完整链路：从界面操作到接口、数据库再返回，每一步配讲解和对应的代码。
// 追踪需要半分钟到一两分钟，页面每 2 秒问一次后端；结果存在数据库里，下次打开直接显示。
export function FeatureTracePage() {
  const { id = '', featureId = '' } = useParams()
  const location = useLocation()
  // 从功能列表点一个还没追踪过的功能进来时，自动开始
  const autoStart = (location.state as { autoStart?: boolean } | null)?.autoStart === true
  const cost = useCostGate(id, 'trace')
  // 自动开始时也要先看花费（特别大的项目会先弹窗确认）；用 ref 免得估算回来后重新加载一遍
  const requestRef = useRef(cost.request)
  useEffect(() => {
    requestRef.current = cost.request
  })
  const [state, setState] = useState<State>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const { feature } = await startFeatureTrace(id, featureId)
      setState({ status: 'ready', feature })
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始追踪，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id, featureId])

  useEffect(() => {
    let cancelled = false
    getFeature(id, featureId)
      .then(({ feature }) => {
        if (cancelled) return
        setState({ status: 'ready', feature })
        if (autoStart && feature.status === 'idle') void requestRef.current(start)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这个功能' : '加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id, featureId, autoStart, start])

  const running = state.status === 'ready' && state.feature.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      getFeature(id, featureId)
        .then(({ feature }) => setState({ status: 'ready', feature }))
        .catch(() => undefined) // 偶尔一次查询失败没关系，下一次再查
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [running, id, featureId])

  const feature = state.status === 'ready' ? state.feature : null

  return (
    <FeatureFrame guide="trace">
      <Link to={`/projects/${id}/features`} className="link-underline mt-8 inline-block text-sm">
        ← 返回功能列表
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
      {feature && (
        <>
          <header className="mt-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
              <span className="size-2 rounded-full bg-pop-coral" />
              功能链路
            </span>
            <AnimatedTitle
              segments={[feature.name]}
              className="mt-4 text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
            />
            {feature.description && <p className="mt-3 max-w-2xl text-muted">{feature.description}</p>}
          </header>

          {feature.status === 'idle' && (
            <section className="mt-10 rounded-card bg-surface p-6 sm:p-8">
              <h2 className="text-2xl text-ink">追踪这个功能</h2>
              <p className="mt-2 max-w-2xl text-muted">
                AI 会在代码里把这个功能从头走到尾，告诉你每一步在哪个文件的第几行、做了什么。大约需要半分钟到一两分钟，每个功能只追踪一次。
              </p>
              <div className="mt-6">
                <PrimaryButton onClick={() => void cost.request(start)} disabled={starting}>
                  {starting ? '正在开始…' : '开始追踪'}
                </PrimaryButton>
              </div>
              <CostLine estimate={cost.estimate} />
              {startError && (
                <p role="alert" className="mt-4 text-sm font-medium text-danger">
                  {startError}
                </p>
              )}
            </section>
          )}
          <CostConfirmDialog gate={cost} what="这条功能链路" />
          {feature.status === 'running' && <Tracing stage={feature.stage} />}
          {feature.status === 'failed' && (
            <FailedCard
              title="这次没有追踪成功"
              message={feature.error}
              onRetry={start}
              starting={starting}
              error={startError}
            />
          )}
          {feature.status === 'done' && feature.content && !feature.content.found && (
            <NotFound projectId={id} name={feature.name} reason={feature.content.notFoundReason} />
          )}
          {feature.status === 'done' && feature.content?.found && (
            <TraceView key={feature.id} feature={feature} content={feature.content} />
          )}
        </>
      )}
    </FeatureFrame>
  )
}

// ---------- 追踪中 ----------

const TRACE_STEPS = [
  { key: 'reading', title: '读代码', text: '数一数代码量，决定怎么读', color: 'bg-pop-blue' },
  { key: 'locating', title: '找相关文件', text: '项目较大时，先挑出和这个功能有关的文件', color: 'bg-pop-coral' },
  { key: 'tracing', title: '追踪链路', text: '从界面一路走到数据库，再走回来', color: 'bg-pop-yellow' },
  { key: 'checking', title: '核对代码', text: '把每处代码位置和原文件对一遍', color: 'bg-pop-green' },
] as const

function Tracing({ stage }: { stage: string }) {
  // stage 形如 reading、summarizing:1/2、locating、tracing:full、checking:located
  const [name, extra] = stage.split(':')
  // 写文件摘要也算在"找相关文件"这一步里
  const key = name === 'summarizing' ? 'locating' : name
  const active = Math.max(0, TRACE_STEPS.findIndex((s) => s.key === key))
  const steps: ProgressStep[] = TRACE_STEPS.map((s) => {
    if (s.key !== 'locating') return s
    if (extra === 'full') return { ...s, skipped: true, text: '代码不多，可以一次读完，跳过这一步' }
    if (name === 'summarizing') return { ...s, text: '先给每个文件写摘要，再从摘要里挑', extra }
    return s
  })
  return (
    <ProgressSteps
      heading="AI 正在追踪这个功能…"
      hint="大约需要半分钟到一两分钟。可以先离开这个页面，回来时进度还在。"
      steps={steps}
      active={active}
    />
  )
}

function NotFound({ projectId, name, reason }: { projectId: string; name: string; reason: string }) {
  return (
    <section className="mt-10 rounded-card bg-surface p-6 sm:p-8">
      <h2 className="text-2xl text-ink">没在代码里找到"{name}"</h2>
      <p className="mt-2 max-w-2xl text-ink">{reason}</p>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        AI 没有硬编一条链路出来。可以回到功能列表，换一个说法，或者选一个清单里的功能。
      </p>
      <Link to={`/projects/${projectId}/features`} className="link-underline mt-5 inline-block">
        ← 返回功能列表
      </Link>
    </section>
  )
}

// ---------- 追踪好的链路 ----------

function TraceView({ feature, content }: { feature: FeatureDetail; content: TraceContent }) {
  const reduce = useReducedMotion()
  const steps = content.steps
  const [selected, setSelected] = useState(0)
  const index = Math.min(selected, steps.length - 1)
  const step = steps[index]!
  const coverage = feature.coverage
  const detailRef = useRef<HTMLElement>(null)
  const usedLayers = FEATURE_LAYER_ORDER.filter((layer) => steps.some((s) => s.layer === layer))
  const withCode = steps.filter((s) => s.code).length

  // 从下面的"一览"里点某一步：选中它，并把上面的讲解卡片滚到眼前
  const jumpTo = (i: number) => {
    setSelected(i)
    detailRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <>
      <motion.section
        aria-label="链路概述"
        className="mt-8 rounded-card bg-surface p-6 sm:p-8"
        initial={reduce ? false : { opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={spring}
      >
        <p className="text-lg text-ink sm:text-xl sm:leading-relaxed">{content.summary}</p>
        {coverage && (
          <p className="mt-5 border-t border-ink/10 pt-4 text-sm text-muted">
            {coverage.mode === 'full'
              ? `AI 读了全部 ${formatNumber(coverage.filesRead)} 个文件的代码。`
              : `项目比较大，AI 先根据文件摘要挑出 ${formatNumber(coverage.filesRead)} 个和这个功能相关的文件，只读了它们的代码（项目共 ${formatNumber(coverage.filesTotal)} 个文件）。`}
            {coverage.adjustedRefs > 0 && `有 ${formatNumber(coverage.adjustedRefs)} 处行号有偏差，已经按原文件纠正。`}
            {coverage.droppedRefs > 0 && `有 ${formatNumber(coverage.droppedRefs)} 处代码位置核对不上，已经去掉。`}
            AI 也可能讲错，每一步都配了原文件里的那段代码，可以对照着核对。
          </p>
        )}
      </motion.section>

      <motion.section
        aria-label="链路图"
        className="mt-14"
        initial={reduce ? false : { opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...spring, delay: reduce ? 0 : 0.1 }}
      >
        <h2 className="text-2xl text-ink">一步一步走一遍</h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          每个圆点是一步，颜色代表它发生在哪一层。点圆点或者用"下一步"，顺着数据走一遍。
        </p>
        <Stations steps={steps} selected={index} onSelect={setSelected} />
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
          {usedLayers.map((layer) => (
            <li key={layer} className="flex items-center gap-2">
              <span className={`size-3 rounded-full ${FEATURE_LAYERS[layer].dot}`} />
              {FEATURE_LAYERS[layer].label}
            </li>
          ))}
        </ul>
      </motion.section>

      <section ref={detailRef} aria-label="这一步的讲解" className="mt-8 scroll-mt-6">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={index}
            initial={reduce ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? undefined : { opacity: 0, x: -16 }}
            transition={{ duration: 0.18 }}
          >
            <StepDetail
              step={step}
              index={index}
              total={steps.length}
              onPrev={() => setSelected(index - 1)}
              onNext={() => setSelected(index + 1)}
            />
          </motion.div>
        </AnimatePresence>
      </section>

      <section aria-label="整条链路一览" className="mt-14">
        <h2 className="text-2xl text-ink">整条链路一览</h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          共 {steps.length} 步，其中 {withCode} 步配了代码。试着不看讲解，自己把这几步讲一遍。
        </p>
        <ol className="mt-5 space-y-2">
          {steps.map((s, i) => {
            const layer = FEATURE_LAYERS[s.layer]
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => jumpTo(i)}
                  aria-current={i === index ? 'step' : undefined}
                  className={`flex w-full items-center gap-4 rounded-field px-4 py-3 text-left ${
                    i === index ? 'bg-surface-strong' : 'bg-surface hover:bg-surface-strong'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold ${layer.dot} ${layer.text}`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg font-bold text-ink">{s.title}</span>
                    <span className="block text-xs break-all text-muted">
                      {layer.label}
                      {s.ref && (
                        <>
                          {' · '}
                          <span className="font-mono">{s.ref.path}</span> {lineRange(s.ref.startLine, s.ref.endLine)}
                        </>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>

      <p className="mt-14 text-xs text-muted">
        由 {feature.model} 生成 · 共使用 {formatNumber(feature.inputTokens)} 输入 token、
        {formatNumber(feature.outputTokens)} 输出 token
      </p>
    </>
  )
}

function lineRange(start: number, end: number): string {
  return start === end ? `第 ${start} 行` : `第 ${start}–${end} 行`
}

// 链路图：一排彩色圆点连成一条线，像地铁线路图。走过的线段变黑，选中的圆点外面有一个会滑过去的圈。
function Stations({
  steps,
  selected,
  onSelect,
}: {
  steps: TraceStep[]
  selected: number
  onSelect: (i: number) => void
}) {
  const reduce = useReducedMotion()
  const scroller = useRef<HTMLDivElement>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  // 窄屏上圆点排不下时可以左右滑；选中的那个自动滑到中间（只动这一个框，不动整个页面）
  useEffect(() => {
    const box = scroller.current
    const el = buttons.current[selected]
    if (!box || !el) return
    const left = el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2
    box.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' })
  }, [selected, reduce])

  // 键盘：左右方向键在圆点之间移动
  const onKeyDown = (e: KeyboardEvent) => {
    const next = e.key === 'ArrowRight' ? selected + 1 : e.key === 'ArrowLeft' ? selected - 1 : null
    if (next === null || next < 0 || next >= steps.length) return
    e.preventDefault()
    onSelect(next)
    buttons.current[next]?.focus()
  }

  return (
    <div ref={scroller} className="relative mt-5 overflow-x-auto rounded-card border border-line px-2 py-6 sm:px-4">
      <ol className="flex min-w-max sm:min-w-0" onKeyDown={onKeyDown}>
        {steps.map((s, i) => {
          const layer = FEATURE_LAYERS[s.layer]
          const current = i === selected
          return (
            <motion.li
              key={i}
              className="relative flex w-28 shrink-0 justify-center sm:w-auto sm:min-w-0 sm:flex-1 sm:shrink"
              initial={reduce ? false : { opacity: 0, scale: 0.5, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 18, delay: reduce ? 0 : 0.15 + i * 0.07 }}
            >
              {/* 连到下一站的线：从这个圆心到下一个圆心 */}
              {i < steps.length - 1 && (
                <span aria-hidden="true" className="absolute top-6 left-1/2 h-1 w-full -translate-y-1/2 bg-ink/15">
                  <motion.span
                    className="block h-full origin-left bg-ink"
                    initial={false}
                    animate={{ scaleX: i < selected ? 1 : 0 }}
                    transition={{ duration: reduce ? 0 : 0.3, ease: 'easeOut' }}
                  />
                </span>
              )}
              <button
                type="button"
                ref={(el) => {
                  buttons.current[i] = el
                }}
                onClick={() => onSelect(i)}
                aria-current={current ? 'step' : undefined}
                tabIndex={current ? 0 : -1}
                className="group relative flex w-full flex-col items-center gap-2 rounded-field px-1 pb-1"
              >
                <motion.span
                  className={`relative flex size-12 items-center justify-center rounded-full font-display text-lg font-bold ${layer.dot} ${layer.text}`}
                  whileHover={reduce ? undefined : { scale: 1.12 }}
                  whileTap={reduce ? undefined : { scale: 0.92 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 16 }}
                >
                  {current && (
                    <motion.span
                      layoutId="station-ring"
                      aria-hidden="true"
                      className="absolute -inset-1.5 rounded-full border-[3px] border-ink"
                      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 26 }}
                    />
                  )}
                  {i + 1}
                </motion.span>
                <span className={`text-center text-xs leading-snug font-semibold ${current ? 'text-ink' : 'text-muted group-hover:text-ink'}`}>
                  {s.title}
                </span>
                <span className="sr-only">，{layer.label}</span>
              </button>
            </motion.li>
          )
        })}
      </ol>
    </div>
  )
}

function SecondaryButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: string }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.05 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      className="rounded-full bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-strong disabled:opacity-40 disabled:hover:bg-surface"
    >
      {children}
    </motion.button>
  )
}

function StepDetail({
  step,
  index,
  total,
  onPrev,
  onNext,
}: {
  step: TraceStep
  index: number
  total: number
  onPrev: () => void
  onNext: () => void
}) {
  const layer = FEATURE_LAYERS[step.layer]
  const last = index === total - 1
  return (
    <article className="rounded-card border-2 border-ink bg-paper p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span aria-hidden="true" className={`size-3 rounded-full ${layer.dot}`} />
          {layer.label}
          <span className="font-normal text-muted">
            第 {index + 1} 步，共 {total} 步
          </span>
        </p>
        <div className="flex gap-2">
          <SecondaryButton onClick={onPrev} disabled={index === 0}>
            ← 上一步
          </SecondaryButton>
          <SecondaryButton onClick={onNext} disabled={last}>
            下一步 →
          </SecondaryButton>
        </div>
      </div>

      <h3 className="mt-4 text-2xl text-ink sm:text-3xl">{step.title}</h3>
      <p className="mt-3 max-w-3xl text-ink">{step.explanation}</p>

      {step.dataPassed && (
        <div className="mt-5 flex items-start gap-3 rounded-field bg-surface p-4">
          <span aria-hidden="true" className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-pop-yellow text-xs font-bold text-ink">
            {last ? '✓' : '→'}
          </span>
          <p className="text-sm text-ink">
            <span className="font-semibold">{last ? '你最终看到的：' : '交给下一步的数据：'}</span>
            {step.dataPassed}
          </p>
        </div>
      )}

      <div className="mt-6">
        {step.ref && step.code ? (
          <>
            <CodeSnippet path={step.ref.path} startLine={step.ref.startLine} lines={step.code.lines} />
            <p className="mt-2 text-xs text-muted">这段代码取自你上传的原文件，不是 AI 写的。对照着上面的讲解读一遍，看讲得对不对。</p>
          </>
        ) : (
          <p className="rounded-field border border-dashed border-line-strong p-4 text-sm text-muted">
            这一步没有可以对照的代码。可能它发生在第三方服务里、相关文件这次没有读到，或者 AI 指的位置没有通过核对。
          </p>
        )}
      </div>
    </article>
  )
}
