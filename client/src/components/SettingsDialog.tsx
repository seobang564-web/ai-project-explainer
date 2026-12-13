import { useEffect, useState } from 'react'
import { getSettings, type Spending } from '../api'
import { closeDialog, useDialog } from '../appState'
import { formatUsd } from '../format'
import { ProviderSettingsPanel } from './ProviderSettings'
import { CloseButton, Modal } from './Modal'
import { SHAPES } from './Shapes'

// Claude 控制台：在这里创建 API key
export const CONSOLE_URL = 'https://platform.claude.com/'

// 设置弹窗：用哪家 AI（以及 key），花了多少钱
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

        <h3 className="mt-7 text-xl text-ink">用哪家 AI</h3>
        <p className="mt-1.5 text-sm text-muted">
          讲解、出题、答辩都是 AI 写的，要用你自己的 API key，费用按用量算在你自己的账号上，这个工具本身不收费。默认用
          Claude，也可以换成兼容 OpenAI 接口格式的其他服务。
        </p>
        <ProviderSettingsPanel />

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
        一共调用了 {spending.calls} 次 AI。按官方价格（别家按你在上面填的价格）估算，实际以各家控制台的账单为准。
        {spending.unpricedCalls > 0 && ` 其中 ${spending.unpricedCalls} 次用的服务没有填价格，没算进去。`}
      </p>
    </div>
  )
}
