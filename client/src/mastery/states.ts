// 掌握度的四种状态：名字、图标和颜色。地图、模块清单、导出页共用。
import type { MasteryState } from '../api'

export interface StateStyle {
  label: string
  hint: string // 图例里的一句解释
  icon: string // 标记里的符号
  pin: string // 标记的底色和字色
  tint: string // 卡片的浅色底
}

export const STATES: Record<MasteryState, StateStyle> = {
  weak: { label: '盲区', hint: '有记录，但大多没答好', icon: '!', pin: 'bg-pop-coral text-ink', tint: 'bg-pop-coral/18' },
  unknown: { label: '还没探索', hint: '没有记录，雾还没散', icon: '?', pin: 'bg-paper text-ink', tint: 'bg-surface' },
  partial: { label: '半懂', hint: '答对了一部分', icon: '~', pin: 'bg-pop-yellow text-ink', tint: 'bg-pop-yellow/28' },
  mastered: { label: '已掌握', hint: '多次答对', icon: '✓', pin: 'bg-pop-green text-ink', tint: 'bg-pop-green/24' },
}

// 最需要补的排在前面
export const STATE_ORDER: MasteryState[] = ['weak', 'unknown', 'partial', 'mastered']
