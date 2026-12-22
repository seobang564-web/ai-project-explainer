import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'

// AI 生成类页面（全景图、按功能追踪）共用的几块：主按钮、进度图解、失败卡片

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const

export function PrimaryButton({
  onClick,
  disabled,
  type = 'button',
  children,
}: {
  onClick?: () => void
  disabled?: boolean
  type?: 'button' | 'submit'
  children: ReactNode
}) {
  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.05 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      className="rounded-full bg-ink px-6 py-3 font-semibold text-paper disabled:opacity-60"
    >
      {children}
    </motion.button>
  )
}

export interface ProgressStep {
  key: string
  title: string
  text: string
  // 点亮时圆点的底色，例如 bg-pop-blue
  color: string
  // 这一步这次不需要做（例如代码不多时不用写摘要）
  skipped?: boolean
  // 跟在标题后面的补充信息，例如"1/2"
  extra?: string
}

// 生成进度：几个圆点连成一条线，做完的打勾，正在做的那个会一下一下地跳
export function ProgressSteps({
  heading,
  hint,
  steps,
  active,
}: {
  heading: string
  hint: string
  steps: ProgressStep[]
  // 正在做第几步（从 0 开始）
  active: number
}) {
  const reduce = useReducedMotion()
  return (
    <section aria-label="生成进度" className="mt-10 rounded-card bg-surface p-6 sm:p-8">
      <p role="status" className="font-display text-xl font-bold text-ink">
        {heading}
      </p>
      <p className="mt-1 text-sm text-muted">{hint}</p>

      <ol className="mt-8 grid gap-6 sm:grid-flow-col sm:auto-cols-fr sm:gap-0">
        {steps.map((s, i) => {
          const skipped = s.skipped === true
          const done = i < active && !skipped
          const current = i === active
          const lit = done || current
          return (
            <li key={s.key} className="relative flex items-center gap-4 sm:block">
              {i < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-6 left-12 hidden h-1 w-[calc(100%-3rem)] rounded-full bg-ink/15 sm:block"
                >
                  <motion.span
                    className="block h-full origin-left rounded-full bg-ink"
                    initial={false}
                    animate={{ scaleX: i < active ? 1 : 0 }}
                    transition={{ duration: reduce ? 0 : 0.4, ease: 'easeOut' }}
                  />
                </span>
              )}
              <motion.span
                className={`relative flex size-12 shrink-0 items-center justify-center rounded-full font-display text-lg font-bold ${
                  lit ? `text-ink ${s.color}` : 'bg-paper text-muted'
                }`}
                animate={current && !reduce ? { scale: [1, 1.14, 1] } : { scale: 1 }}
                transition={current && !reduce ? { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } : spring}
              >
                {done ? '✓' : skipped ? '–' : i + 1}
              </motion.span>
              <div className="sm:mt-4 sm:pr-4">
                <p className={`font-display text-lg font-bold ${lit ? 'text-ink' : 'text-muted'}`}>
                  {s.title}
                  {current && s.extra && <span className="ml-2 text-sm font-semibold text-muted">{s.extra}</span>}
                </p>
                <p className="mt-0.5 text-sm text-muted">{s.text}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function FailedCard({
  title = '这次没有生成成功',
  message,
  onRetry,
  starting,
  error,
}: {
  title?: string
  message: string | null
  onRetry: () => void
  starting: boolean
  // 点"重试"本身出错时的提示（例如断网）
  error: string | null
}) {
  return (
    <section className="mt-10 rounded-card bg-danger/8 p-6 sm:p-8">
      <h2 className="text-2xl text-ink">{title}</h2>
      <p role="alert" className="mt-2 font-medium text-danger">
        {message ?? '生成失败，请重试'}
      </p>
      <div className="mt-6">
        <PrimaryButton onClick={onRetry} disabled={starting}>
          {starting ? '正在开始…' : '重试'}
        </PrimaryButton>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </section>
  )
}
