// 今天的用量（分析次数、对话次数）。顶栏和各个"开始"按钮旁边都要显示，所以放在一个全局的小仓库里：
// 谁需要就用 useUsage() 订阅，数字变了会自动更新。
import { useEffect, useSyncExternalStore } from 'react'

export type UsageKind = 'analysis' | 'chat'

export interface Usage {
  day: string
  resetAt: string
  analysis: { used: number; max: number }
  chat: { used: number; max: number }
}

let current: Usage | null = null
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null

async function load(): Promise<void> {
  const token = localStorage.getItem('token') // 和 api.ts 里存登录状态的是同一个键
  if (!token) return
  try {
    const res = await fetch('/api/usage', { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return
    current = ((await res.json()) as { usage: Usage }).usage
    listeners.forEach((notify) => notify())
  } catch {
    // 断网时保留上一次的数字
  }
}

// 重新查一次用量。短时间内调用多次只会发一个请求
export function refreshUsage(): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void load()
  }, 150)
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

// 今天的用量；还没查到时是 null
export function useUsage(): Usage | null {
  const usage = useSyncExternalStore(subscribe, () => current)
  useEffect(() => {
    refreshUsage()
    // 切回这个标签页时再查一次（后台生成失败会把次数退回来，别的标签页也可能用掉次数）
    const onFocus = () => refreshUsage()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])
  return usage
}

// 某一种次数今天还剩多少；还没查到时是 null
export function useUsageLeft(kind: UsageKind): number | null {
  const usage = useUsage()
  return usage ? Math.max(0, usage[kind].max - usage[kind].used) : null
}

export const USAGE_NAMES: Record<UsageKind, string> = { analysis: '分析', chat: '对话' }
