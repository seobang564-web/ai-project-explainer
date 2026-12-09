import type { ReactNode } from 'react'

// 讲解文字里的"重点"：函数名、变量名、文件名、接口路径这些英文词，自动套上一个浅色小标签，
// 这样一大段中文里哪些是代码里真实存在的名字，一眼就能看出来。只改显示，不改文字内容。
const TERM = /[A-Za-z_$@/][A-Za-z0-9_$]*(?:[./:-][A-Za-z0-9_$]+)*(?:\(\))?/g

function isTerm(word: string): boolean {
  if (!/[A-Za-z]/.test(word)) return false
  return word.length >= 3 || /[._/$@]/.test(word)
}

export function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(TERM)) {
    const word = match[0]
    if (!isTerm(word)) continue
    if (match.index > last) parts.push(text.slice(last, match.index))
    parts.push(
      <code key={match.index} className="rounded-md bg-pop-blue/14 px-1 py-px font-mono text-[0.88em] font-semibold break-words text-ink">
        {word}
      </code>,
    )
    last = match.index + word.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}
