import { useContext } from 'react'
import { AuthContext, type AuthState } from './auth-context'

// 单独放一个文件，让 auth.tsx 只导出组件（React 热更新要求）
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}
