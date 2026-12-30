// 整个应用共用的两件小事，放在一个全局的小仓库里，谁需要就订阅：
// 1. 现在打开的是哪个弹窗（新手引导 / 设置）——顶栏、首页都能打开它们；
// 2. API key 填没填——顶栏的小圆点、首页的提醒、引导和设置里的表单都要显示。
import { useEffect, useSyncExternalStore } from 'react'
import { getSettings, type ApiKeyStatus } from './api'

export type DialogName = 'guide' | 'settings'

let dialog: DialogName | null = null
let apiKey: ApiKeyStatus | null = null // 还没查到时是 null
let loading = false
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// ---------- 弹窗 ----------

export function openDialog(name: DialogName): void {
  dialog = name
  notify()
}

export function closeDialog(): void {
  if (dialog === 'guide') markGuideSeen()
  dialog = null
  notify()
}

// 登录失效时用：把开着的弹窗收起来（不算"看过引导"），免得重新登录后它还开着
export function dismissDialog(): void {
  dialog = null
  notify()
}

export function useDialog(): DialogName | null {
  return useSyncExternalStore(subscribe, () => dialog)
}

// ---------- 新手引导看没看过 ----------

// 只记在这个浏览器里：换一个浏览器第一次打开时会再出现一次
const GUIDE_SEEN_KEY = 'guide-seen'

export function guideSeen(): boolean {
  try {
    return localStorage.getItem(GUIDE_SEEN_KEY) === '1'
  } catch {
    return true // 浏览器不让用本地存储时，就不自动弹了，免得每次都弹
  }
}

function markGuideSeen(): void {
  try {
    localStorage.setItem(GUIDE_SEEN_KEY, '1')
  } catch {
    // 存不了就算了
  }
}

// ---------- API key 的状态 ----------

export function setApiKeyStatus(status: ApiKeyStatus): void {
  apiKey = status
  notify()
}

export function refreshApiKeyStatus(): void {
  if (loading) return
  loading = true
  getSettings()
    .then((data) => setApiKeyStatus(data.apiKey))
    .catch(() => undefined) // 后端没开时保持"还没查到"，不乱显示"没填"
    .finally(() => {
      loading = false
    })
}

// 换了登录的人（或者退出了）：忘掉上一个人的状态，下次用到时重新查
export function resetApiKeyStatus(): void {
  apiKey = null
  notify()
}

// API key 的状态；还没查到时是 null
export function useApiKeyStatus(): ApiKeyStatus | null {
  const status = useSyncExternalStore(subscribe, () => apiKey)
  useEffect(() => {
    if (status === null) refreshApiKeyStatus()
  }, [status])
  return status
}
