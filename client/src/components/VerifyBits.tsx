import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import { fileLink, type LinkedRef } from '../api'
import { fileKind } from '../fileKinds'
import { formatNumber } from '../format'
import { rangeText } from '../text'
import { PrimaryButton } from './GenerationCards'
import { SHAPES as ICONS, type ShapeKind } from './Shapes'

// 概念清单、针对代码出题、答辩模拟三个页面共用的几块

const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const

// 代码位置标签：文件类型小标签 + 路径 + 行号。点一下跳到文件讲解页，并自动选中那几行
export function RefLink({
  projectId,
  target,
  tone = 'bg-paper',
  newTab = false,
}: {
  projectId: string
  target: LinkedRef
  // 标签的底色
  tone?: string
  newTab?: boolean
}) {
  const reduce = useReducedMotion()
  const kind = fileKind(target.path)
  const body = (
    <>
      <span className={`shrink-0 rounded-md px-1.5 py-px font-mono text-[10px] font-bold text-ink ${kind.badge}`}>{kind.label}</span>
      <span className="min-w-0 flex-1 basis-40 font-mono text-xs font-bold break-all text-ink sm:flex-none sm:basis-auto">{target.path}</span>
      <span className="shrink-0 text-xs font-bold whitespace-nowrap text-ink">{rangeText(target.startLine, target.endLine)}</span>
      {target.fileId && (
        <span aria-hidden="true" className="shrink-0 text-xs font-bold text-ink">
          →
        </span>
      )}
    </>
  )
  // 路径很长时允许换行：行号掉到下一行，而不是把路径挤成几个字一行
  const className = `inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl border-2 border-ink px-3 py-1 ${tone}`
  if (!target.fileId) return <span className={className}>{body}</span>
  return (
    <motion.span
      className="inline-block max-w-full"
      whileHover={reduce ? undefined : { scale: 1.04, y: -1 }}
      whileTap={reduce ? undefined : { scale: 0.96 }}
      transition={bouncy}
    >
      <Link
        to={fileLink(projectId, target.fileId, target.startLine, target.endLine)}
        target={newTab ? '_blank' : undefined}
        rel={newTab ? 'noreferrer' : undefined}
        aria-label={`去看 ${target.path} ${rangeText(target.startLine, target.endLine)} 的讲解${newTab ? '（在新标签页打开）' : ''}`}
        className={className}
      >
        {body}
      </Link>
    </motion.span>
  )
}

export interface Stat {
  value: number | string
  label: string
  // 底色，例如 bg-pop-yellow/30
  tint: string
}

// 标题下面的一排大数字
export function StatPills({ stats }: { stats: Stat[] }) {
  const reduce = useReducedMotion()
  return (
    <ul className="mt-5 flex flex-wrap gap-3">
      {stats.map((s, i) => (
        <motion.li
          key={s.label}
          className={`flex items-baseline gap-2 rounded-2xl px-4 py-2 ${s.tint}`}
          initial={reduce ? false : { opacity: 0, scale: 0.7, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ ...bouncy, delay: reduce ? 0 : 0.25 + i * 0.08 }}
        >
          <span className="font-display text-3xl leading-none font-bold text-ink">
            {typeof s.value === 'number' ? formatNumber(s.value) : s.value}
          </span>
          <span className="text-sm font-semibold text-ink">{s.label}</span>
        </motion.li>
      ))}
    </ul>
  )
}

export interface IntroPoint {
  icon: ShapeKind
  title: string
  text: string
}

// 还没开始时的介绍卡片：一句标题、三件"你会得到什么"、一个开始按钮
export function IntroCard({
  tint,
  title,
  text,
  points,
  button,
  busyButton = '正在开始…',
  onStart,
  starting,
  disabled = false,
  error,
  children,
}: {
  tint: string
  title: string
  text: string
  points: IntroPoint[]
  button: string
  busyButton?: string
  onStart: () => void
  starting: boolean
  disabled?: boolean
  error: string | null
  children?: ReactNode
}) {
  const reduce = useReducedMotion()
  return (
    <section className={`mt-10 max-w-3xl rounded-card p-6 sm:p-8 ${tint}`}>
      <h2 className="text-3xl text-ink">{title}</h2>
      <p className="mt-2 text-ink">{text}</p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-3">
        {points.map((p, i) => (
          <motion.li
            key={p.title}
            className="rounded-field bg-paper p-4"
            initial={reduce ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...bouncy, delay: reduce ? 0 : 0.1 + i * 0.08 }}
          >
            <span aria-hidden="true" className="block size-9 [&>svg]:size-full">
              {ICONS[p.icon]}
            </span>
            <p className="mt-3 font-display text-base font-bold text-ink">{p.title}</p>
            <p className="mt-1 text-sm text-muted">{p.text}</p>
          </motion.li>
        ))}
      </ul>
      <div className="mt-6">
        <PrimaryButton onClick={onStart} disabled={starting || disabled}>
          {starting ? busyButton : button}
        </PrimaryButton>
      </div>
      {children}
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </section>
  )
}

// 小节标题：一个会弹出来的彩色小图形 + 标题
export function SectionHeading({ icon, title, hint }: { icon: ShapeKind; title: string; hint?: string }) {
  const reduce = useReducedMotion()
  return (
    <div>
      <div className="flex items-center gap-3">
        <motion.span
          aria-hidden="true"
          className="block size-9 shrink-0 [&>svg]:size-full"
          initial={reduce ? false : { scale: 0, rotate: -40 }}
          whileInView={{ scale: 1, rotate: 0 }}
          viewport={{ once: true }}
          transition={bouncy}
        >
          {ICONS[icon]}
        </motion.span>
        <h2 className="text-2xl text-ink sm:text-[1.75rem]">{title}</h2>
      </div>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
    </div>
  )
}

// "AI 正在想"的三个跳动圆点
export function ThinkingDots({ text }: { text: string }) {
  const reduce = useReducedMotion()
  return (
    <p role="status" className="flex items-center gap-3 font-display text-base font-bold text-ink">
      <span aria-hidden="true" className="flex gap-1.5">
        {['bg-pop-blue', 'bg-pop-coral', 'bg-pop-yellow'].map((color, i) => (
          <motion.span
            key={color}
            className={`block size-3 rounded-full ${color}`}
            animate={reduce ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.12, ease: 'easeInOut' }}
          />
        ))}
      </span>
      {text}
    </p>
  )
}
