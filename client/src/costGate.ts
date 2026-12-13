// 生成之前的花费估算：页面一打开就去后端要一个估算（不花钱），显示在"生成"按钮下面；
// 点按钮时如果这次比较贵（一般是特别大的项目），先弹窗再确认一次，确认了才真正开始。
//
// 用法：const cost = useCostGate(id, 'overview')
//       <按钮 onClick={() => void cost.request(start)} />   代替直接调用 start
//       <CostConfirmDialog gate={cost} what="全景图" />
import { useCallback, useEffect, useRef, useState } from 'react'
import { getEstimate, type Estimate, type EstimateKind } from './api'

export interface CostGate {
  estimate: Estimate | null // 还没算出来时是 null
  request: (start: () => unknown) => Promise<void> // 需要确认时先弹窗，不需要时直接开始
  asking: boolean // 确认弹窗开着
  confirm: () => void
  cancel: () => void
}

export function useCostGate(projectId: string, kind: EstimateKind): CostGate {
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [asking, setAsking] = useState(false)
  const pending = useRef<(() => unknown) | null>(null) // 等确认的那次"开始"

  useEffect(() => {
    let cancelled = false
    getEstimate(projectId, kind)
      .then((data) => {
        if (!cancelled) setEstimate(data.estimate)
      })
      .catch(() => undefined) // 估算失败不影响生成，只是不显示
    return () => {
      cancelled = true
    }
  }, [projectId, kind])

  const request = useCallback(
    async (start: () => unknown) => {
      let current = estimate
      if (!current) {
        // 估算还没回来就点了按钮：等它一下；拿不到就直接开始，不拦着
        current = await getEstimate(projectId, kind)
          .then((data) => data.estimate)
          .catch(() => null)
        if (current) setEstimate(current)
      }
      if (current?.needsConfirm) {
        pending.current = start
        setAsking(true)
      } else {
        void start()
      }
    },
    [estimate, projectId, kind],
  )

  const confirm = useCallback(() => {
    setAsking(false)
    const start = pending.current
    pending.current = null
    void start?.()
  }, [])
  const cancel = useCallback(() => {
    setAsking(false)
    pending.current = null
  }, [])

  return { estimate, request, asking, confirm, cancel }
}
