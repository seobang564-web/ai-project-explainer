import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useAuth } from '../useAuth'
import { AuthForm } from './AuthForm'

export function RegisterPage() {
  const { user, register } = useAuth()
  const navigate = useNavigate()
  // 只在打开页面时已登录才直接跳走；刚注册成功时要先播放对勾动画，再由 onSuccess 跳转
  const [alreadyLoggedIn] = useState(() => user !== null)
  if (alreadyLoggedIn) return <Navigate to="/" replace />

  return (
    <AuthForm
      variant="register"
      tag="注册"
      titleSegments={['从', '读懂', '自己的项目', '开始']}
      description="注册后，导入的项目和讲解都会保存在这里。"
      submitLabel="注册"
      submittingLabel="正在注册…"
      passwordAutoComplete="new-password"
      onSubmit={register}
      onSuccess={() => navigate('/', { replace: true })}
      footer={
        <>
          已有账号？
          <Link to="/login" className="link-underline">
            去登录
          </Link>
        </>
      }
    />
  )
}
