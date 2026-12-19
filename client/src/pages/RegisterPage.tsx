import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { useReturnTo } from '../returnTo'
import { register, useSession } from '../session'
import { AuthForm } from './AuthForm'

export function RegisterPage() {
  const { session } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = useReturnTo()
  // 只在打开页面时已登录才直接跳走；刚注册成功时要先播放对勾动画，再由 onSuccess 跳转
  const [alreadyLoggedIn] = useState(() => session?.user != null)
  if (alreadyLoggedIn) return <Navigate to="/" replace />

  return (
    <AuthForm
      variant="register"
      tag="注册"
      titleSegments={['从', '读懂', '自己的项目', '开始']}
      description="注册后，导入的项目和讲解只有你自己能看到。AI 讲解用的是你自己填的 API key。"
      submitLabel="注册"
      submittingLabel="正在注册…"
      passwordAutoComplete="new-password"
      onSubmit={register}
      onSuccess={() => navigate(returnTo, { replace: true })}
      footer={
        <>
          已有账号？
          <Link to="/login" state={location.state} className="link-underline">
            去登录
          </Link>
        </>
      }
    />
  )
}
