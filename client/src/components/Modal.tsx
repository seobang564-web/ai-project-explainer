import { useEffect, useRef, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'

// 弹窗：用浏览器自带的 <dialog>。它自己会处理"焦点留在弹窗里、按 Esc 关闭、读屏把后面的页面当作不可用"，
// 这里只补上三件事：跟着 open 开关、点弹窗外面关闭、弹出来的动画。
// 弹窗打开时页面不滚动，见 index.css 里的 html:has(dialog[open])。
export function Modal({
  open,
  onClose,
  label,
  widthClass = 'w-[min(40rem,calc(100vw-2rem))]',
  children,
}: {
  open: boolean
  onClose: () => void
  label: string
  widthClass?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={label}
      // 按 Esc 时浏览器会自己关掉，这里把状态同步回去。
      // 如果是外面先把 open 改成 false 才关的，就不用再通知一次（否则会把紧接着打开的另一个弹窗也关掉）
      onClose={() => {
        if (open) onClose()
      }}
      onClick={(e) => {
        // 点到的是 <dialog> 本身（也就是里面那块内容以外的地方）才关
        if (e.target === ref.current) onClose()
      }}
      className={`m-auto max-h-[calc(100dvh-2rem)] overflow-visible bg-transparent p-0 text-ink backdrop:bg-ink/45 backdrop:backdrop-blur-[3px] ${widthClass}`}
    >
      {open && (
        <motion.div
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-card bg-paper shadow-[0_24px_80px_rgb(20_20_20/0.28)]"
          initial={reduce ? false : { opacity: 0, y: 28, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        >
          {children}
        </motion.div>
      )}
    </dialog>
  )
}

// 弹窗右上角的关闭按钮
export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="关闭"
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-ink transition-transform duration-200 ease-out hover:rotate-90 hover:bg-surface-strong"
    >
      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
      </svg>
    </button>
  )
}
