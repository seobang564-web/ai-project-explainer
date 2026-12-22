import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useHighlightedLines } from '../highlight'

export interface LineRange {
  start: number
  end: number
}

interface Props {
  path: string
  lines: string[]
  // 当前选中的行；没选时为 null
  selection: LineRange | null
  onSelect: (range: LineRange) => void
  // 让代码滚到某一行。nonce 每次加一，这样连续两次滚到同一行也会生效
  reveal: { line: number; nonce: number } | null
}

const PAGE = 2000 // 很长的文件先显示这么多行，点按钮再多显示一批
const HIGHLIGHT_MAX_LINES = 3000 // 再长的文件就不上色了，免得浏览器卡

// 选中行的底色：点缀黄和白色混在一起。必须是不透明的颜色，因为行号那一列是"粘"在左边的，要盖住滚过去的代码
const SELECTED_BG = 'color-mix(in srgb, var(--color-pop-yellow) 38%, white)'

// 整个文件的代码，带行号和高亮，可以选中几行：
//   - 点行号选一行，按住 Shift 再点另一行选一段
//   - 或者像平时选文字那样，用鼠标在代码上拖
// 代码内容来自学生上传的原文件。
export function CodeViewer({ path, lines, selection, onSelect, reveal }: Props) {
  const tokens = useHighlightedLines(path, lines, lines.length <= HIGHLIGHT_MAX_LINES)
  const [extra, setExtra] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const anchor = useRef<number | null>(null) // Shift 点击时，从哪一行开始算
  const digits = String(lines.length).length

  // 要滚到的那一行如果还没显示出来，把显示范围扩大到包含它
  const needed = Math.max(reveal?.line ?? 0, selection?.end ?? 0)
  const visible = Math.min(lines.length, Math.max(PAGE + extra, needed))

  useEffect(() => {
    if (!reveal) return
    const box = scroller.current
    const row = box?.querySelector<HTMLElement>(`tr[data-line="${reveal.line}"]`)
    if (!box || !row) return
    // 只滚这个代码框，不动整个页面；目标行上面留出几行
    box.scrollTo({ top: Math.max(0, row.offsetTop - 72) })
  }, [reveal])

  const clickLine = (line: number, e: MouseEvent) => {
    // 按住 Shift 点击时浏览器可能顺手选中一片文字，清掉它，以行号为准
    window.getSelection()?.removeAllRanges()
    if (e.shiftKey && anchor.current !== null) {
      onSelect({ start: Math.min(anchor.current, line), end: Math.max(anchor.current, line) })
    } else {
      anchor.current = line
      onSelect({ start: line, end: line })
    }
  }

  // 用鼠标拖着选中了一段文字：看它从哪一行到哪一行
  const onMouseUp = () => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !scroller.current) return
    const lineOf = (node: Node | null): number | null => {
      const el = node instanceof Element ? node : (node?.parentElement ?? null)
      const row = el?.closest('tr[data-line]')
      if (!row || !scroller.current?.contains(row)) return null
      return Number(row.getAttribute('data-line'))
    }
    const a = lineOf(sel.anchorNode)
    const b = lineOf(sel.focusNode)
    if (a === null || b === null) return
    anchor.current = Math.min(a, b)
    onSelect({ start: Math.min(a, b), end: Math.max(a, b) })
  }

  return (
    <div className="overflow-hidden rounded-card border border-line-strong/50 bg-paper">
      {/* 顶栏：三个彩色圆点、文件名、现在选中了哪几行 */}
      <div className="flex items-center gap-3 border-b border-line bg-surface px-5 py-2.5">
        <span aria-hidden="true" className="flex shrink-0 gap-1.5">
          <span className="size-3 rounded-full bg-pop-coral" />
          <span className="size-3 rounded-full bg-pop-yellow" />
          <span className="size-3 rounded-full bg-pop-green" />
        </span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-ink">{path}</span>
        {selection ? (
          <span className="shrink-0 rounded-full bg-pop-yellow px-3 py-0.5 text-xs font-bold text-ink">
            已选中 {selection.start === selection.end ? `第 ${selection.start} 行` : `第 ${selection.start}–${selection.end} 行`}
          </span>
        ) : (
          <span className="hidden shrink-0 text-xs text-muted sm:inline">点行号开始选</span>
        )}
      </div>
      {/* 代码比框宽或太长时在框里滚动；tabIndex 让键盘也能滚 */}
      <div
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-label={`${path} 的代码，共 ${lines.length} 行`}
        onMouseUp={onMouseUp}
        className="relative max-h-[60vh] overflow-auto py-3 font-mono text-[13px] leading-6"
      >
        <table className="min-w-full border-separate border-spacing-0">
          <tbody>
            {lines.slice(0, visible).map((line, i) => {
              const n = i + 1
              const selected = selection !== null && n >= selection.start && n <= selection.end
              const bg = selected ? SELECTED_BG : undefined
              return (
                <tr key={n} data-line={n}>
                  <td className="sticky left-0 bg-paper p-0 text-right select-none" style={{ background: bg }}>
                    {/* 行号是给鼠标点的；键盘和读屏用下面的"从第几行到第几行"输入框来选 */}
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      onClick={(e) => clickLine(n, e)}
                      className={`block w-full cursor-pointer pr-4 pl-5 text-right hover:text-ink ${selected ? 'font-bold text-ink' : 'text-muted'}`}
                      style={{ minWidth: `${digits + 4}ch` }}
                    >
                      {n}
                    </button>
                  </td>
                  <td className="w-full pr-5 whitespace-pre text-ink" style={{ background: bg }}>
                    {tokens
                      ? tokens[i]!.map((t, k) => (
                          <span key={k} style={t.color ? { color: t.color } : undefined}>
                            {t.content}
                          </span>
                        ))
                      : line}
                    {line === '' && '​'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {visible < lines.length && (
          <div className="sticky left-0 px-5 pt-3 font-sans">
            <button
              type="button"
              onClick={() => setExtra(visible)}
              className="rounded-full bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-strong"
            >
              这个文件很长，已显示前 {visible} 行，再显示 {Math.min(PAGE, lines.length - visible)} 行
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
