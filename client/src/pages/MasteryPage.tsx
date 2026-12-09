import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ApiError, getMastery, startMastery, type Mastery, type MasteryModule, type MasteryState, type ModuleLayer } from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { AppHeader } from '../components/AppHeader'
import { FailedCard, ProgressSteps } from '../components/GenerationCards'
import { RichText } from '../components/RichText'
import { RefLink, SectionHeading, StatPills } from '../components/VerifyBits'
import { MAP_HEIGHT, MAP_SRC, MAP_WIDTH, pinPositions, REGIONS, REGION_BY_LAYER, type Region } from '../mastery/regions'
import { STATES, STATE_ORDER } from '../mastery/states'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const
const POLL_MS = 2000

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; mastery: Mastery }

// 掌握度地图：六座小岛对应项目的六层，岛上的每个标记是一个模块。
// 底图是一张图片，上面叠了一层 SVG（雾和点击区域）和一层按钮（模块标记）。
export function MasteryPage() {
  const { id = '' } = useParams()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const { mastery } = await startMastery(id)
      setState({ status: 'ready', mastery })
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id])

  const load = useCallback(
    (first: boolean) => {
      getMastery(id)
        .then(({ mastery }) => {
          setState({ status: 'ready', mastery })
          // 第一次打开：全景图已经有了、但还没整理过文件归属，就自动开始整理（每个项目只做一次，不占次数）
          if (first && mastery.overviewStatus === 'done' && mastery.map === null) void start()
        })
        .catch((err: unknown) => {
          if (!first) return
          const notFound = err instanceof ApiError && err.status === 404
          setState({ status: 'error', message: notFound ? '找不到这个项目' : '加载失败，请刷新重试' })
        })
    },
    [id, start],
  )

  useEffect(() => {
    load(true)
    // 在别的标签页做完题再切回来时，地图跟着更新
    const onFocus = () => load(false)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [load])

  const running = state.status === 'ready' && state.mastery.map?.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => load(false), POLL_MS)
    return () => clearInterval(timer)
  }, [running, load])

  const mastery = state.status === 'ready' ? state.mastery : null

  return (
    <div className="min-h-dvh">
      <AppHeader wide />
      <main className="mx-auto max-w-7xl px-6 pb-24 sm:px-10">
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
        {mastery && (
          <>
            <header className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-2 rounded-full bg-pop-blue/30 px-3 py-1 text-xs font-bold text-ink">
                  <span className="size-2 rounded-full bg-pop-blue" />
                  掌握度地图
                </span>
                <AnimatedTitle
                  segments={[mastery.projectName]}
                  className="mt-4 max-w-3xl text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
                />
                {mastery.totals ? (
                  <StatPills
                    stats={[
                      { value: `${mastery.totals.mastered} / ${mastery.totals.modules}`, label: '个模块已掌握', tint: 'bg-pop-green/28' },
                      { value: mastery.totals.partial, label: '个半懂', tint: 'bg-pop-yellow/30' },
                      { value: mastery.totals.weak, label: '个盲区', tint: 'bg-pop-coral/22' },
                      { value: mastery.totals.unknown, label: '个还没探索', tint: 'bg-surface' },
                    ]}
                  />
                ) : (
                  <p className="mt-4 max-w-2xl text-muted">哪些模块已经掌握、哪些还是盲区，一张地图看清楚。</p>
                )}
              </div>
              {mastery.modules && (
                <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.94 }} transition={bouncy} className="shrink-0">
                  <Link to={`/projects/${id}/mastery/export`} className="inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper">
                    导出答辩准备材料
                  </Link>
                </motion.div>
              )}
            </header>

            {mastery.overviewStatus !== 'done' && <NeedOverview projectId={id} />}
            {mastery.overviewStatus === 'done' && !mastery.modules && (
              <Preparing mastery={mastery} onRetry={start} starting={starting} error={startError} />
            )}
            {mastery.modules && mastery.totals && (
              <MapView projectId={id} mastery={mastery} modules={mastery.modules} selected={selected} onSelect={setSelected} />
            )}
          </>
        )}
      </main>
    </div>
  )
}

function NeedOverview({ projectId }: { projectId: string }) {
  return (
    <section className="mt-10 max-w-3xl rounded-card bg-pop-blue/14 p-6 sm:p-8">
      <h2 className="text-3xl text-ink">要先生成项目全景图</h2>
      <p className="mt-2 text-ink">地图上的每个标记是一个模块，模块是全景图划分出来的。全景图生成好以后，再回来打开地图。</p>
      <motion.div className="mt-6 inline-block" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.94 }} transition={bouncy}>
        <Link to={`/projects/${projectId}/overview`} className="inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper">
          去生成全景图
        </Link>
      </motion.div>
    </section>
  )
}

const PREPARE_STEPS = [
  { key: 'reading', title: '读模块和文件', text: '模块来自项目全景图', color: 'bg-pop-blue' },
  { key: 'sorting', title: '把文件分到模块', text: '这样做题和答辩的记录才能算到模块上', color: 'bg-pop-green' },
]

function Preparing({
  mastery,
  onRetry,
  starting,
  error,
}: {
  mastery: Mastery
  onRetry: () => void
  starting: boolean
  error: string | null
}) {
  if (mastery.map?.status === 'failed') {
    return (
      <div className="max-w-3xl">
        <FailedCard title="地图没有准备成功" message={mastery.map.error} onRetry={onRetry} starting={starting} error={error} />
      </div>
    )
  }
  return (
    <>
      <ProgressSteps
        heading="正在准备地图…"
        hint="只有第一次打开需要等十几秒，之后直接就能看。这一步不占今天的次数。"
        steps={PREPARE_STEPS}
        active={Math.max(0, PREPARE_STEPS.findIndex((s) => s.key === mastery.map?.stage))}
      />
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </>
  )
}

// ---------- 地图 ----------

// 每种状态让雾散开多少（0 全是雾，1 完全散开）
const CLARITY: Record<MasteryState, number> = { unknown: 0, weak: 0.5, partial: 0.78, mastered: 1 }
const FOG_MAX = 0.66

interface Pin {
  module: MasteryModule
  region: Region
  // 在底图上的位置，百分比
  left: number
  top: number
  // 这座岛上标记太多时用小号
  small: boolean
}

function MapView({
  projectId,
  mastery,
  modules,
  selected,
  onSelect,
}: {
  projectId: string
  mastery: Mastery
  modules: MasteryModule[]
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const reduce = useReducedMotion()
  const [hovered, setHovered] = useState<ModuleLayer | null>(null)

  const byLayer = useMemo(() => {
    const map = new Map<ModuleLayer, MasteryModule[]>()
    for (const m of modules) map.set(m.layer, [...(map.get(m.layer) ?? []), m])
    return map
  }, [modules])

  const pins = useMemo(() => {
    const out: Pin[] = []
    for (const region of REGIONS) {
      const list = byLayer.get(region.layer) ?? []
      pinPositions(region, list.length).forEach((p, i) => {
        out.push({ module: list[i]!, region, left: (p.x / MAP_WIDTH) * 100, top: (p.y / MAP_HEIGHT) * 100, small: list.length > 6 })
      })
    }
    return out
  }, [byLayer])

  const current = modules.find((m) => m.id === selected) ?? null
  const currentPin = pins.find((p) => p.module.id === selected) ?? null
  // 浮在地图上的详情卡片放在哪一边：选中的标记在左半边就放右边，免得挡住它
  const panelSide = currentPin && currentPin.left > 50 ? 'left' : 'right'
  const empty = mastery.totals?.records === 0

  return (
    <>
      <section aria-label="掌握度地图" className="mt-8">
        <div
          className="relative overflow-hidden rounded-card border-2 border-ink bg-[#d7f1f2] select-none"
          style={{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }}
        >
          <img src={MAP_SRC} alt="" draggable={false} className="absolute inset-0 size-full" />

          {/* 雾和点击区域：和底图一样大的 SVG，坐标直接用底图的像素 */}
          <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="absolute inset-0 size-full" aria-hidden="true">
            <defs>
              <filter id="fog-soft" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="16" />
              </filter>
            </defs>
            {REGIONS.map((region) => {
              const list = byLayer.get(region.layer) ?? []
              const clarity = list.length === 0 ? 0 : list.reduce((sum, m) => sum + CLARITY[m.state], 0) / list.length
              const fog = FOG_MAX * (1 - clarity)
              const lit = hovered === region.layer || current?.layer === region.layer
              return (
                <g key={region.layer}>
                  <motion.polygon
                    points={region.outline}
                    fill="#f4fbfc"
                    filter="url(#fog-soft)"
                    initial={false}
                    animate={{ opacity: lit ? fog * 0.55 : fog }}
                    transition={{ duration: reduce ? 0 : 0.6, ease: 'easeOut' }}
                    style={{ pointerEvents: 'none' }}
                  />
                  {/* 还全是雾的岛上飘两朵云 */}
                  {fog > FOG_MAX * 0.8 && !reduce && (
                    <>
                      <Cloud x={region.pins.cx - region.pins.rx * 0.9} y={region.pins.cy - region.pins.ry * 1.5} scale={1} drift={26} />
                      <Cloud x={region.pins.cx + region.pins.rx * 0.5} y={region.pins.cy + region.pins.ry * 1.1} scale={0.75} drift={-20} />
                    </>
                  )}
                  <polygon
                    points={region.outline}
                    fill="transparent"
                    stroke={lit ? '#141414' : 'transparent'}
                    strokeWidth={5}
                    strokeDasharray="4 14"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={list.length > 0 ? 'cursor-pointer' : undefined}
                    style={{ pointerEvents: 'all' }}
                    onMouseEnter={() => setHovered(region.layer)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => {
                      // 点岛上的空白处：选中这座岛上最需要补的那个模块
                      const worst = [...list].sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state))[0]
                      if (worst) onSelect(worst.id)
                    }}
                  />
                </g>
              )
            })}
          </svg>

          {/* 岛名标签 */}
          {REGIONS.map((region) => {
            const list = byLayer.get(region.layer) ?? []
            const mastered = list.filter((m) => m.state === 'mastered').length
            return (
              <div
                key={region.layer}
                // 手机上地图很小，上面一排的岛名往下挪一点，免得压住标记
                className={`pointer-events-none absolute -translate-x-1/2 ${
                  region.label.y < MAP_HEIGHT / 2 ? 'translate-y-0 sm:-translate-y-1/2' : '-translate-y-1/2'
                }`}
                style={{ left: `${(region.label.x / MAP_WIDTH) * 100}%`, top: `${(region.label.y / MAP_HEIGHT) * 100}%` }}
              >
                <span
                  className={`flex items-center gap-1.5 rounded-full border-2 border-ink px-2 py-0.5 font-display text-[10px] font-bold whitespace-nowrap text-ink shadow-[0_3px_0_var(--color-ink)] sm:px-3 sm:py-1 sm:text-sm ${
                    list.length > 0 ? region.color : 'bg-surface'
                  }`}
                >
                  {region.name}
                  <span className="hidden rounded-full bg-paper px-1.5 text-xs sm:inline">
                    {list.length > 0 ? `${mastered}/${list.length}` : '本项目没有'}
                  </span>
                </span>
              </div>
            )
          })}

          {/* 模块标记：真正的按钮，键盘也能选 */}
          {pins.map((pin, i) => (
            <PinButton key={pin.module.id} pin={pin} index={i} active={pin.module.id === selected} onSelect={onSelect} />
          ))}

          {/* 大屏：详情卡片浮在地图上 */}
          <AnimatePresence>
            {current && (
              <motion.div
                key={current.id}
                className={`absolute top-4 bottom-4 z-30 hidden w-[23rem] lg:block ${panelSide === 'right' ? 'right-4' : 'left-4'}`}
                initial={reduce ? { opacity: 0 } : { opacity: 0, x: panelSide === 'right' ? 60 : -60, scale: 0.94 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: panelSide === 'right' ? 60 : -60, scale: 0.94 }}
                transition={spring}
              >
                <ModulePanel projectId={projectId} module={current} rules={mastery.rules} onClose={() => onSelect(null)} floating />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <Legend />
        {empty && (
          <p className="mt-3 max-w-3xl rounded-field bg-pop-yellow/25 p-4 font-medium text-ink">
            现在地图上全是雾，因为还没有任何记录。去做几道题、开一场答辩或者做一个小改动任务，答对的那块雾就会散开。
          </p>
        )}
      </section>

      {/* 小屏：详情卡片放在地图下面 */}
      {current && (
        <div className="mt-6 lg:hidden">
          <ModulePanel projectId={projectId} module={current} rules={mastery.rules} onClose={() => onSelect(null)} floating={false} />
        </div>
      )}

      <ModuleList modules={modules} selected={selected} onSelect={onSelect} />

      <p className="mt-10 max-w-3xl text-xs text-muted">
        掌握度是按你自己留下的记录算的，不是 AI 打的分：选择题答对或答错、答辩里每一问的评价、小改动任务有没有通过。得分到 {mastery.rules.masteredAt}%
        并且至少有 {mastery.rules.minRecords} 条记录算“已掌握”，不到 {mastery.rules.weakBelow}% 算“盲区”。
        {mastery.unplaced && mastery.unplaced.defense > 0 && `另有 ${mastery.unplaced.defense} 个答辩问题没有对应的代码位置（比如“介绍一下项目”），没有算进任何模块。`}
        每个文件属于哪个模块是 AI 分的，可能有分得不准的。
      </p>
    </>
  )
}

function Cloud({ x, y, scale, drift }: { x: number; y: number; scale: number; drift: number }) {
  return (
    <motion.g
      style={{ pointerEvents: 'none' }}
      initial={{ x, y, opacity: 0 }}
      animate={{ x: [x, x + drift, x], y, opacity: 0.92 }}
      transition={{ x: { duration: 9, repeat: Infinity, ease: 'easeInOut' }, opacity: { duration: 0.6 } }}
    >
      <g transform={`scale(${scale})`} fill="#ffffff">
        <ellipse cx="0" cy="0" rx="58" ry="24" />
        <ellipse cx="-26" cy="-16" rx="30" ry="22" />
        <ellipse cx="18" cy="-22" rx="36" ry="27" />
      </g>
    </motion.g>
  )
}

function PinButton({ pin, index, active, onSelect }: { pin: Pin; index: number; active: boolean; onSelect: (id: string | null) => void }) {
  const reduce = useReducedMotion()
  const m = pin.module
  const state = STATES[m.state]
  return (
    <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${pin.left}%`, top: `${pin.top}%`, zIndex: active ? 20 : 10 }}>
      <motion.button
        type="button"
        aria-pressed={active}
        aria-label={`${pin.region.name}：${m.name}，${state.label}${m.score === null ? '' : `，得分 ${m.score}`}`}
        onClick={() => onSelect(active ? null : m.id)}
        className="group flex flex-col items-center gap-1"
        initial={reduce ? false : { opacity: 0, y: -40, scale: 0.4 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        whileHover={reduce ? undefined : { y: -5, scale: 1.1 }}
        whileTap={reduce ? undefined : { scale: 0.92 }}
        transition={{ ...bouncy, delay: reduce ? 0 : 0.3 + index * 0.06 }}
      >
        <span
          className={`relative flex items-center justify-center rounded-full border-2 border-ink font-display font-bold shadow-[0_4px_0_var(--color-ink)] ${state.pin} ${
            pin.small ? 'size-6 text-xs sm:size-8 sm:text-sm' : 'size-6 text-xs sm:size-9 sm:text-base md:size-11 md:text-lg'
          } ${active ? 'ring-4 ring-paper' : ''}`}
        >
          {state.icon}
          {/* 已掌握的模块头上插一面小旗 */}
          {m.state === 'mastered' && (
            <motion.svg
              aria-hidden="true"
              viewBox="0 0 20 24"
              className="absolute -top-4 -right-2.5 hidden h-6 w-5 origin-bottom-left sm:block"
              animate={reduce ? undefined : { rotate: [0, 10, -4, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            >
              <path d="M3 2v20" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M4 3h13l-3.5 4.5L17 12H4z" fill="var(--color-pop-coral)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
            </motion.svg>
          )}
        </span>
        <span
          className={`hidden max-w-[6.5rem] rounded-full border-2 border-ink px-2 py-px text-center text-[11px] leading-tight font-bold md:block ${
            pin.small ? 'md:hidden xl:block' : ''
          } ${active ? 'bg-ink text-paper' : 'bg-paper text-ink group-hover:bg-pop-yellow'}`}
        >
          {m.name}
        </span>
      </motion.button>
    </div>
  )
}

function Legend() {
  return (
    <ul aria-label="图例" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink">
      {STATE_ORDER.map((key) => (
        <li key={key} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`flex size-6 items-center justify-center rounded-full border-2 border-ink font-display text-xs font-bold ${STATES[key].pin}`}
          >
            {STATES[key].icon}
          </span>
          <span className="font-bold">{STATES[key].label}</span>
          <span className="text-muted">{STATES[key].hint}</span>
        </li>
      ))}
    </ul>
  )
}

// ---------- 一个模块的详情 ----------

function why(m: MasteryModule, rules: Mastery['rules']): string {
  if (m.state === 'unknown') return '还没有做过和这块有关的题、答辩或任务，所以不知道你掌握得怎么样。'
  if (m.state === 'mastered') return `${m.records} 条记录的综合得分是 ${m.score}，达到了 ${rules.masteredAt}。`
  if (m.state === 'weak') return `${m.records} 条记录的综合得分是 ${m.score}，不到 ${rules.weakBelow}。先补这块。`
  if ((m.score ?? 0) >= rules.masteredAt) return `得分 ${m.score} 已经够了，但只有 ${m.records} 条记录，再多一条才算稳。`
  return `${m.records} 条记录的综合得分是 ${m.score}，离“已掌握”的 ${rules.masteredAt} 还差一点。`
}

function ModulePanel({
  projectId,
  module: m,
  rules,
  onClose,
  floating,
}: {
  projectId: string
  module: MasteryModule
  rules: Mastery['rules']
  onClose: () => void
  floating: boolean
}) {
  const state = STATES[m.state]
  const region = REGION_BY_LAYER[m.layer]
  const todo = m.quiz.wrong.length + m.defense.weak.length + m.tasks.open.length
  return (
    <section
      aria-label={`${m.name} 的掌握情况`}
      className={`flex flex-col overflow-hidden rounded-card border-2 border-ink bg-paper ${floating ? 'h-full shadow-[0_8px_0_var(--color-ink)]' : ''}`}
    >
      <header className={`relative shrink-0 p-5 ${state.tint}`}>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full bg-paper font-bold text-ink hover:bg-surface-strong"
        >
          ✕
        </button>
        <div className="flex flex-wrap items-center gap-2 pr-10">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${region.color}`}>{region.name}</span>
          <span className={`rounded-full border-2 border-ink px-2.5 py-px text-xs font-bold ${state.pin}`}>
            {state.icon} {state.label}
          </span>
        </div>
        <h2 className="mt-3 text-2xl leading-tight text-ink">{m.name}</h2>
        {m.score !== null && (
          <div className="mt-3 flex items-end gap-3">
            <span className="font-display text-5xl leading-none font-bold text-ink">{m.score}</span>
            <span className="pb-1 text-sm font-semibold text-ink">分（满分 100）</span>
          </div>
        )}
        <p className="mt-2 text-sm font-medium text-ink">{why(m, rules)}</p>
      </header>

      <div className={`space-y-5 p-5 ${floating ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>
        <p className="text-sm text-ink">
          <RichText text={m.responsibility} />
        </p>

        <ul className="grid grid-cols-3 gap-2 text-center">
          <Tile value={m.quiz.answered > 0 ? `${m.quiz.correct}/${m.quiz.answered}` : '—'} label="选择题答对" tint="bg-pop-yellow/30" />
          <Tile value={m.defense.answered > 0 ? `${m.defense.good}/${m.defense.answered}` : '—'} label="答辩讲清楚" tint="bg-pop-pink/22" />
          <Tile value={m.tasks.tried > 0 ? `${m.tasks.passed}/${m.tasks.tried}` : '—'} label="任务通过" tint="bg-pop-green/25" />
        </ul>

        {todo > 0 && (
          <div>
            <h3 className="font-display text-base font-bold text-ink">要补的地方</h3>
            <ul className="mt-2 space-y-2">
              {m.quiz.wrong.map((q) => (
                <li key={q.id} className="rounded-field bg-pop-coral/12 p-3">
                  <p className="text-xs font-bold text-ink">答错的题</p>
                  <p className="mt-1 text-sm text-ink">
                    <RichText text={q.question} />
                  </p>
                  <div className="mt-2">
                    <RefLink projectId={projectId} target={q.ref} newTab />
                  </div>
                </li>
              ))}
              {m.defense.weak.map((t, i) => (
                <li key={`${t.sessionId}-${i}`} className="rounded-field bg-pop-pink/14 p-3">
                  <p className="text-xs font-bold text-ink">
                    答辩里{t.verdict === 'partial' ? '没讲完整' : t.verdict === 'skipped' ? '没答上来' : '答错了'}：{t.topic}
                  </p>
                  <p className="mt-1 text-sm text-ink">{t.question}</p>
                  <Link to={`/projects/${projectId}/defense/${t.sessionId}`} className="link-underline mt-1 inline-block text-sm">
                    回看老师的点评 →
                  </Link>
                </li>
              ))}
              {m.tasks.open.map((t) => (
                <li key={t.id} className="rounded-field bg-pop-green/14 p-3">
                  <p className="text-xs font-bold text-ink">还没通过的任务</p>
                  <Link to={`/projects/${projectId}/tasks/${t.id}`} className="link-underline mt-1 inline-block text-sm">
                    {t.title} →
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h3 className="font-display text-base font-bold text-ink">{m.state === 'unknown' ? '从这里开始' : '想再巩固一下'}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <ActionLink to={`/projects/${projectId}/quiz`} text="去做题" tint="bg-pop-yellow" />
            <ActionLink to={`/projects/${projectId}/defense`} text="去答辩" tint="bg-pop-pink" />
            <ActionLink to={`/projects/${projectId}/tasks`} text="去做任务" tint="bg-pop-green" />
          </div>
        </div>

        {m.refs.length > 0 && (
          <div>
            <h3 className="font-display text-base font-bold text-ink">这块的代表代码（共 {m.fileCount} 个文件）</h3>
            <ul className="mt-2 space-y-2">
              {m.refs.map((ref, i) => (
                <li key={i}>
                  <RefLink projectId={projectId} target={ref} tone="bg-surface" newTab />
                </li>
              ))}
            </ul>
          </div>
        )}

        {m.concepts.length > 0 && (
          <div>
            <h3 className="font-display text-base font-bold text-ink">这块涉及的知识点</h3>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {m.concepts.map((c) => (
                <li
                  key={c.name}
                  title={c.what}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${c.must ? 'bg-pop-purple/45' : 'bg-surface'}`}
                >
                  {c.name}
                </li>
              ))}
            </ul>
            <Link to={`/projects/${projectId}/concepts`} className="link-underline mt-2 inline-block text-sm">
              去概念清单看讲解 →
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}

function Tile({ value, label, tint }: { value: string; label: string; tint: string }) {
  return (
    <li className={`rounded-field px-2 py-3 ${tint}`}>
      <p className="font-display text-2xl leading-none font-bold text-ink">{value}</p>
      <p className="mt-1.5 text-xs font-semibold text-ink">{label}</p>
    </li>
  )
}

function ActionLink({ to, text, tint }: { to: string; text: string; tint: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.span className="inline-block" whileHover={reduce ? undefined : { scale: 1.06, y: -1 }} whileTap={reduce ? undefined : { scale: 0.95 }} transition={bouncy}>
      <Link to={to} className={`inline-block rounded-full border-2 border-ink px-3.5 py-1 text-sm font-bold text-ink ${tint}`}>
        {text}
      </Link>
    </motion.span>
  )
}

// ---------- 地图下面的模块清单（和地图是同一份数据，手机上主要靠它） ----------

function ModuleList({ modules, selected, onSelect }: { modules: MasteryModule[]; selected: string | null; onSelect: (id: string | null) => void }) {
  const reduce = useReducedMotion()
  // 最需要补的排在前面
  const sorted = useMemo(
    () => [...modules].sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || (a.score ?? -1) - (b.score ?? -1)),
    [modules],
  )
  return (
    <section className="mt-12">
      <SectionHeading icon="nodes" title="所有模块" hint="和地图上是同一批模块，最需要补的排在前面。点一下看详情。" />
      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((m, i) => {
          const state = STATES[m.state]
          const region = REGION_BY_LAYER[m.layer]
          const active = m.id === selected
          return (
            <motion.li
              key={m.id}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ ...spring, delay: reduce ? 0 : Math.min(i, 8) * 0.04 }}
            >
              <motion.button
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onSelect(active ? null : m.id)
                  if (!active) window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
                }}
                whileHover={reduce ? undefined : { y: -3 }}
                whileTap={reduce ? undefined : { scale: 0.97 }}
                transition={bouncy}
                className={`flex h-full w-full items-start gap-3 rounded-card border-2 p-4 text-left ${active ? 'border-ink' : 'border-transparent'} ${state.tint}`}
              >
                <span
                  aria-hidden="true"
                  className={`flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-lg font-bold ${state.pin}`}
                >
                  {state.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-display text-lg leading-tight font-bold text-ink">{m.name}</span>
                    <span className={`rounded-full px-2 py-px text-[11px] font-bold text-ink ${region.color}`}>{region.name}</span>
                  </span>
                  <span className="mt-1 block text-sm font-semibold text-ink">
                    {state.label}
                    {m.score !== null && ` · ${m.score} 分 · ${m.records} 条记录`}
                  </span>
                  {/* 得分条 */}
                  <span aria-hidden="true" className="mt-2 block h-2 overflow-hidden rounded-full bg-paper">
                    <motion.span
                      className="block h-full rounded-full bg-ink"
                      initial={reduce ? false : { width: 0 }}
                      whileInView={{ width: `${m.score ?? 0}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: reduce ? 0 : 0.7, ease: 'easeOut', delay: reduce ? 0 : 0.2 }}
                    />
                  </span>
                </span>
              </motion.button>
            </motion.li>
          )
        })}
      </ul>
    </section>
  )
}
