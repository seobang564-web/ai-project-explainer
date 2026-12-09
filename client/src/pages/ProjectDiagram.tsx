import { useEffect, useState, type ReactNode } from 'react'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'

// 登录 / 注册页右侧的图解："一个项目是怎么被讲明白的"。
// 一整幅 SVG 信息图（文字是真实文本），纯装饰、不接任何数据，对读屏隐藏。
// 画布坐标 600 × 720，随容器宽度等比缩放。

type NodeId = 'page' | 'api' | 'auth' | 'db'

const NODES: { id: NodeId; x: number; y: number; label: string; fill: string; icon: ReactNode }[] = [
  {
    id: 'page',
    x: 150,
    y: 190,
    label: '页面',
    fill: 'var(--color-pop-blue)',
    icon: (
      <g fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <rect x="-17" y="-14" width="34" height="28" rx="6" />
        <path d="M-17 -5h34" />
        <path d="M-9 5h12" />
      </g>
    ),
  },
  {
    id: 'api',
    x: 450,
    y: 190,
    label: '接口',
    fill: 'var(--color-pop-coral)',
    icon: (
      <g fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-16 -6h28l-7 -7M16 6h-28l7 7" />
      </g>
    ),
  },
  {
    id: 'auth',
    x: 450,
    y: 450,
    label: '登录校验',
    fill: 'var(--color-pop-yellow)',
    icon: (
      <g fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M0 -17l14 5v8c0 9-6 15-14 19c-8-4-14-10-14-19v-8z" />
        <path d="M-6 0l4.5 4.5 8-8.5" />
      </g>
    ),
  },
  {
    id: 'db',
    x: 150,
    y: 450,
    label: '数据库',
    fill: 'var(--color-pop-green)',
    icon: (
      <g fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round">
        <ellipse cx="0" cy="-10" rx="14" ry="5.5" />
        <path d="M-14 -10v20c0 3 6 5.5 14 5.5s14-2.5 14-5.5v-20M-14 0c0 3 6 5.5 14 5.5s14-2.5 14-5.5" />
      </g>
    ),
  },
]

// 三条图解批注：挂在节点旁边的白底气泡
const NOTES: { id: NodeId; x: number; y: number; w: number; text: string; leader: [number, number, number, number] }[] = [
  { id: 'page', x: 40, y: 58, w: 228, text: '点一下登录，请求从这里出发', leader: [150, 110, 150, 134] },
  { id: 'auth', x: 372, y: 530, w: 156, text: '密码在这里被比对', leader: [450, 506, 450, 530] },
  { id: 'db', x: 72, y: 530, w: 156, text: '账号信息存在这里', leader: [150, 506, 150, 530] },
]

const NODE_W = 140
const NODE_H = 112
const spring = (delay: number) => ({ type: 'spring' as const, stiffness: 320, damping: 16, delay })

export function ProjectDiagram() {
  const reduce = useReducedMotion() ?? false
  const [active, setActive] = useState(0) // 轮流点亮第几条批注对应的节点

  useEffect(() => {
    if (reduce) return
    const id = window.setInterval(() => setActive((a) => (a + 1) % NOTES.length), 2600)
    return () => window.clearInterval(id)
  }, [reduce])
  const activeId = reduce ? null : NOTES[active].id

  // 鼠标视差：背景点阵走得少，主图走得多
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 60, damping: 18 })
  const sy = useSpring(my, { stiffness: 60, damping: 18 })
  const fgX = useTransform(sx, (v) => v * 16)
  const fgY = useTransform(sy, (v) => v * 16)
  const bgX = useTransform(sx, (v) => v * -6)
  const bgY = useTransform(sy, (v) => v * -6)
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
    <svg
      aria-hidden="true"
      viewBox="0 0 600 720"
      className="h-auto w-full max-w-[36rem] select-none overflow-visible font-display"
    >
      <defs>
        <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.6" fill="var(--color-line-strong)" fillOpacity="0.35" />
        </pattern>
        {/* 点阵从中间向四周淡出，避免出现生硬的矩形边缘 */}
        <radialGradient id="dots-fade">
          <stop offset="55%" stopColor="#fff" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="dots-mask">
          <rect x="-20" y="-20" width="640" height="760" fill="url(#dots-fade)" />
        </mask>
      </defs>

      {/* 很淡的点阵背景 */}
      <motion.rect x="-20" y="-20" width="640" height="760" fill="url(#dots)" mask="url(#dots-mask)" style={reduce ? undefined : { x: bgX, y: bgY }} />

      <motion.g style={reduce ? undefined : { x: fgX, y: fgY }}>
        {/* "讲解 + 验证" 标签 */}
        <motion.g
          initial={reduce ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring(0.1)}
        >
          <rect x="372" y="62" width="156" height="40" rx="20" fill="var(--color-ink)" />
          <text x="450" y="88" textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff">
            讲解 + 验证
          </text>
        </motion.g>

        {/* AI 讲解与四个节点之间的虚线 */}
        {NODES.map((n, i) => (
          <motion.line
            key={n.id}
            x1="300"
            y1="320"
            x2={n.x}
            y2={n.y}
            stroke="var(--color-line-strong)"
            strokeWidth="2"
            strokeDasharray="4 8"
            strokeLinecap="round"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 0.8 }}
            transition={{ duration: 0.4, delay: 1.5 + i * 0.08 }}
          />
        ))}

        {/* 数据流主线：页面 → 接口 → 登录校验 → 数据库 → 回到页面 */}
        <motion.path
          d="M150 190 H450 V450 H150 Z"
          fill="none"
          stroke="var(--color-ink)"
          strokeWidth="6"
          strokeLinejoin="round"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.3, delay: 0.7, ease: 'easeInOut' }}
        />
        {/* 方向小箭头 */}
        {[
          'M290 180l14 10-14 10',
          'M440 310l10 14 10-14',
          'M310 440l-14 10 14 10',
          'M140 330l10-14 10 14',
        ].map((d, i) => (
          <motion.path
            key={d}
            d={d}
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, delay: 1.2 + i * 0.15 }}
          />
        ))}

        {/* 沿线循环流动的小圆点：一次请求走完一圈 */}
        {!reduce && (
          <motion.circle
            r="11"
            fill="var(--color-pop-yellow)"
            stroke="var(--color-ink)"
            strokeWidth="4"
            initial={{ cx: 150, cy: 190, opacity: 0 }}
            animate={{ cx: [150, 450, 450, 150, 150], cy: [190, 190, 450, 450, 190], opacity: 1 }}
            transition={{
              cx: { duration: 5, repeat: Infinity, ease: 'linear', delay: 2 },
              cy: { duration: 5, repeat: Infinity, ease: 'linear', delay: 2 },
              opacity: { duration: 0.3, delay: 2 },
            }}
          />
        )}

        {/* 四个大节点 */}
        {NODES.map((n, i) => (
          <motion.g
            key={n.id}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            initial={reduce ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={spring(0.2 + i * 0.1)}
          >
           <motion.g
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            animate={{ scale: activeId === n.id ? 1.08 : 1 }}
            whileHover={reduce ? undefined : { scale: 1.12, y: -6 }}
            transition={spring(0)}
           >
            <rect
              x={n.x - NODE_W / 2}
              y={n.y - NODE_H / 2}
              width={NODE_W}
              height={NODE_H}
              rx="30"
              fill={n.fill}
              stroke="var(--color-ink)"
              strokeWidth={activeId === n.id ? 4 : 0}
            />
            <g transform={`translate(${n.x} ${n.y - 16})`}>{n.icon}</g>
            <text x={n.x} y={n.y + 34} textAnchor="middle" fontSize="19" fontWeight="800" fill="var(--color-ink)">
              {n.label}
            </text>
           </motion.g>
          </motion.g>
        ))}

        {/* 中心：AI 讲解 */}
        <motion.g
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          initial={reduce ? false : { scale: 0, rotate: -20 }}
          animate={{ scale: 1, rotate: 0 }}
          whileHover={reduce ? undefined : { scale: 1.1, rotate: -4 }}
          transition={spring(0.65)}
        >
          <rect x="225" y="276" width="150" height="88" rx="44" fill="var(--color-ink)" />
          <path
            d="M262 305c1.2 7 5 10.8 12 12-7 1.2-10.8 5-12 12-1.2-7-5-10.8-12-12 7-1.2 10.8-5 12-12z"
            fill="var(--color-pop-yellow)"
          />
          <text x="318" y="327" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff">
            AI 讲解
          </text>
        </motion.g>

        {/* 图解批注 */}
        {NOTES.map((note, i) => {
          const on = activeId === note.id
          return (
            <motion.g
              key={note.id}
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
              initial={reduce ? false : { scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={spring(2 + i * 0.2)}
            >
             <motion.g
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
              animate={{ scale: on ? 1.06 : 1 }}
              transition={spring(0)}
             >
              <line
                x1={note.leader[0]}
                y1={note.leader[1]}
                x2={note.leader[2]}
                y2={note.leader[3]}
                stroke="var(--color-ink)"
                strokeWidth="2"
                strokeDasharray="3 5"
                strokeLinecap="round"
              />
              <rect
                x={note.x}
                y={note.y}
                width={note.w}
                height="52"
                rx="18"
                fill="var(--color-paper)"
                stroke={on ? 'var(--color-ink)' : 'var(--color-line-strong)'}
                strokeWidth={on ? 2.5 : 1.5}
              />
              <text x={note.x + note.w / 2} y={note.y + 32} textAnchor="middle" fontSize="16" fontWeight="600" fill="var(--color-ink)">
                {note.text}
              </text>
             </motion.g>
            </motion.g>
          )
        })}

        {/* 角落：追问气泡 + 掌握度圆环（体量小，呼应"验证理解"） */}
        <motion.g
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring(2.6)}
        >
          <rect x="40" y="622" width="300" height="58" rx="22" fill="var(--color-surface)" />
          <path d="M64 680l-6 16 20-16z" fill="var(--color-surface)" />
          <rect x="56" y="637" width="48" height="28" rx="14" fill="var(--color-pop-coral)" />
          <text x="80" y="657" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--color-ink)">
            追问
          </text>
          <text x="116" y="657" fontSize="16" fontWeight="600" fill="var(--color-ink)">
            为什么不存明文密码？
          </text>
        </motion.g>
        <motion.g
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring(2.8)}
        >
          <circle cx="420" cy="651" r="26" fill="none" stroke="var(--color-surface-strong)" strokeWidth="9" />
          <motion.circle
            cx="420"
            cy="651"
            r="26"
            fill="none"
            stroke="var(--color-pop-green)"
            strokeWidth="9"
            strokeLinecap="round"
            transform="rotate(-90 420 651)"
            initial={{ pathLength: reduce ? 0.67 : 0 }}
            animate={{ pathLength: 0.67 }}
            transition={{ duration: 0.9, delay: 3, ease: 'easeOut' }}
          />
          <text x="420" y="657" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--color-ink)">
            2/3
          </text>
          <text x="460" y="646" fontSize="15" fontWeight="700" fill="var(--color-ink)">
            掌握度
          </text>
          <text x="460" y="666" fontSize="13" fontWeight="500" fill="var(--color-muted)">
            懂了 2 个模块
          </text>
        </motion.g>
      </motion.g>
    </svg>
  )
}
