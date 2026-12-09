import { useEffect } from 'react'
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react'
import { SHAPES, type ShapeKind } from './Shapes'

export interface ShapeSpec {
  kind: ShapeKind
  top: string // 相对容器的位置，如 '12%'
  left: string
  size: number // px
  depth: number // 视差强度，越大跟鼠标走得越多
  rotate?: number // 初始旋转角度
  mobile?: boolean // 窄屏（<640px）是否显示
  show?: string // 自定义显示断点（Tailwind 类），优先于 mobile
}

// 漂浮的小图形：依次弹出 → 缓慢上下浮动并轻微旋转 → 随鼠标轻微视差。
// 全部 aria-hidden 且不响应鼠标事件，不会挡住表单。
export function FloatingShapes({ shapes, baseDelay = 0.2 }: { shapes: ShapeSpec[]; baseDelay?: number }) {
  const reduce = useReducedMotion() ?? false
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 60, damping: 18 })
  const sy = useSpring(my, { stiffness: 60, damping: 18 })

  useEffect(() => {
    if (reduce) return
    function onMove(e: PointerEvent) {
      mx.set(e.clientX / window.innerWidth - 0.5)
      my.set(e.clientY / window.innerHeight - 0.5)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [reduce, mx, my])

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {shapes.map((s, i) => (
        <Shape key={i} spec={s} index={i} sx={sx} sy={sy} reduce={reduce} baseDelay={baseDelay} />
      ))}
    </div>
  )
}

function Shape({
  spec,
  index,
  sx,
  sy,
  reduce,
  baseDelay,
}: {
  spec: ShapeSpec
  index: number
  sx: MotionValue<number>
  sy: MotionValue<number>
  reduce: boolean
  baseDelay: number
}) {
  const x = useTransform(sx, (v) => v * spec.depth * 40)
  const y = useTransform(sy, (v) => v * spec.depth * 40)
  const rot = spec.rotate ?? 0
  // 每个图形的浮动节奏略有不同，避免整齐划一
  const duration = 4.5 + (index % 4) * 0.9

  return (
    <motion.div
      className={`absolute ${spec.show ?? (spec.mobile ? '' : 'hidden sm:block')}`}
      style={{ top: spec.top, left: spec.left, width: spec.size, height: spec.size, x: reduce ? 0 : x, y: reduce ? 0 : y }}
    >
      <motion.div
        className="size-full [&>svg]:size-full"
        initial={reduce ? false : { scale: 0, opacity: 0, rotate: rot }}
        animate={
          reduce
            ? { scale: 1, opacity: 1, rotate: rot }
            : { scale: 1, opacity: 1, rotate: [rot, rot + 8, rot], y: [0, -12, 0] }
        }
        transition={{
          scale: { type: 'spring', stiffness: 380, damping: 14, delay: baseDelay + index * 0.07 },
          opacity: { duration: 0.2, delay: baseDelay + index * 0.07 },
          rotate: { duration, repeat: Infinity, ease: 'easeInOut', delay: baseDelay + index * 0.07 },
          y: { duration, repeat: Infinity, ease: 'easeInOut', delay: baseDelay + index * 0.07 },
        }}
      >
        {SHAPES[spec.kind]}
      </motion.div>
    </motion.div>
  )
}
