import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { useReturnTo } from '../returnTo'
import { login, useSession } from '../session'
import { AuthForm } from './AuthForm'

export function LoginPage() {
  const { session } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = useReturnTo()
  // 只在打开页面时已登录才直接跳走；刚登录成功时要先播放对勾动画，再由 onSuccess 跳转
  const [alreadyLoggedIn] = useState(() => session?.user != null)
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
      onSuccess={() => navigate(returnTo, { replace: true })}
      footer={
        <>
          还没有账号？
          <Link to="/register" state={location.state} className="link-underline">
            去注册
          </Link>
        </>
      }
    />
  )
}
