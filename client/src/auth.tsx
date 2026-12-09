import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { api, getToken, setToken, type AuthResponse, type User } from './api'
import { AuthContext, type AuthState } from './auth-context'
import { useAuth } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  // 页面刷新时如果本地有 token，先去后端确认它还有效
  const [loading, setLoading] = useState(() => getToken() !== null)

  useEffect(() => {
    if (!getToken()) return
    api<{ user: User }>('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false))
  }, [])

  async function handleAuth(path: string, email: string, password: string) {
    const data = await api<AuthResponse>(path, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    setToken(data.token)
    setUser(data.user)
  }

  const value: AuthState = {
    user,
    loading,
    login: (email, password) => handleAuth('/auth/login', email, password),
    register: (email, password) => handleAuth('/auth/register', email, password),
    logout: () => {
      setToken(null)
      setUser(null)
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// 路由守卫：未登录时跳转到 /login
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <p role="status" className="p-8 text-center text-sm text-muted">
        正在确认登录状态…
      </p>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return children
}
