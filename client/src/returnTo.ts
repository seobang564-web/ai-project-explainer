import { useLocation } from 'react-router'

// 没登录时打开某个页面会被带到登录页（见 App.tsx 的 Gate），登录或注册后回到原来想去的那一页。
// 只接受站内的路径，不会跳到别的网站
export function useReturnTo(): string {
  const from = (useLocation().state as { from?: string } | null)?.from
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}
