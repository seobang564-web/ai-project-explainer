// 页面上显示数字和时间的小工具

export function formatNumber(n: number): string {
  return n.toLocaleString('zh-CN')
}

// 大数字缩写：12345 → 1.2 万
export function formatCompact(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, '')} 亿`
  if (n >= 10_000) return `${(n / 10_000).toFixed(1).replace(/\.0$/, '')} 万`
  return formatNumber(n)
}

export function formatDate(iso: string): string {
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  const minute = 60_000
  if (diff < minute) return '刚刚'
  if (diff < 60 * minute) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < 24 * 60 * minute) return `${Math.floor(diff / (60 * minute))} 小时前`
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
}

// 美元金额：不到一美分时说"不到 $0.01"
export function formatUsd(usd: number): string {
  if (usd < 0.01) return '不到 $0.01'
  return `$${usd.toFixed(2)}`
}

// 图解里轮流使用的点缀色
export const POP_COLORS = [
  'var(--color-pop-blue)',
  'var(--color-pop-coral)',
  'var(--color-pop-yellow)',
  'var(--color-pop-green)',
  'var(--color-pop-purple)',
  'var(--color-pop-pink)',
]
