// 侧栏卡片共用的动效：弹簧参数、依次弹出的编排、跟着鼠标倾斜。
// 项目详情页的侧栏（ProjectRails）和各功能页的说明侧栏（FeatureFrame）都用这一份。
import type { PointerEvent } from 'react'
import { useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform, type Variants } from 'motion/react'

export const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const
export const soft = { type: 'spring', stiffness: 260, damping: 22 } as const

// 一栏里的几块内容依次弹出来
export const railVariants: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.1, delayChildren: 0.2 } } }
export const cardVariants: Variants = {
  hidden: { opacity: 0, y: 32, scale: 0.92, rotate: -1.5 },
  show: { opacity: 1, y: 0, scale: 1, rotate: 0, transition: { type: 'spring', stiffness: 300, damping: 20 } },
}

// 卡片跟着鼠标轻轻倾斜，像一张拿在手里的卡。glare 是跟着鼠标走的一小片高光
export function useTilt(max = 7) {
  const reduce = useReducedMotion()
  const px = useMotionValue(0.5)
  const py = useMotionValue(0.5)
  const spring = { stiffness: 220, damping: 18 }
  const rotateX = useSpring(useTransform(py, [0, 1], [max, -max]), spring)
  const rotateY = useSpring(useTransform(px, [0, 1], [-max, max]), spring)
  const gx = useTransform(px, (v) => v * 100)
  const gy = useTransform(py, (v) => v * 100)
  const glare = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, rgb(255 255 255 / 0.55), transparent 55%)`
  return {
    glare,
    style: reduce ? {} : { rotateX, rotateY, transformPerspective: 900 },
    handlers: {
      onPointerMove(e: PointerEvent<HTMLElement>) {
        if (reduce || e.pointerType !== 'mouse') return
        const box = e.currentTarget.getBoundingClientRect()
        px.set((e.clientX - box.left) / box.width)
        py.set((e.clientY - box.top) / box.height)
      },
      onPointerLeave() {
        px.set(0.5)
        py.set(0.5)
      },
    },
  }
}
