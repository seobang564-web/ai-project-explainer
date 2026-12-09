import { useHighlightedLines } from '../highlight'

interface Props {
  path: string
  // 第一行在原文件里的行号
  startLine: number
  lines: string[]
}

// 一小段代码：带真实行号，白底浅色高亮。代码内容来自学生上传的原文件。
// 高亮加载好之前（或者这种语言不支持高亮时）先显示不上色的代码，内容是一样的。
export function CodeSnippet({ path, startLine, lines }: Props) {
  const tokens = useHighlightedLines(path, lines)
  const endLine = startLine + lines.length - 1
  const digits = String(endLine).length

  return (
    <figure className="overflow-hidden rounded-card border border-line-strong/50 bg-paper">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line bg-surface px-5 py-3 text-sm">
        <span className="font-mono font-semibold break-all text-ink">{path}</span>
        <span className="shrink-0 text-muted">
          {lines.length === 1 ? `第 ${startLine} 行` : `第 ${startLine}–${endLine} 行`}
        </span>
      </figcaption>
      {/* 代码比卡片宽或太长时在卡片里滚动；tabIndex 让键盘也能滚 */}
      <div
        tabIndex={0}
        role="region"
        aria-label={`${path} 第 ${startLine} 到 ${endLine} 行的代码`}
        className="max-h-[28rem] overflow-auto py-3 font-mono text-[13px] leading-6"
      >
        <table className="border-separate border-spacing-0">
          <tbody>
            {lines.map((line, i) => (
              <tr key={i}>
                <td
                  aria-hidden="true"
                  className="sticky left-0 bg-paper pr-4 pl-5 text-right text-muted select-none"
                  style={{ minWidth: `${digits + 4}ch` }}
                >
                  {startLine + i}
                </td>
                <td className="pr-5 whitespace-pre text-ink">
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
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}
