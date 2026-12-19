// 登录状态。和 appState.ts 一样是一个全局的小仓库，谁需要就订阅。
//
// 这份代码有两种运行方式（见 server/src/lib/mode.ts），页面打开时先问后端是哪一种：
//   - 本机模式：不用登录，loginRequired 是 false，直接进首页；
//   - 登录模式：没登录时只能看到登录页和注册页。
// 登录凭证放在浏览器的 cookie 里（HttpOnly，页面里的脚本读不到），所以这里不保存任何凭证，只记"现在是谁"。
import { useSyncExternalStore } from 'react'
import { api, apiHooks } from './api'
import { dismissDialog, resetApiKeyStatus } from './appState'

export interface User {
  id: string
  email: string
}

export interface Session {
  loginRequired: boolean
  user: User | null
}

interface State {
  session: Session | null // 还没问到时是 null
  failed: boolean // 问不到（后端没开、断网）
}

let state: State = { session: null, failed: false }
let loading = false
const listeners = new Set<() => void>()

function set(next: State): void {
  state = next
  apiHooks.hosted = next.session?.loginRequired ?? false
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function loadSession(): void {
  if (loading) return
  loading = true
  set({ session: state.session, failed: false })
  api<Session>('/session')
    .then((session) => set({ session, failed: false }))
    .catch(() => set({ session: null, failed: true }))
    .finally(() => {
      loading = false
    })
}

export function useSession(): State {
  return useSyncExternalStore(subscribe, () => state)
}

// 是不是登录模式（放在服务器上、很多人用）。页面上有些说明两种模式下不一样
export function useHosted(): boolean {
  return useSession().session?.loginRequired ?? false
}

async function signIn(path: string, email: string, password: string): Promise<void> {
  const data = await api<{ user: User }>(path, { method: 'POST', body: JSON.stringify({ email, password }) })
  resetApiKeyStatus() // 换了一个人，上一个人的 key 状态不能留着
  set({ session: { loginRequired: true, user: data.user }, failed: false })
}

export function login(email: string, password: string): Promise<void> {
  return signIn('/auth/login', email, password)
}

export function register(email: string, password: string): Promise<void> {
  return signIn('/auth/register', email, password)
}

// 退出后整页重新加载到登录页：页面内存里上一个人的数据一点都不留
export async function logout(): Promise<void> {
  await api('/auth/logout', { method: 'POST' }).catch(() => undefined)
  window.location.assign('/login')
}

// 后端说"请先登录"（凭证过期了，或者在别处改了密码）：回到没登录的状态，页面会跳到登录页
apiHooks.onUnauthorized = () => {
  if (state.session?.loginRequired && state.session.user) {
    resetApiKeyStatus()
    dismissDialog()
    set({ session: { loginRequired: true, user: null }, failed: false })
  }
}
