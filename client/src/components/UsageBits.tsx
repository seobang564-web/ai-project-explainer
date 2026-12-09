import { motion, useReducedMotion } from 'motion/react'
import { USAGE_NAMES, useUsage, useUsageLeft, type UsageKind } from '../usage'

// 每日用量的两种显示：顶栏里的小药丸，和"开始"按钮旁边的一句说明

const TONES: Record<UsageKind, string> = { analysis: 'bg-pop-blue', chat: 'bg-pop-pink' }

// 顶栏：今天两种次数各还剩多少。数字变化时弹一下
export function UsagePill() {
  const usage = useUsage()
  const reduce = useReducedMotion()
  if (!usage) return null
  const kinds: UsageKind[] = ['analysis', 'chat']
  return (
    <ul
      aria-label="今天的用量"
      title="每天 0 点恢复。读已经生成好的内容不算次数。"
      className="hidden shrink-0 items-center gap-1.5 sm:flex"
    >
      {kinds.map((kind) => {
        const left = Math.max(0, usage[kind].max - usage[kind].used)
        return (
          <li key={kind} className="flex items-center gap-1.5 rounded-full bg-surface py-1 pr-3 pl-1 text-xs font-semibold text-ink">
            <motion.span
              key={left}
              className={`flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 font-display text-xs font-bold text-ink ${
                left === 0 ? 'bg-pop-coral' : TONES[kind]
              }`}
              initial={reduce ? false : { scale: 1.5 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 14 }}
            >
              {left}
            </motion.span>
            <span>
              次{USAGE_NAMES[kind]}
              <span className="sr-only">（今天共 {usage[kind].max} 次）</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// 按钮旁边的一句话：这一下会用掉什么，今天还剩多少
export function UsageNote({ kind, className = '' }: { kind: UsageKind; className?: string }) {
  const left = useUsageLeft(kind)
  if (left === null) return null
  return (
    <span className={`text-sm ${left === 0 ? 'font-semibold text-danger' : 'text-muted'} ${className}`}>
      {left === 0
        ? `今天的${USAGE_NAMES[kind]}次数用完了，明天 0 点恢复`
        : `每次用 1 次${USAGE_NAMES[kind]}，今天还剩 ${left} 次`}
    </span>
  )
}
