import { motion, useReducedMotion } from 'motion/react'

interface Props {
  // 按有意义的词组拆开，例如 ['继续', '读懂', '你的项目']
  segments: string[]
  className?: string
  delay?: number
}

// 标题逐词弹入。屏幕阅读器读外层 aria-label 的完整标题，拆开的片段对读屏隐藏。
export function AnimatedTitle({ segments, className = '', delay = 0 }: Props) {
  const reduce = useReducedMotion()
  const full = segments.join('')

  return (
    <h1 aria-label={full} className={className}>
      {segments.map((seg, i) => (
        <motion.span
          key={`${seg}-${i}`}
          aria-hidden="true"
          className="inline-block whitespace-nowrap"
          initial={reduce ? false : { opacity: 0, y: '0.5em', scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 18, delay: delay + i * 0.08 }}
        >
          {seg}
        </motion.span>
      ))}
    </h1>
  )
}
