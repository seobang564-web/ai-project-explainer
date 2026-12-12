// 项目详情页两边的侧栏（只在宽屏显示）：
// 左边是"学习路线"，右边是三张小卡（掌握度小岛、今天的能量、下一步），底下各有一小片漂浮图形。
// 数据都来自已有的接口，只读不写：不调用 AI，也不占每日次数。
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { getMastery, type Mastery, type MasteryModule, type MasteryState, type ProjectDetail } from '../api'
import { MAP_HEIGHT, MAP_SRC, MAP_WIDTH, REGIONS } from '../mastery/regions'
import { STATES } from '../mastery/states'
import { projectSteps, type ProjectStep } from '../projectSteps'
import { USAGE_NAMES, useUsage, type UsageKind } from '../usage'
import { useMediaQuery } from '../useMediaQuery'
import type { ShapeSpec } from './FloatingShapes'
import { bouncy, cardVariants, railVariants, soft, useTilt } from './railMotion'
import { RailShell } from './RailShell'
import { SHAPES } from './Shapes'
import { StepIcon } from './StepIcon'

// 数字像弹簧一样滚到目标值（第一次出现从 0 滚上去，之后数字变了也会滚）
function SpringNumber({ value }: { value: number }) {
  const reduce = useReducedMotion()
  const current = useMotionValue(reduce ? value : 0)
  const text = useTransform(current, (v) => String(Math.round(v)))
  useEffect(() => {
    if (reduce) {
      current.set(value)
      return
    }
    const controls = animate(current, value, { type: 'spring', stiffness: 70, damping: 18 })
    return () => controls.stop()
  }, [value, reduce, current])
  return <motion.span>{text}</motion.span>
}

// ---------- 左栏：学习路线 ----------

// 路线的尺寸：侧栏窄的时候用小号，超宽屏侧栏变宽后用大号
interface JourneySize {
  row: number // 每一站占的高度
  node: number // 圆点的直径
  offsets: number[] // 每一站往右错开多少，连起来就是一条弯弯的路
  icon: string
  label: string
}
const SMALL: JourneySize = { row: 58, node: 42, offsets: [0, 20, 30, 16, 0, 16, 30, 20], icon: 'size-6', label: 'text-sm' }
const LARGE: JourneySize = { row: 68, node: 50, offsets: [0, 36, 56, 30, 0, 30, 56, 36], icon: 'size-7', label: 'text-base' }

const LEFT_SHAPES: ShapeSpec[] = [
  { kind: 'braces', top: '36px', left: '8%', size: 50, depth: 0.5, rotate: -10 },
  { kind: 'squiggle', top: '70px', left: '58%', size: 54, depth: 0.9, rotate: 8 },
  { kind: 'check', top: '150px', left: '30%', size: 38, depth: 0.7 },
  { kind: 'ring', top: '230px', left: '64%', size: 34, depth: 1.1 },
  { kind: 'folder', top: '290px', left: '10%', size: 46, depth: 0.6, rotate: 6 },
  { kind: 'sparkle', top: '380px', left: '48%', size: 30, depth: 1.2 },
]

export function JourneyRail({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  const steps = useMemo(() => projectSteps(project), [project])
  const done = steps.filter((s) => s.state === 'done').length
  const nextIndex = steps.findIndex((s) => s.state !== 'done')
  const size = useMediaQuery('(min-width: 112.5rem)') ? LARGE : SMALL
  const { row, node, offsets } = size
  const points = steps.map((_, i) => ({ x: offsets[i % offsets.length]! + node / 2, y: i * row + row / 2 }))

  return (
    <RailShell shapes={LEFT_SHAPES}>
      <nav aria-label="学习路线">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...soft, delay: reduce ? 0 : 0.15 }}
        >
          <h2 className="text-xl text-ink">学习路线</h2>
          <p className="mt-2 flex items-baseline gap-2 font-display font-bold text-ink" aria-label={`8 站里已经点亮 ${done} 站`}>
            <span className="text-5xl leading-none">
              <SpringNumber value={done} />
            </span>
            <span className="text-sm text-muted">/ {steps.length} 站已点亮</span>
          </p>
          <div aria-hidden="true" className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface">
            <motion.div
              className="h-full origin-left rounded-full bg-ink"
              initial={reduce ? false : { scaleX: 0 }}
              animate={{ scaleX: done / steps.length }}
              transition={{ ...soft, delay: reduce ? 0 : 0.5 }}
            />
          </div>
        </motion.div>

        <div className="relative mt-5" style={{ height: steps.length * row }}>
          {/* 把 8 站连起来的路：两站都点亮了，中间这一段才变黑 */}
          <svg aria-hidden="true" className="absolute top-0 left-0" width={node + 60} height={steps.length * row} fill="none">
            {points.slice(0, -1).map((a, i) => {
              const b = points[i + 1]!
              const mid = (a.y + b.y) / 2
              const lit = steps[i]!.state === 'done' && steps[i + 1]!.state === 'done'
              return (
                <motion.path
                  key={i}
                  d={`M${a.x} ${a.y} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`}
                  stroke={lit ? 'var(--color-ink)' : 'var(--color-surface-strong)'}
                  strokeWidth="5"
                  strokeLinecap="round"
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.3, ease: 'easeOut', delay: reduce ? 0 : 0.35 + i * 0.09 }}
                />
              )
            })}
          </svg>
          <ol>
            {steps.map((step, i) => (
              <li
                key={step.key}
                className="absolute right-0 left-0 flex items-center"
                style={{ top: i * row, height: row, paddingLeft: offsets[i % offsets.length] }}
              >
                <Stop step={step} index={i} next={i === nextIndex} size={size} />
              </li>
            ))}
          </ol>
        </div>
      </nav>
    </RailShell>
  )
}

const STATE_TEXT = { done: '已点亮', running: '正在生成', todo: '还没做' } as const

function Stop({ step, index, next, size }: { step: ProjectStep; index: number; next: boolean; size: JourneySize }) {
  const reduce = useReducedMotion()
  const done = step.state === 'done'
  const circle = done ? `${step.color} text-ink` : next ? 'border-2 border-ink bg-paper text-ink' : 'bg-surface text-muted'
  return (
    <motion.div
      className="min-w-0"
      initial={reduce ? false : 'hidden'}
      animate="show"
      whileHover="hover"
      whileTap="tap"
      variants={{
        hidden: { opacity: 0, scale: 0.4 },
        show: { opacity: 1, scale: 1, transition: { ...bouncy, delay: reduce ? 0 : 0.3 + index * 0.09 } },
      }}
    >
      <Link to={step.to} aria-label={`${step.label}：${STATE_TEXT[step.state]}`} className="flex items-center gap-3 rounded-full pr-2">
        <motion.span
          className={`relative flex shrink-0 items-center justify-center rounded-full ${circle}`}
          style={{ width: size.node, height: size.node }}
          variants={{ hover: { scale: 1.14, rotate: -8 }, tap: { scale: 0.9 } }}
          transition={bouncy}
        >
          {/* 下一站：一圈往外扩散的波纹 */}
          {next && !reduce && (
            <motion.span
              aria-hidden="true"
              className="absolute inset-0 rounded-full border-2 border-ink"
              animate={{ scale: [1, 1.55], opacity: [0.5, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
          <StepIcon step={step} className={size.icon} />
          {done && (
            <motion.span
              aria-hidden="true"
              className="absolute -right-1 -bottom-1 flex size-[18px] items-center justify-center rounded-full border-2 border-paper bg-ink"
              initial={reduce ? false : { scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ ...bouncy, delay: reduce ? 0 : 0.55 + index * 0.09 }}
            >
              <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="var(--color-paper)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2.5 6.2l2.3 2.3 4.7-5" />
              </svg>
            </motion.span>
          )}
        </motion.span>
        <motion.span className="min-w-0" variants={{ hover: { x: 4 } }} transition={bouncy}>
          <span className={`block truncate ${size.label} ${done || next ? 'font-bold text-ink' : 'font-semibold text-muted'}`}>{step.label}</span>
          {next && (
            <motion.span
              className="mt-0.5 inline-block rounded-full bg-ink px-2 py-px text-[11px] font-bold text-paper"
              animate={reduce ? undefined : { y: [0, -2.5, 0] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            >
              {step.state === 'running' ? '生成中…' : '下一站'}
            </motion.span>
          )}
        </motion.span>
      </Link>
    </motion.div>
  )
}

// ---------- 右栏：三张小卡 ----------

const RIGHT_SHAPES: ShapeSpec[] = [
  { kind: 'question', top: '40px', left: '62%', size: 52, depth: 0.6, rotate: 8 },
  { kind: 'ring', top: '64px', left: '12%', size: 36, depth: 1 },
  { kind: 'nodes', top: '150px', left: '36%', size: 50, depth: 0.8, rotate: -6 },
  { kind: 'brackets', top: '236px', left: '70%', size: 42, depth: 0.5 },
  { kind: 'magnifier', top: '290px', left: '14%', size: 46, depth: 0.9, rotate: -12 },
  { kind: 'squiggle', top: '380px', left: '50%', size: 44, depth: 1.1 },
]

export function InfoRail({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  return (
    <RailShell shapes={RIGHT_SHAPES}>
      <motion.div className="flex flex-col gap-3.5" variants={railVariants} initial={reduce ? false : 'hidden'} animate="show">
        <MasteryCard project={project} />
        <EnergyCard />
        <NextCard project={project} />
      </motion.div>
    </RailShell>
  )
}

// 一座岛上所有模块合起来算什么状态：有盲区就先提醒盲区
function layerState(modules: MasteryModule[]): MasteryState {
  if (modules.some((m) => m.state === 'weak')) return 'weak'
  if (modules.every((m) => m.state === 'mastered')) return 'mastered'
  if (modules.some((m) => m.state === 'partial' || m.state === 'mastered')) return 'partial'
  return 'unknown'
}

const BAR_PARTS: { key: 'mastered' | 'partial' | 'weak' | 'unknown'; color: string }[] = [
  { key: 'mastered', color: 'bg-pop-green' },
  { key: 'partial', color: 'bg-pop-yellow' },
  { key: 'weak', color: 'bg-pop-coral' },
  { key: 'unknown', color: 'bg-surface-strong' },
]

// 掌握度小岛：地图的缩略图，每座岛上一个标记；下面是已掌握的模块数
function MasteryCard({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  const tilt = useTilt()
  const ready = project.masteryMapStatus === 'done'
  const [mastery, setMastery] = useState<Mastery | null>(null)

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    getMastery(project.id)
      .then((data) => {
        if (!cancelled) setMastery(data.mastery)
      })
      .catch(() => {
        // 读不到就只显示缩略图，不打扰
      })
    return () => {
      cancelled = true
    }
  }, [project.id, ready])

  const modules = ready ? (mastery?.modules ?? null) : null
  const totals = ready ? (mastery?.totals ?? null) : null
  const pins = useMemo(() => {
    if (!modules) return []
    return REGIONS.flatMap((region) => {
      const here = modules.filter((m) => m.layer === region.layer)
      return here.length === 0 ? [] : [{ region, state: layerState(here), count: here.length }]
    })
  }, [modules])

  // 还不能看地图时，缩略图上盖一层雾，写明差哪一步
  const fog = ready ? null : project.overviewStatus === 'done' ? '打开地图，把模块摆上小岛' : '先生成全景图，小岛才会浮出来'

  return (
    <motion.div variants={cardVariants}>
      <motion.div style={tilt.style} {...tilt.handlers} whileHover={{ scale: 1.025 }} whileTap={{ scale: 0.98 }} transition={soft}>
        <Link to={`/projects/${project.id}/mastery`} className="block rounded-card border-2 border-ink bg-paper p-3">
          <div className="relative overflow-hidden rounded-[1.1rem]">
            <img
              src={MAP_SRC}
              alt=""
              width={MAP_WIDTH}
              height={MAP_HEIGHT}
              className={`block aspect-[3/2] w-full object-cover ${fog ? 'opacity-60 grayscale-[0.35]' : ''}`}
            />
            {pins.map(({ region, state }, i) => (
              <motion.span
                key={region.layer}
                aria-hidden="true"
                className="absolute"
                style={{ left: `${(region.pins.cx / MAP_WIDTH) * 100}%`, top: `${(region.pins.cy / MAP_HEIGHT) * 100}%` }}
                initial={reduce ? false : { y: -26, opacity: 0, scale: 0.4 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                transition={{ ...bouncy, delay: reduce ? 0 : 0.7 + i * 0.1 }}
              >
                <motion.span
                  className={`flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-ink font-display text-xs leading-none font-bold ${STATES[state].pin}`}
                  animate={reduce ? undefined : { y: [0, -3, 0] }}
                  transition={{ duration: 2.2 + (i % 3) * 0.4, repeat: Infinity, ease: 'easeInOut', delay: 1.2 + i * 0.15 }}
                >
                  {STATES[state].icon}
                </motion.span>
              </motion.span>
            ))}
            {fog && (
              <div className="absolute inset-0 flex items-end bg-paper/45 p-3">
                <span className="rounded-full bg-paper px-3 py-1 text-xs font-bold text-ink">{fog}</span>
              </div>
            )}
            {/* 跟着鼠标走的高光 */}
            {!reduce && <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 mix-blend-soft-light" style={{ background: tilt.glare }} />}
          </div>

          <div className="px-2 pt-3 pb-1.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg text-ink">掌握度小岛</h2>
              <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-ink text-sm font-bold text-paper">
                →
              </span>
            </div>
            {totals ? (
              <>
                <p className="mt-1 flex items-baseline gap-1.5 font-display font-bold text-ink">
                  <span className="text-4xl leading-none">
                    <SpringNumber value={totals.mastered} />
                  </span>
                  <span className="text-sm text-muted">/ {totals.modules} 个模块已掌握</span>
                </p>
                <div
                  role="img"
                  aria-label={`已掌握 ${totals.mastered} 个，半懂 ${totals.partial} 个，盲区 ${totals.weak} 个，还没探索 ${totals.unknown} 个`}
                  className="mt-3 flex h-3 gap-1"
                >
                  {BAR_PARTS.filter((part) => totals[part.key] > 0).map((part, i) => (
                    <motion.span
                      key={part.key}
                      className={`h-full origin-left rounded-full ${part.color}`}
                      style={{ flexGrow: totals[part.key] }}
                      initial={reduce ? false : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ ...soft, delay: reduce ? 0 : 0.8 + i * 0.08 }}
                    />
                  ))}
                </div>
                <p className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-muted">
                  {BAR_PARTS.slice(1).map((part) => (
                    <span key={part.key} className="flex items-center gap-1.5">
                      <span className={`size-2 rounded-full ${part.color}`} />
                      {STATES[part.key].label} {totals[part.key]}
                    </span>
                  ))}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted">
                {ready ? '正在数小岛上的模块…' : '答对的题、讲清楚的问题会让对应的小岛亮起来。'}
              </p>
            )}
          </div>
        </Link>
      </motion.div>
    </motion.div>
  )
}

const ENERGY_COLORS: Record<UsageKind, string> = { analysis: 'bg-pop-blue', chat: 'bg-pop-pink' }
const ENERGY_KINDS: UsageKind[] = ['analysis', 'chat']

// 离恢复还有多久，例如 "8 小时 20 分后恢复"
function resetText(resetAt: string, now: number): string {
  const minutes = Math.max(0, Math.ceil((new Date(resetAt).getTime() - now) / 60_000))
  if (minutes === 0) return '马上恢复'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} 分钟后恢复`
  return m === 0 ? `${h} 小时后恢复` : `${h} 小时 ${m} 分后恢复`
}

// 今天的能量：分析和对话各还剩多少次
function EnergyCard() {
  const reduce = useReducedMotion()
  const usage = useUsage()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <motion.section variants={cardVariants} aria-label="今天的能量" className="rounded-card bg-surface p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg text-ink">
          <motion.span
            aria-hidden="true"
            className="flex size-7 items-center justify-center rounded-full bg-pop-yellow"
            animate={reduce ? undefined : { rotate: [0, -14, 10, 0] }}
            transition={{ duration: 0.7, delay: 1.1, repeat: Infinity, repeatDelay: 5 }}
          >
            <svg viewBox="0 0 16 16" className="size-4" fill="var(--color-ink)">
              <path d="M9.3 1L3 9.2h4L6.3 15 13 6.6H8.8z" />
            </svg>
          </motion.span>
          今天的能量
        </h2>
      </div>

      <ul className="mt-3.5 space-y-3">
        {ENERGY_KINDS.map((kind, i) => {
          const max = usage?.[kind].max ?? 0
          const left = usage ? Math.max(0, max - usage[kind].used) : 0
          const empty = usage !== null && left === 0
          return (
            <li key={kind}>
              <p className="flex items-baseline gap-1.5 font-display font-bold text-ink">
                <span className="text-3xl leading-none">{usage ? <SpringNumber value={left} /> : '–'}</span>
                <span className="text-sm text-muted">
                  {usage ? `/ ${max} ` : ''}次{USAGE_NAMES[kind]}
                </span>
              </p>
              <div aria-hidden="true" className="relative mt-2 h-3.5 overflow-hidden rounded-full bg-ink/8">
                {/* 查到用量之后才画，这样每次都是从空的一下子充满 */}
                {usage && max > 0 && (
                  <motion.div
                    className={`relative h-full origin-left overflow-hidden rounded-full ${empty ? 'bg-pop-coral' : ENERGY_COLORS[kind]}`}
                    initial={reduce ? false : { scaleX: 0 }}
                    animate={{ scaleX: Math.max(left / max, 0.04) }}
                    transition={{ type: 'spring', stiffness: 120, damping: 14, delay: reduce ? 0 : 0.3 + i * 0.12 }}
                  >
                    {/* 充满之后扫过一道光 */}
                    {!reduce && (
                      <motion.span
                        className="absolute inset-y-0 w-1/3 bg-linear-to-r from-transparent via-white/60 to-transparent"
                        initial={{ x: '-120%' }}
                        animate={{ x: '420%' }}
                        transition={{ duration: 1.1, ease: 'easeInOut', delay: 1.1 + i * 0.15, repeat: Infinity, repeatDelay: 6 }}
                      />
                    )}
                  </motion.div>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-muted" title="看已经生成好的内容不花能量。">
        {usage ? resetText(usage.resetAt, now) : '每天 0 点恢复'}
      </p>
    </motion.section>
  )
}

// 全部做完时撒的小彩点：从右上角的小图形旁边弹出来，落在标题上方的空处
const CONFETTI = [
  { x: -50, y: -4, color: 'bg-pop-coral' },
  { x: -66, y: 12, color: 'bg-pop-yellow' },
  { x: -84, y: 0, color: 'bg-pop-blue' },
  { x: -98, y: 18, color: 'bg-pop-pink' },
  { x: -74, y: 26, color: 'bg-pop-purple' },
  { x: -112, y: 6, color: 'bg-pop-coral' },
]

// 下一步：按路线挑出最该做的那一件，配一个大按钮
function NextCard({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  const tilt = useTilt(5)
  const steps = useMemo(() => projectSteps(project), [project])
  const step = steps.find((s) => s.state !== 'done') ?? null

  const view = step
    ? {
        tint: step.tint,
        eyebrow: step.state === 'running' ? '正在进行' : '下一步',
        title: step.state === 'running' ? `${step.label}生成中` : step.cta,
        text: step.state === 'running' ? 'AI 正在读这个项目，可以进去看进度。' : step.why,
        button: step.state === 'running' ? '查看进度' : '现在就去',
        to: step.to,
        state: step.state === 'todo' && step.autoStart ? { autoStart: true } : undefined,
      }
    : {
        tint: 'bg-pop-green/24',
        eyebrow: '全部点亮',
        title: '8 站都走完了！',
        text: '把学到的东西导出成答辩准备材料，带去答辩。',
        button: '导出答辩材料',
        to: `/projects/${project.id}/mastery/export`,
        state: undefined,
      }

  return (
    <motion.div variants={cardVariants}>
      <motion.section
        aria-label="下一步建议"
        className={`relative overflow-hidden rounded-card p-5 ${view.tint}`}
        style={tilt.style}
        {...tilt.handlers}
        whileHover="hover"
        transition={soft}
      >
        {/* 右上角探出来的小图形，悬停时转一下 */}
        <motion.span
          aria-hidden="true"
          className="absolute -top-3 -right-3 size-16 [&>svg]:size-full"
          animate={reduce ? undefined : { rotate: [0, 10, 0] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
          variants={{ hover: { scale: 1.2, rotate: 40 } }}
        >
          {SHAPES.sparkle}
        </motion.span>
        {!step &&
          !reduce &&
          CONFETTI.map((c, i) => (
            <motion.span
              key={i}
              aria-hidden="true"
              className={`absolute top-4 right-4 size-2 rounded-full ${c.color}`}
              initial={{ x: 0, y: 0, scale: 0 }}
              animate={{ x: c.x, y: c.y, scale: [0, 1.3, 1] }}
              transition={{ ...bouncy, delay: 1 + i * 0.05 }}
            />
          ))}

        <p className="flex items-center gap-2 text-xs font-bold text-ink">
          <span className="relative flex size-2">
            {!reduce && (
              <motion.span
                className="absolute inset-0 rounded-full bg-ink"
                animate={{ scale: [1, 2.4], opacity: [0.5, 0] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
              />
            )}
            <span className="relative size-2 rounded-full bg-ink" />
          </span>
          {view.eyebrow}
        </p>
        <div className="mt-3 flex items-center gap-3">
          {step && (
            <motion.span
              aria-hidden="true"
              className={`flex size-11 shrink-0 items-center justify-center rounded-2xl text-ink ${step.color}`}
              variants={{ hover: { rotate: -10, scale: 1.1 } }}
              transition={bouncy}
            >
              <StepIcon step={step} className="size-6" />
            </motion.span>
          )}
          <h2 className="min-w-0 pr-6 text-xl leading-tight text-ink">{view.title}</h2>
        </div>
        <p className="mt-2 text-sm text-ink/75">{view.text}</p>
        <motion.div className="mt-3.5" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.95 }} transition={bouncy}>
          <Link to={view.to} state={view.state} className="flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 font-semibold text-paper">
            {view.button}
            <motion.span aria-hidden="true" variants={{ hover: { x: 5 } }} transition={bouncy}>
              →
            </motion.span>
          </Link>
        </motion.div>
      </motion.section>
    </motion.div>
  )
}
