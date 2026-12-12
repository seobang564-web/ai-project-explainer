import { Link } from 'react-router'
import { motion } from 'motion/react'
import { useAuth } from '../useAuth'
import { UsagePill } from './UsageBits'

// 登录后各页面共用的顶栏：左边是站名（点了回首页），右边是邮箱和退出按钮
// wide：内容区更宽的页面（如文件讲解）用，让顶栏和下面的内容左右对齐
// widthClass：页面有自己的宽度规则时（如带侧栏的项目详情页）直接传 max-w-* 类
export function AppHeader({ wide = false, widthClass }: { wide?: boolean; widthClass?: string }) {
  const { user, logout } = useAuth()

  return (
    <header className="border-b border-line">
      <div className={`mx-auto flex items-center justify-between gap-4 px-6 py-4 sm:px-10 ${widthClass ?? (wide ? 'max-w-7xl' : 'max-w-5xl')}`}>
        <Link
          to="/"
          className="shrink-0 whitespace-nowrap rounded-full font-display text-lg font-bold tracking-tight text-ink"
        >
          AI 项目讲解平台
        </Link>
        <div className="flex min-w-0 items-center gap-3 text-sm">
          <UsagePill />
          <span className="truncate text-muted" title={user?.email}>
            {user?.email}
          </span>
          <motion.button
            type="button"
            onClick={logout}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20 }}
            className="shrink-0 rounded-full bg-surface px-4 py-1.5 font-semibold text-ink hover:bg-surface-strong"
          >
            退出
          </motion.button>
        </div>
      </div>
    </header>
  )
}
