import type { Estimate } from '../api'
import type { CostGate } from '../costGate'
import { formatCompact, formatUsd } from '../format'
import { PrimaryButton } from './GenerationCards'
import { CloseButton, Modal } from './Modal'

// "生成"按钮下面的一行小字：这次大概花多少钱
export function CostLine({ estimate, className = 'mt-3' }: { estimate: Estimate | null; className?: string }) {
  if (!estimate) return null
  const batches = estimate.summaryBatches > 0 ? `（要先分 ${estimate.summaryBatches} 批写文件摘要）` : ''
  if (estimate.free) {
    return (
      <p className={`${className} text-sm text-muted`}>
        用的是本机的模型，不花钱。要读大约 {formatCompact(estimate.inputTokens)} token{batches}，电脑慢的话要等一会儿。
      </p>
    )
  }
  if (estimate.typicalUsd === null || estimate.highUsd === null) {
    return (
      <p className={`${className} text-sm text-muted`}>
        要读大约 {formatCompact(estimate.inputTokens)} token{batches}。{estimate.provider}
        没有填价格，算不出金额，可以在右上角的“设置”里填上。
      </p>
    )
  }
  if (estimate.typicalUsd === 0) {
    return <p className={`${className} text-sm text-muted`}>要用到的文件摘要之前已经写好了，这次不用再花钱。</p>
  }
  // "最多"和"大约"差得不多时就不重复说了
  const showHigh = estimate.highUsd >= 0.02 && estimate.highUsd > estimate.typicalUsd * 1.2
  return (
    <p className={`${className} text-sm text-muted`}>
      预计花费约 <span className="font-semibold text-ink">{formatUsd(estimate.typicalUsd)}</span>
      {showHigh && `，最多不超过 ${formatUsd(estimate.highUsd)}`}
      {batches}
      。{estimate.provider === 'Claude' ? '按官方价格' : `按设置里 ${estimate.provider} 的价格`}
      估算，实际以账单为准，费用算在你自己的 API key 上。
    </p>
  )
}

// 比较贵时，点"生成"之后再确认一次
export function CostConfirmDialog({ gate, what }: { gate: CostGate; what: string }) {
  const e = gate.estimate
  return (
    <Modal open={gate.asking} onClose={gate.cancel} label="确认花费" widthClass="w-[min(32rem,calc(100vw-2rem))]">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-2xl text-ink">这个项目比较大</h2>
          <CloseButton onClick={gate.cancel} />
        </div>
        {e && (
          <p className="mt-3 text-ink">
            {e.typicalUsd !== null && e.highUsd !== null && !e.free ? (
              <>
                生成{what}预计要花约 <span className="font-semibold">{formatUsd(e.typicalUsd)}</span>（最多不超过 {formatUsd(e.highUsd)}），要给
                AI 读
              </>
            ) : (
              <>生成{what}要给 AI 读</>
            )}
            大约 {formatCompact(e.inputTokens)} token
            {e.summaryBatches > 0 && `，先分 ${e.summaryBatches} 批写文件摘要`}，可能需要好几分钟。
          </p>
        )}
        <p className="mt-2 text-sm text-muted">
          费用算在你自己的 API key 上。生成好的内容会存下来，以后再看不会重复花钱；写好的文件摘要其他功能也能直接用。
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <PrimaryButton onClick={gate.confirm}>继续生成</PrimaryButton>
          <button type="button" onClick={gate.cancel} className="rounded-full px-5 py-3 font-semibold text-ink hover:bg-surface">
            先不了
          </button>
        </div>
      </div>
    </Modal>
  )
}
