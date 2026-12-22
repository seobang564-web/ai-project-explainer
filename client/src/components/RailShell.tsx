import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FloatingShapes, type ShapeSpec } from './FloatingShapes'

// 侧栏的外壳：吸在屏幕顶上跟着滚动，内容下面剩多少空地就放多少漂浮图形。
// 屏幕太矮、内容一屏放不下时，改成"滚到露出底部再吸住"，保证最下面那张卡也看得到。
const GAP = 24 // 离屏幕上下边的距离

export function RailShell({ children, shapes }: { children: ReactNode; shapes: ShapeSpec[] }) {
  const content = useRef<HTMLDivElement>(null)
  // fits：内容一屏放得下；top：吸住时离屏幕顶部多远
  const [fit, setFit] = useState({ fits: true, top: GAP })

  useLayoutEffect(() => {
    const el = content.current
    if (!el) return
    const update = () => {
      const fits = el.offsetHeight + GAP * 2 <= window.innerHeight
      const top = fits ? GAP : window.innerHeight - el.offsetHeight - GAP
      setFit((prev) => (prev.fits === fits && prev.top === top ? prev : { fits, top }))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  return (
    <div className="sticky mt-8 flex flex-col" style={{ top: fit.top, height: fit.fits ? `calc(100dvh - ${GAP}px)` : undefined }}>
      <div ref={content}>{children}</div>
      {fit.fits && (
        <div className="relative min-h-0 flex-1">
          <FloatingShapes shapes={shapes} baseDelay={0.9} />
        </div>
      )}
    </div>
  )
}

// 最外侧的漂浮图形（特别宽的屏幕才有）
const EDGE_SHAPES: ShapeSpec[] = [
  { kind: 'sparkle', top: '16%', left: '26px', size: 34, depth: 1.2 },
  { kind: 'dot', top: '44%', left: '44px', size: 22, depth: 0.8 },
  { kind: 'brackets', top: '72%', left: '22px', size: 44, depth: 0.6, rotate: -8 },
  { kind: 'ring', top: '22%', left: 'calc(100% - 66px)', size: 36, depth: 0.9 },
  { kind: 'check', top: '52%', left: 'calc(100% - 58px)', size: 30, depth: 1.1 },
  { kind: 'folder', top: '80%', left: 'calc(100% - 72px)', size: 44, depth: 0.6, rotate: 8 },
]

// 固定在屏幕左右两条边上，不跟着页面滚动
export function EdgeShapes() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 hidden min-[1920px]:block">
      <FloatingShapes shapes={EDGE_SHAPES} baseDelay={1.2} />
    </div>
  )
}
