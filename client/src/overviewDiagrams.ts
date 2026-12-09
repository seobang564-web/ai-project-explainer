// 把 AI 返回的全景图数据（模块、关系、数据流）转换成 Mermaid 的图定义。
// AI 只负责给出结构化的数据，图的语法由这里生成，这样不会因为 AI 写错语法而画不出图。
import type { ModuleLayer, OverviewContent, OverviewFlow, OverviewModule } from './api'

// 每一层的中文名和颜色。fill / stroke 给 Mermaid 用（需要具体色值），dot 给页面上的小圆点用。
export const LAYERS: Record<ModuleLayer, { label: string; fill: string; stroke: string; dot: string }> = {
  frontend: { label: '界面（前端）', fill: '#dce8ff', stroke: '#4c8dff', dot: 'bg-pop-blue' },
  backend: { label: '服务端（后端）', fill: '#d8f5e5', stroke: '#3ccb7f', dot: 'bg-pop-green' },
  database: { label: '数据存储', fill: '#fff1cc', stroke: '#ffc94d', dot: 'bg-pop-yellow' },
  external: { label: '第三方服务', fill: '#e9e1ff', stroke: '#9b7bff', dot: 'bg-pop-purple' },
  config: { label: '配置与构建', fill: '#ffe0f1', stroke: '#ff7ac3', dot: 'bg-pop-pink' },
  other: { label: '其他', fill: '#f4f4f5', stroke: '#8e8e93', dot: 'bg-line-strong' },
}

export const LAYER_ORDER: ModuleLayer[] = ['frontend', 'backend', 'database', 'external', 'config', 'other']

export const USER_ID = 'user'

// 去掉会破坏 Mermaid 语法的字符，并限制长度
function safe(text: string, max: number): string {
  const clean = text
    .replace(/["`#;<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (clean === '') return '…'
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

// 架构图：模块按层分组，连线表示谁调用谁
export function architectureDiagram(content: OverviewContent): string {
  // AI 给的模块 id 不一定符合 Mermaid 的命名要求，统一换成 m0、m1…
  const nodeId = new Map(content.modules.map((m, i) => [m.id, `m${i}`]))
  const lines = ['flowchart TB']

  for (const layer of LAYER_ORDER) {
    const modules = content.modules.filter((m) => m.layer === layer)
    if (modules.length === 0) continue
    lines.push(`  subgraph layer_${layer}["${LAYERS[layer].label}"]`)
    for (const m of modules) lines.push(`    ${nodeId.get(m.id)}("${safe(m.name, 16)}")`)
    lines.push('  end')
  }
  for (const r of content.relations) {
    const from = nodeId.get(r.from)
    const to = nodeId.get(r.to)
    if (from && to) lines.push(`  ${from} -->|"${safe(r.label, 14)}"| ${to}`)
  }
  for (const layer of LAYER_ORDER) {
    const ids = content.modules.filter((m) => m.layer === layer).map((m) => nodeId.get(m.id))
    if (ids.length === 0) continue
    const { fill, stroke } = LAYERS[layer]
    lines.push(`  classDef ${layer} fill:${fill},stroke:${stroke},stroke-width:2px,color:#141414`)
    lines.push(`  class ${ids.join(',')} ${layer}`)
    lines.push(`  style layer_${layer} fill:#ffffff,stroke:#ebebed,stroke-width:2px,color:#5e5e63`)
  }
  return lines.join('\n')
}

// 数据流的时序图：参与者按出场顺序排列，每条箭头的编号和页面上的步骤编号一一对应
export function flowDiagram(flow: OverviewFlow, modules: OverviewModule[]): string {
  const names = new Map(modules.map((m) => [m.id, m.name]))
  const order: string[] = []
  for (const step of flow.steps) {
    for (const id of [step.from, step.to]) if (!order.includes(id)) order.push(id)
  }
  const alias = new Map(order.map((id, i) => [id, `p${i}`]))

  const lines = ['sequenceDiagram', '  autonumber']
  for (const id of order) {
    if (id === USER_ID) lines.push(`  actor ${alias.get(id)} as 你`)
    else lines.push(`  participant ${alias.get(id)} as ${safe(names.get(id) ?? id, 12)}`)
  }
  for (const step of flow.steps) {
    lines.push(`  ${alias.get(step.from)}->>${alias.get(step.to)}: ${safe(step.action, 18)}`)
  }
  return lines.join('\n')
}
