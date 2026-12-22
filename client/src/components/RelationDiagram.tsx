import { useState, type KeyboardEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import type { FileLink, GuideFile } from '../api'

// 文件关系图：正在看的文件在中间，左边是"谁用到了它"，右边是"它用到了谁"。
// 箭头的方向是"用到"的方向。点旁边的文件可以直接跳过去。
// 宽屏画成一幅图；窄屏图会缩得太小看不清，所以改成两组可以点的标签，信息是一样的。

const MAX_PER_SIDE = 10 // 每边最多先画这么多个，更多的点"还有 N 个"展开

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

function dirName(path: string): string {
  const i = path.lastIndexOf('/')
  return i === -1 ? '项目根目录' : path.slice(0, i)
}

// 太长的文字截掉一头：文件名保留开头，目录保留结尾（结尾离文件更近，更有用）
function clip(text: string, max: number, keep: 'start' | 'end'): string {
  if (text.length <= max) return text
  return keep === 'start' ? `${text.slice(0, max - 1)}…` : `…${text.slice(text.length - max + 1)}`
}

function describe(link: FileLink, side: 'usedBy' | 'uses'): string {
  if (link.source === 'ai') return 'AI 根据文件内容推测的联系，没有对应的 import 语句'
  if (link.line === null) return ''
  return side === 'uses' ? `在本文件第 ${link.line} 行引入` : `它在自己的第 ${link.line} 行引入了本文件`
}

interface Props {
  file: GuideFile
  onOpen: (fileId: string) => void
}

export function RelationDiagram({ file, onOpen }: Props) {
  const [showAll, setShowAll] = useState(false)
  const hasAny = file.usedBy.length > 0 || file.uses.length > 0
  if (!hasAny) {
    return (
      <p className="rounded-field border border-dashed border-line-strong p-4 text-sm text-muted">
        没有发现它和项目里其他文件的引用关系。它可能是配置文件、说明文档，或者是由工具直接读取的文件。
      </p>
    )
  }
  return (
    <>
      <div className="hidden lg:block">
        <Diagram file={file} onOpen={onOpen} showAll={showAll} onShowAll={() => setShowAll(true)} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:hidden">
        <LinkList title="谁用到了它" empty="没有别的文件用到它" links={file.usedBy} side="usedBy" onOpen={onOpen} />
        <LinkList title="它用到了谁" empty="它没有用到项目里的其他文件" links={file.uses} side="uses" onOpen={onOpen} />
      </div>
    </>
  )
}

// ---------- 窄屏：两组标签 ----------

function LinkList({
  title,
  empty,
  links,
  side,
  onOpen,
}: {
  title: string
  empty: string
  links: FileLink[]
  side: 'usedBy' | 'uses'
  onOpen: (fileId: string) => void
}) {
  const color = side === 'usedBy' ? 'bg-pop-blue/25' : 'bg-pop-green/30'
  return (
    <div>
      <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <span className={`size-3 rounded-full ${side === 'usedBy' ? 'bg-pop-blue' : 'bg-pop-green'}`} />
        {title}
        <span className="font-normal text-muted">{links.length} 个</span>
      </h4>
      {links.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {links.map((link) => (
            <li key={link.fileId}>
              <button
                type="button"
                onClick={() => onOpen(link.fileId)}
                className={`w-full rounded-field px-3 py-2 text-left ${color} ${link.source === 'ai' ? 'border border-dashed border-line-strong' : ''}`}
              >
                <span className="block font-mono text-sm font-semibold break-all text-ink">{baseName(link.path)}</span>
                <span className="block text-xs break-all text-muted">
                  {dirName(link.path)}
                  {describe(link, side) && ` · ${describe(link, side)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------- 宽屏：一幅图 ----------

const W = 820
const SIDE_W = 230
const CENTER_W = 200
const NODE_H = 46
const GAP = 10
const TOP = 30 // 给上面的小标题留的高度
const CENTER_X = (W - CENTER_W) / 2
const RIGHT_X = W - SIDE_W

type Slot = { kind: 'link'; link: FileLink } | { kind: 'more'; count: number } | { kind: 'empty'; text: string }

function slots(links: FileLink[], showAll: boolean, empty: string): Slot[] {
  if (links.length === 0) return [{ kind: 'empty', text: empty }]
  if (showAll || links.length <= MAX_PER_SIDE) return links.map((link) => ({ kind: 'link', link }))
  const shown = links.slice(0, MAX_PER_SIDE - 1)
  return [...shown.map((link): Slot => ({ kind: 'link', link })), { kind: 'more', count: links.length - shown.length }]
}

function Diagram({
  file,
  onOpen,
  showAll,
  onShowAll,
}: {
  file: GuideFile
  onOpen: (fileId: string) => void
  showAll: boolean
  onShowAll: () => void
}) {
  const reduce = useReducedMotion()
  const left = slots(file.usedBy, showAll, '没有别的文件用到它')
  const right = slots(file.uses, showAll, '它没有用到其他文件')
  const rows = Math.max(left.length, right.length)
  const bodyH = rows * NODE_H + (rows - 1) * GAP
  const H = TOP + Math.max(bodyH, 76) + 6
  const centerY = TOP + Math.max(bodyH, 76) / 2
  // 每一边在竖直方向上居中摆放
  const yOf = (count: number, i: number) => centerY - (count * NODE_H + (count - 1) * GAP) / 2 + i * (NODE_H + GAP)

  const onKey = (e: KeyboardEvent, action: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      action()
    }
  }

  const renderSide = (list: Slot[], side: 'usedBy' | 'uses') => {
    const x = side === 'usedBy' ? 0 : RIGHT_X
    const color = side === 'usedBy' ? 'var(--color-pop-blue)' : 'var(--color-pop-green)'
    return list.map((slot, i) => {
      const y = yOf(list.length, i)
      const mid = y + NODE_H / 2
      // 连线：左边的文件 → 中间；中间 → 右边的文件
      const path =
        side === 'usedBy'
          ? `M ${SIDE_W} ${mid} C ${SIDE_W + 45} ${mid}, ${CENTER_X - 56} ${centerY}, ${CENTER_X - 14} ${centerY}`
          : `M ${CENTER_X + CENTER_W + 6} ${centerY} C ${CENTER_X + CENTER_W + 45} ${centerY}, ${RIGHT_X - 50} ${mid}, ${RIGHT_X - 8} ${mid}`
      const delay = reduce ? 0 : 0.12 + i * 0.05
      const key = slot.kind === 'link' ? slot.link.fileId : slot.kind

      if (slot.kind === 'empty') {
        return (
          <g key={key}>
            <rect x={x} y={y} width={SIDE_W} height={NODE_H} rx={14} fill="none" stroke="var(--color-line-strong)" strokeDasharray="5 5" />
            <text x={x + SIDE_W / 2} y={mid + 4} textAnchor="middle" fontSize={12} fill="var(--color-muted)">
              {slot.text}
            </text>
          </g>
        )
      }

      const isLink = slot.kind === 'link'
      const ai = isLink && slot.link.source === 'ai'
      const action = isLink ? () => onOpen(slot.link.fileId) : onShowAll
      const label = isLink
        ? `${side === 'usedBy' ? '用到了它的文件' : '它用到的文件'}：${slot.link.path}。${describe(slot.link, side)}。点击打开`
        : `还有 ${slot.count} 个文件，点击全部显示`
      return (
        <g key={key}>
          {isLink && (
            <motion.path
              d={path}
              fill="none"
              stroke={color}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeDasharray={ai ? '5 5' : undefined}
              markerEnd={`url(#relation-arrow-${side})`}
              initial={reduce ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: ai ? 0.6 : 1 }}
              transition={{ duration: reduce ? 0 : 0.45, delay, ease: 'easeOut' }}
            />
          )}
          <motion.g
            role="button"
            tabIndex={0}
            aria-label={label}
            onClick={action}
            onKeyDown={(e) => onKey(e, action)}
            className="cursor-pointer outline-offset-2"
            initial={reduce ? false : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            whileHover={reduce ? undefined : { scale: 1.04 }}
            whileTap={reduce ? undefined : { scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22, delay }}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          >
            <title>{isLink ? `${slot.link.path}${describe(slot.link, side) ? `\n${describe(slot.link, side)}` : ''}` : label}</title>
            <rect
              x={x}
              y={y}
              width={SIDE_W}
              height={NODE_H}
              rx={14}
              fill={isLink ? color : 'var(--color-surface)'}
              fillOpacity={isLink ? 0.3 : 1}
              stroke={isLink ? color : 'var(--color-line-strong)'}
              strokeWidth={1.5}
              strokeDasharray={ai ? '5 4' : undefined}
            />
            {isLink ? (
              <>
                <text x={x + 14} y={y + 20} fontSize={13} fontWeight={700} fill="var(--color-ink)" fontFamily="var(--font-mono)">
                  {clip(baseName(slot.link.path), 25, 'start')}
                </text>
                <text x={x + 14} y={y + 36} fontSize={11} fill="var(--color-muted)">
                  {clip(ai ? `AI 推测 · ${dirName(slot.link.path)}` : dirName(slot.link.path), 32, 'end')}
                </text>
              </>
            ) : (
              <text x={x + SIDE_W / 2} y={mid + 4} textAnchor="middle" fontSize={13} fontWeight={600} fill="var(--color-ink)">
                还有 {slot.count} 个，点这里全部显示
              </text>
            )}
          </motion.g>
        </g>
      )
    })
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label={`${file.path} 和其他文件的引用关系图`}>
      <defs>
        {/* 箭头和连线同色：蓝色是"谁用到了它"，绿色是"它用到了谁" */}
        <marker id="relation-arrow-usedBy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-pop-blue)" />
        </marker>
        <marker id="relation-arrow-uses" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-pop-green)" />
        </marker>
      </defs>

      <text x={0} y={16} fontSize={13} fontWeight={700} fill="var(--color-ink)">
        谁用到了它
        <tspan fontWeight={400} fill="var(--color-muted)">{`  ${file.usedBy.length} 个`}</tspan>
      </text>
      <text x={RIGHT_X} y={16} fontSize={13} fontWeight={700} fill="var(--color-ink)">
        它用到了谁
        <tspan fontWeight={400} fill="var(--color-muted)">{`  ${file.uses.length} 个`}</tspan>
      </text>

      {renderSide(left, 'usedBy')}
      {renderSide(right, 'uses')}

      {/* 中间：正在看的文件 */}
      <motion.g
        initial={reduce ? false : { opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 20 }}
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      >
        {/* 黄色的底垫让中间这个文件更跳 */}
        <rect x={CENTER_X - 6} y={centerY - 36} width={CENTER_W + 12} height={72} rx={24} fill="var(--color-pop-yellow)" />
        <rect x={CENTER_X} y={centerY - 30} width={CENTER_W} height={60} rx={18} fill="var(--color-ink)" />
        <text x={W / 2} y={centerY - 3} textAnchor="middle" fontSize={14} fontWeight={700} fill="var(--color-paper)" fontFamily="var(--font-mono)">
          {clip(baseName(file.path), 22, 'start')}
        </text>
        <text x={W / 2} y={centerY + 15} textAnchor="middle" fontSize={11} fill="var(--color-paper)" fillOpacity={0.75}>
          正在看的文件
        </text>
      </motion.g>
    </svg>
  )
}
