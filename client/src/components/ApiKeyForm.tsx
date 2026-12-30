import { useId, useState, type FormEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ApiError, clearApiKey, saveApiKey, testApiKey } from '../api'
import { setApiKeyStatus, useApiKeyStatus } from '../appState'
import { useHosted } from '../session'

const spring = { type: 'spring', stiffness: 420, damping: 20 } as const

type Notice = { kind: 'ok' | 'error'; text: string } | null

// 填 API key 的表单，新手引导和设置弹窗共用。
// key 只发给后端，由后端保存（本机模式：存在这台电脑上；登录模式：加密后存在服务器上，只归这个账号）；页面上只显示末四位。
export function ApiKeyForm() {
  const reduce = useReducedMotion()
  const hosted = useHosted()
  const status = useApiKeyStatus()?.claude ?? null // 这个表单只管 Claude 的 key
  const loading = useApiKeyStatus() === null
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<null | 'save' | 'test' | 'clear'>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const inputId = useId()

  async function run(kind: 'save' | 'test' | 'clear', work: () => Promise<string>) {
    if (busy) return
    setBusy(kind)
    setNotice(null)
    try {
      setNotice({ kind: 'ok', text: await work() })
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof ApiError ? err.message : '出错了，请重试' })
    } finally {
      setBusy(null)
    }
  }

  function handleSave(e: FormEvent) {
    e.preventDefault()
    if (key.trim() === '') return
    void run('save', async () => {
      setApiKeyStatus((await saveApiKey(key.trim())).apiKey)
      setKey('')
      return '检测通过，已经保存好了，现在用的是 Claude。'
    })
  }

  const fromEnv = status?.source === 'env'

  return (
    <div>
      {/* 现在的状态 */}
      <div
        className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-field px-4 py-3 ${
          status?.configured ? 'bg-pop-green/18' : 'bg-pop-yellow/25'
        }`}
      >
        <motion.span
          key={status?.configured ? 'on' : 'off'}
          aria-hidden="true"
          className={`flex size-7 shrink-0 items-center justify-center rounded-full ${
            status?.configured ? 'bg-pop-green' : 'bg-pop-yellow'
          }`}
          initial={reduce ? false : { scale: 0.4, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={spring}
        >
          <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="var(--color-ink)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            {status?.configured ? <path d="M3.5 8.5l3 3 6-7" /> : <path d="M8 3.5v5.5M8 12.2v.3" />}
          </svg>
        </motion.span>
        <p className="min-w-0 flex-1 text-sm font-semibold text-ink">
          {loading && '正在查看…'}
          {status && !status.configured && '还没有填 API key'}
          {status?.configured && (
            <>
              已经填好了
              {status.hint && (
                <>
                  ，末四位是 <span className="font-mono">{status.hint}</span>
                </>
              )}
              <span className="font-normal text-ink/75">{fromEnv ? '（写在 server/.env 里）' : hosted ? '（加密保存在你的账号里）' : '（保存在这台电脑上）'}</span>
            </>
          )}
        </p>
        {status?.configured && (
          <div className="flex shrink-0 gap-2">
            <SmallButton disabled={busy !== null} onClick={() => void run('test', async () => (await testApiKey(), '检测通过，这个 key 可以用。'))}>
              {busy === 'test' ? '检测中…' : '检测一下'}
            </SmallButton>
            {!fromEnv && (
              <SmallButton
                disabled={busy !== null}
                onClick={() =>
                  void run('clear', async () => {
                    setApiKeyStatus((await clearApiKey()).apiKey)
                    return '已经清除。'
                  })
                }
              >
                清除
              </SmallButton>
            )}
          </div>
        )}
      </div>

      {/* 填一个新的 */}
      <form onSubmit={handleSave} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor={inputId} className="block text-sm font-semibold text-ink">
            {status?.configured ? '换一个 key' : '把 key 粘贴到这里'}
          </label>
          <input
            id={inputId}
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="sk-ant-…"
            autoComplete="off"
            spellCheck={false}
            disabled={busy !== null}
            className="mt-1.5 block w-full rounded-field border-2 border-ink bg-paper px-4 py-3 font-mono text-base text-ink placeholder:text-muted disabled:opacity-60"
          />
        </div>
        <motion.button
          type="submit"
          disabled={busy !== null || key.trim() === ''}
          whileHover={busy !== null || key.trim() === '' ? undefined : { scale: 1.05 }}
          whileTap={busy !== null || key.trim() === '' ? undefined : { scale: 0.94 }}
          transition={spring}
          className="h-13 shrink-0 rounded-full bg-ink px-6 font-semibold text-paper disabled:opacity-45"
        >
          {busy === 'save' ? '正在检测…' : '保存并检测'}
        </motion.button>
      </form>

      <AnimatePresence mode="wait">
        {notice && (
          <motion.p
            key={notice.text}
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`mt-3 text-sm font-semibold ${notice.kind === 'error' ? 'text-danger' : 'text-success'}`}
            initial={reduce ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            {notice.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

function SmallButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: string }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -2 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={spring}
      className="rounded-full border-2 border-ink bg-paper px-3.5 py-1 text-sm font-bold text-ink disabled:opacity-60"
    >
      {children}
    </motion.button>
  )
}
