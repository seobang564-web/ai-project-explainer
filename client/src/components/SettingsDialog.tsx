import { useEffect, useState } from 'react'
import { getSettings, type Spending } from '../api'
import { closeDialog, useDialog } from '../appState'
import { formatUsd } from '../format'
import { ApiKeyForm } from './ApiKeyForm'
import { CloseButton, Modal } from './Modal'
import { SHAPES } from './Shapes'

// Claude 控制台：在这里创建 API key
export const CONSOLE_URL = 'https://platform.claude.com/'

// 设置弹窗。目前只有一项：自己的 Claude API key
export function SettingsDialog() {
  const open = useDialog() === 'settings'
  return (
    <Modal open={open} onClose={closeDialog} label="设置">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="block size-11 shrink-0 [&>svg]:size-full">
              {SHAPES.braces}
            </span>
            <h2 className="text-3xl text-ink">设置</h2>
          </div>
          <CloseButton onClick={closeDialog} />
        </div>

        <h3 className="mt-7 text-xl text-ink">Claude API key</h3>
        <p className="mt-1.5 text-sm text-muted">
          讲解、出题、答辩都是 Claude 写的，所以要用你自己的 API key。费用按用量算在你自己的 Claude 账号上，这个工具本身不收费。还没有的话，到{' '}
          <a href={CONSOLE_URL} target="_blank" rel="noreferrer" className="link-underline">
            Claude 控制台
          </a>{' '}
          新建一个。
        </p>
        <div className="mt-5">
          <ApiKeyForm />
        </div>

        <ul className="mt-6 space-y-1.5 text-sm text-muted">
          <li>· key 只保存在这台电脑的数据库文件里，页面上只显示末四位。</li>
          <li>· 也可以写在 server/.env 的 ANTHROPIC_API_KEY 里。两边都有时，用这里填的。</li>
        </ul>

        <h3 className="mt-8 text-xl text-ink">花了多少钱</h3>
        <SpendingSummary />
      </div>
    </Modal>
  )
}

// 累计花费。弹窗每次打开时重新查一次
function SpendingSummary() {
  const [spending, setSpending] = useState<Spending | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    getSettings()
      .then((data) => {
        if (!cancelled) setSpending(data.spending)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (failed) return <p className="mt-2 text-sm text-muted">暂时查不到，请确认后端在运行。</p>
  if (!spending) return <p className="mt-2 text-sm text-muted">正在查…</p>
  if (spending.calls === 0) {
    return <p className="mt-2 text-sm text-muted">还没有花过钱。从现在开始，每次让 AI 生成内容都会记一笔。</p>
  }
  const since = new Date(spending.since!).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
  return (
    <div className="mt-3">
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-field bg-surface p-4">
          <dt className="text-sm text-muted">这个月</dt>
          <dd className="mt-1 font-display text-2xl font-bold text-ink">{formatUsd(spending.monthUsd)}</dd>
        </div>
        <div className="rounded-field bg-surface p-4">
          <dt className="text-sm text-muted">累计（{since}起）</dt>
          <dd className="mt-1 font-display text-2xl font-bold text-ink">{formatUsd(spending.totalUsd)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-muted">
        一共调用了 {spending.calls} 次 Claude。按官方价格估算，实际以 Claude 控制台的账单为准。
      </p>
    </div>
  )
}
