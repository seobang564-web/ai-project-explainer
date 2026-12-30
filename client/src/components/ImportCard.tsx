import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { importProjectFromGithub, uploadProjectZip, type ImportResponse } from '../api'
import { useHosted } from '../session'
import { SHAPES as ICONS } from './Shapes'

const spring = { type: 'spring', stiffness: 420, damping: 20 } as const

// 导入时依次点亮的四步（和后端实际做的事情一一对应）
const STEPS = [
  { label: '接收', hint: '拿到压缩包', color: 'bg-pop-blue' },
  { label: '过滤', hint: '跳过无关文件', color: 'bg-pop-coral' },
  { label: '解析', hint: '识别技术栈和依赖', color: 'bg-pop-yellow' },
  { label: '切分', hint: '把代码切成小块', color: 'bg-pop-green' },
]

interface Props {
  onImported: (result: ImportResponse) => void
}

// 导入卡片：左边拖拽 / 选择 zip，右边粘贴 GitHub 链接
export function ImportCard({ onImported }: Props) {
  const hosted = useHosted()
  const reduce = useReducedMotion()
  const [busy, setBusy] = useState<null | 'zip' | 'github'>(null)
  const [error, setError] = useState('')
  const [errorCount, setErrorCount] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [url, setUrl] = useState('')
  const [step, setStep] = useState(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const urlId = useId()

  // 导入过程中，步骤指示每隔一会儿往前走一步，停在最后一步等结果
  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 700)
    return () => window.clearInterval(timer)
  }, [busy])

  function fail(message: string) {
    setError(message)
    setErrorCount((n) => n + 1)
  }

  async function run(kind: 'zip' | 'github', task: () => Promise<ImportResponse>) {
    if (busy) return
    setError('')
    setStep(0)
    setBusy(kind)
    try {
      onImported(await task())
    } catch (err) {
      fail(err instanceof Error ? err.message : '导入失败，请重试')
      setBusy(null)
    }
  }

  function handleFile(file: File | undefined) {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.zip')) return fail('请选择 zip 格式的压缩包')
    void run('zip', () => uploadProjectZip(file))
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    handleFile(e.dataTransfer.files[0])
  }

  function handleGithub(e: FormEvent) {
    e.preventDefault()
    if (!url.trim()) return
    void run('github', () => importProjectFromGithub(url.trim()))
  }

  return (
    <section id="import" aria-label="导入项目" className="relative scroll-mt-6 overflow-hidden rounded-card bg-surface p-5 sm:p-7">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-stretch">
        {/* 上传 zip */}
        <motion.button
          type="button"
          disabled={busy !== null}
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          animate={{ scale: dragging ? 1.02 : 1 }}
          whileHover={busy ? undefined : { scale: 1.015 }}
          whileTap={busy ? undefined : { scale: 0.98 }}
          transition={spring}
          className={`flex min-h-44 flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-5 py-7 text-center transition-colors ${
            dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-paper hover:border-ink'
          } disabled:cursor-not-allowed`}
        >
          <motion.span
            aria-hidden="true"
            className="block size-12 [&>svg]:size-full"
            animate={reduce ? undefined : { y: dragging ? -6 : 0, rotate: dragging ? -8 : 0 }}
            transition={spring}
          >
            {ICONS.folder}
          </motion.span>
          <span className="font-display text-lg font-bold text-ink">上传 zip 压缩包</span>
          <span className="text-sm text-muted">拖到这里，或点击选择文件</span>
        </motion.button>
        <input
          ref={fileInput}
          type="file"
          accept=".zip,application/zip"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            handleFile(e.target.files?.[0])
            e.target.value = '' // 允许再次选择同一个文件
          }}
        />

        <div className="flex items-center justify-center text-sm font-semibold text-muted md:flex-col">
          <span className="h-px flex-1 bg-line-strong/40 md:h-auto md:w-px" />
          <span className="px-3 md:py-3">或</span>
          <span className="h-px flex-1 bg-line-strong/40 md:h-auto md:w-px" />
        </div>

        {/* GitHub 链接 */}
        <form onSubmit={handleGithub} className="flex flex-col justify-center">
          <label htmlFor={urlId} className="font-display text-lg font-bold text-ink">
            粘贴 GitHub 链接
          </label>
          <p className="mt-1 text-sm text-muted">只支持公开仓库。</p>
          <input
            id={urlId}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://github.com/用户名/仓库名"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy !== null}
            className="mt-3 block w-full rounded-field border border-line-strong bg-paper px-4 py-3 text-base text-ink transition-[border-color,box-shadow] duration-200 ease-out placeholder:text-muted/70 focus:border-accent focus:shadow-[0_0_0_5px_var(--color-accent-soft)] focus:outline-none"
          />
          <motion.button
            type="submit"
            disabled={busy !== null || url.trim() === ''}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            transition={spring}
            className="mt-3 h-12 rounded-full bg-ink px-6 text-base font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            导入
          </motion.button>
        </form>
      </div>

      <p className="mt-5 text-xs text-muted">
        导入时会自动跳过 node_modules、.git、构建产物、图片和 .env 等文件。你的代码只会被读取和分析，不会被运行。
        {hosted && '压缩包最大 100MB，最多保留 500 个代码文件。'}
      </p>

      {error && (
        <p
          key={errorCount}
          role="alert"
          className="mt-4 animate-shake rounded-field bg-danger/8 px-4 py-3 text-sm font-medium text-danger"
        >
          {error}
        </p>
      )}

      {/* 导入中：盖在卡片上的进度图解 */}
      <AnimatePresence>
        {busy && (
          <motion.div
            role="status"
            aria-live="polite"
            className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-surface/95 px-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <p className="font-display text-xl font-bold text-ink">
              {busy === 'github' ? '正在从 GitHub 下载并解析…' : '正在上传并解析…'}
            </p>
            <ol className="flex items-start gap-2 sm:gap-4">
              {STEPS.map((s, i) => {
                const on = i <= step
                return (
                  <li key={s.label} className="flex items-start gap-2 sm:gap-4">
                    <div className="flex w-16 flex-col items-center gap-2 text-center sm:w-24">
                      <motion.span
                        className={`flex size-11 items-center justify-center rounded-full font-display text-sm font-bold ${
                          on ? `${s.color} text-ink` : 'bg-surface-strong text-muted'
                        }`}
                        animate={reduce ? undefined : { scale: i === step ? [1, 1.18, 1] : 1 }}
                        transition={{ duration: 0.7, repeat: i === step ? Infinity : 0, ease: 'easeInOut' }}
                      >
                        {i + 1}
                      </motion.span>
                      <span className={`text-sm font-semibold ${on ? 'text-ink' : 'text-muted'}`}>{s.label}</span>
                      <span className="hidden text-xs text-muted sm:block">{s.hint}</span>
                    </div>
                    {i < STEPS.length - 1 && (
                      <span
                        aria-hidden="true"
                        className={`mt-5 h-1 w-4 rounded-full sm:w-8 ${i < step ? 'bg-ink' : 'bg-surface-strong'}`}
                      />
                    )}
                  </li>
                )
              })}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
