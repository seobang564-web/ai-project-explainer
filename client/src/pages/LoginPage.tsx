import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useAuth } from '../useAuth'
import { AuthForm } from './AuthForm'

export function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  // 只在打开页面时已登录才直接跳走；刚登录成功时要先播放对勾动画，再由 onSuccess 跳转
  const [alreadyLoggedIn] = useState(() => user !== null)
  if (alreadyLoggedIn) return <Navigate to="/" replace />

  return (
    <AuthForm
      variant="login"
      tag="登录"
      titleSegments={['继续', '读懂', '你的项目']}
      description="登录后接着上次的进度，看讲解、答追问。"
      submitLabel="登录"
      submittingLabel="正在登录…"
      passwordAutoComplete="current-password"
      onSubmit={login}
      onSuccess={() => navigate('/', { replace: true })}
      footer={
        <>
          还没有账号？
          <Link to="/register" className="link-underline">
            去注册
          </Link>
        </>
      }
    />
  )
}
