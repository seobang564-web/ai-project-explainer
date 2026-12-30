import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { openDialog, useApiKeyStatus } from '../appState'
import { logout, useSession } from '../session'

const spring = { type: 'spring', stiffness: 420, damping: 20 } as const

// 各页面共用的顶栏：左边是工具名（点了回首页），右边是"新手引导"和"设置"；登录模式下最右边还有账号（点开可以退出）
// wide：内容区更宽的页面（如文件讲解）用，让顶栏和下面的内容左右对齐
// widthClass：页面有自己的宽度规则时（如带侧栏的项目详情页）直接传 max-w-* 类
export function AppHeader({ wide = false, widthClass }: { wide?: boolean; widthClass?: string }) {
  const apiKey = useApiKeyStatus()
  const user = useSession().session?.user ?? null
  // 还没查到时不显示小圆点，免得闪一下
  const keyState = apiKey === null ? null : apiKey.configured ? 'ok' : 'missing'

  return (
    <header className="border-b border-line">
      <div className={`mx-auto flex items-center justify-between gap-4 px-6 py-4 sm:px-10 ${widthClass ?? (wide ? 'max-w-7xl' : 'max-w-5xl')}`}>
        <Link
          to="/"
          className="shrink-0 whitespace-nowrap rounded-full font-display text-lg font-bold tracking-tight text-ink"
        >
          AI 项目讲解平台
        </Link>
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <motion.button
            type="button"
            onClick={() => openDialog('guide')}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={spring}
            className={`shrink-0 rounded-full py-1.5 font-semibold text-ink hover:bg-surface ${user ? 'px-2.5 sm:px-4' : 'px-4'}`}
          >
            新手引导
          </motion.button>
          <motion.button
            type="button"
            onClick={() => openDialog('settings')}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={spring}
            className="flex shrink-0 items-center gap-2 rounded-full bg-surface px-4 py-1.5 font-semibold text-ink hover:bg-surface-strong"
          >
            {keyState && (
              <motion.span
                key={keyState}
                aria-hidden="true"
                className={`size-2.5 rounded-full ${keyState === 'ok' ? 'bg-pop-green' : 'bg-pop-coral'}`}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={spring}
              />
            )}
            设置
            {keyState === 'missing' && <span className="sr-only">（还没有填 API key）</span>}
          </motion.button>
          {user && <AccountMenu email={user.email} />}
        </div>
      </div>
    </header>
  )
}

// 账号：一个圆形按钮（邮箱的第一个字母），点开显示完整邮箱和"退出登录"
function AccountMenu({ email }: { email: string }) {
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menuId = useId()

  // 点别处或按 Esc 收起
  useEffect(() => {
    if (!open) return
    function onPointer(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={root} className="relative shrink-0">
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`账号 ${email}`}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.92 }}
        transition={spring}
        className="flex size-9 items-center justify-center rounded-full bg-pop-blue font-display text-base font-bold uppercase text-white"
      >
        {email.charAt(0)}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            className="absolute right-0 top-full z-30 mt-2 w-64 max-w-[calc(100vw-3rem)] origin-top-right rounded-card border border-line bg-paper p-4 shadow-[0_12px_32px_rgb(20_20_20/0.14)]"
            initial={reduce ? false : { opacity: 0, scale: 0.9, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, scale: 0.95, y: -4 }}
            transition={spring}
          >
            <p className="text-xs text-muted">现在登录的是</p>
            <p className="mt-0.5 break-all text-sm font-semibold text-ink">{email}</p>
            <button
              type="button"
              disabled={leaving}
              onClick={() => {
                setLeaving(true)
                void logout()
              }}
              className="mt-3 w-full rounded-full border-2 border-ink px-4 py-1.5 text-sm font-bold text-ink hover:bg-surface disabled:opacity-60"
            >
              {leaving ? '正在退出…' : '退出登录'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
