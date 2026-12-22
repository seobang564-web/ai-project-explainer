// 处理讲解文字的小工具

// "服务器入口：配置中间件、挂载路由……" 这种开头带小标题的说明，把冒号前面那一小段单独拿出来加粗
export function splitLead(text: string): [string | null, string] {
  const i = text.indexOf('：')
  if (i > 0 && i <= 16) return [text.slice(0, i), text.slice(i + 1)]
  return [null, text]
}

// 把一段话按句子切开（句号、问号、感叹号后面断开）
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[。！？])/)
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

// 行号范围的说法：第 12 行 / 第 12–30 行
export function rangeText(start: number, end: number): string {
  return start === end ? `第 ${start} 行` : `第 ${start}–${end} 行`
}
