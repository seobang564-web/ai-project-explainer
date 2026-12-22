import type { FeatureLayer } from './api'

// 功能链路上每一层的中文名和颜色。圆点上的字默认是黑色；"返回结果"用黑底白字，表示回到了使用者眼前
export const FEATURE_LAYERS: Record<FeatureLayer, { label: string; dot: string; text: string }> = {
  ui: { label: '界面操作', dot: 'bg-pop-pink', text: 'text-ink' },
  client: { label: '前端请求', dot: 'bg-pop-blue', text: 'text-ink' },
  api: { label: '后端接口', dot: 'bg-pop-purple', text: 'text-ink' },
  logic: { label: '业务处理', dot: 'bg-pop-yellow', text: 'text-ink' },
  data: { label: '数据存取', dot: 'bg-pop-green', text: 'text-ink' },
  external: { label: '外部服务', dot: 'bg-pop-coral', text: 'text-ink' },
  response: { label: '返回结果', dot: 'bg-ink', text: 'text-paper' },
}

export const FEATURE_LAYER_ORDER: FeatureLayer[] = ['ui', 'client', 'api', 'logic', 'data', 'external', 'response']
