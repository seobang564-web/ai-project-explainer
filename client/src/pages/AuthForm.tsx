import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { FloatingShapes, type ShapeSpec } from '../components/FloatingShapes'
import { ProjectDiagram } from './ProjectDiagram'

interface Props {
  variant: 'login' | 'register'
  tag: string
  titleSegments: string[]
  description: string
  submitLabel: string
  submittingLabel: string
  passwordAutoComplete: 'current-password' | 'new-password'
  onSubmit: (email: string, password: string) => Promise<void>
  onSuccess: () => void
  footer: ReactNode
}

type Status = 'idle' | 'submitting' | 'success'

// 漂浮图形只放在表单周围的空白处（右侧竖条、顶部和底部横条），不压在表单和文字上。
// 右侧竖条那几个：两栏布局下左栏太窄时（1024–1359px）会贴着表单，所以这个宽度区间里不显示。
const SIDE = 'hidden sm:block lg:max-[1359px]:hidden'
const SHAPES: ShapeSpec[] = [
  { kind: 'braces', top: '9%', left: '58%', size: 52, depth: 0.6, rotate: -10, mobile: true },
  { kind: 'sparkle', top: '6%', left: '80%', size: 30, depth: 1, rotate: 0, mobile: true },
  { kind: 'question', top: '23%', left: '84%', size: 58, depth: 0.8, rotate: 8, show: SIDE },
  { kind: 'dot', top: '14%', left: '91%', size: 14, depth: 1.2, mobile: true },
  { kind: 'nodes', top: '41%', left: '86%', size: 50, depth: 0.5, rotate: -6, show: SIDE },
  { kind: 'check', top: '58%', left: '84%', size: 44, depth: 0.9, rotate: 10, show: SIDE },
  { kind: 'brackets', top: '74%', left: '87%', size: 48, depth: 0.7, rotate: -8, show: SIDE },
  { kind: 'folder', top: '88%', left: '66%', size: 46, depth: 0.6, rotate: 6 },
  { kind: 'magnifier', top: '86%', left: '86%', size: 40, depth: 1, rotate: -12 },
  { kind: 'dot', top: '94%', left: '78%', size: 12, depth: 1.3 },
]

const spring = { type: 'spring', stiffness: 420, damping: 20 } as const

// 登录页和注册页共用（只有登录模式才有这两页）：左边白底上的表单（周围漂浮小图形），右边是彩色图解
export function AuthForm({
  variant,
  tag,
  titleSegments,
  description,
  submitLabel,
  submittingLabel,
  passwordAutoComplete,
  onSubmit,
  onSuccess,
  footer,
}: Props) {
  const reduce = useReducedMotion()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  // 每次出错递增，让错误提示重新挂载，从而再播放一次淡入 + 抖动
  const [errorCount, setErrorCount] = useState(0)
  const [status, setStatus] = useState<Status>('idle')
  const emailId = useId()
  const passwordId = useId()
  const hintId = useId()

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (status !== 'idle') return
    setError('')
    setStatus('submitting')
    try {
      await onSubmit(email, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : '出错了，请重试')
      setErrorCount((n) => n + 1)
      setStatus('idle')
      return
    }
    // 登录状态已经保存好；这里只是跳转前多一个短暂的对勾反馈
    setStatus('success')
    window.setTimeout(onSuccess, reduce ? 300 : 650)
  }

  const inputClass =
    'mt-2 block w-full rounded-field border border-line-strong bg-surface px-4 py-3 text-base text-ink ' +
    'transition-[border-color,box-shadow,background-color] duration-200 ease-out ' +
    'focus:border-accent focus:bg-paper focus:shadow-[0_0_0_5px_var(--color-accent-soft)] focus:outline-none'

  // 登录页从左边弹进来，注册页从右边弹进来
  const enterX = variant === 'login' ? -28 : 28

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* 左栏：表单 */}
      <div className="relative flex flex-col overflow-hidden px-6 py-8 sm:px-12 lg:px-16">
        <FloatingShapes shapes={SHAPES} />

        <Link to="/" className="relative self-start rounded-full font-display text-lg font-bold tracking-tight text-ink">
          AI 项目讲解平台
        </Link>

        <main className="relative flex flex-1 items-center py-12">
          <motion.div
            key={variant}
            className="w-full max-w-md"
            initial={reduce ? false : { opacity: 0, x: enterX }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          >
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
              <span className={`size-2 rounded-full ${variant === 'login' ? 'bg-pop-blue' : 'bg-pop-coral'}`} />
              {tag}
            </span>
            <AnimatedTitle
              segments={titleSegments}
              delay={0.05}
              className="mt-5 text-[2.125rem] leading-[1.15] text-ink sm:text-5xl"
            />
            <p className="mt-4 text-muted">{description}</p>

            <form onSubmit={handleSubmit} className="mt-9 space-y-5">
              <div>
                <label htmlFor={emailId} className="text-sm font-semibold text-ink">
                  邮箱
                </label>
                <input
                  id={emailId}
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor={passwordId} className="text-sm font-semibold text-ink">
                  密码
                </label>
                <input
                  id={passwordId}
                  type="password"
                  required
                  minLength={8}
                  autoComplete={passwordAutoComplete}
                  aria-describedby={variant === 'register' ? hintId : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
                {variant === 'register' && (
                  <p id={hintId} className="mt-1.5 text-xs text-muted">
                    至少 8 位。请记好：这个网站不会发邮件，忘了密码不能自己找回。
                  </p>
                )}
              </div>

              {error && (
                <p
                  key={errorCount}
                  role="alert"
                  className="animate-shake rounded-field bg-danger/8 px-4 py-3 text-sm font-medium text-danger"
                >
                  {error}
                </p>
              )}

              <motion.button
                type="submit"
                disabled={status !== 'idle'}
                aria-busy={status === 'submitting'}
                whileHover={status === 'idle' ? { scale: 1.03 } : undefined}
                whileTap={status === 'idle' ? { scale: 0.96 } : undefined}
                initial={false}
                animate={{ backgroundColor: status === 'success' ? 'var(--color-success)' : 'var(--color-ink)' }}
                transition={spring}
                className="relative flex h-13 w-full items-center justify-center gap-2 overflow-hidden rounded-full px-6 text-base font-semibold text-white disabled:cursor-not-allowed"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {status === 'success' ? (
                    <motion.span
                      key="ok"
                      className="flex items-center gap-2"
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 16 }}
                    >
                      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
                        <motion.path
                          d="M5 12.5l4.5 4.5L19 7.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={{ pathLength: reduce ? 1 : 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.35, ease: 'easeOut', delay: 0.05 }}
                        />
                      </svg>
                      <span>成功</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key={status}
                      className="flex items-center gap-2"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.15 }}
                    >
                      {status === 'submitting' && (
                        <span
                          aria-hidden="true"
                          className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                        />
                      )}
                      {status === 'submitting' ? submittingLabel : submitLabel}
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            </form>

            <p className="mt-7 w-fit text-sm text-muted">{footer}</p>
          </motion.div>
        </main>

        <p className="relative self-start text-xs text-muted">讲解 + 验证：帮你真正读懂自己的项目。</p>
      </div>

      {/* 右栏：产品界面预览（窄屏隐藏，表单优先） */}
      <div className="hidden items-center justify-center bg-surface/60 px-12 py-10 lg:flex">
        <ProjectDiagram />
      </div>
    </div>
  )
}
