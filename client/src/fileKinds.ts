// 按文件类型给文件一个小标签和一种颜色，目录、文件标题和推荐列表里都用它，
// 这样一眼就能分出"这是界面、这是样式、这是数据库"。颜色都来自点缀色令牌。

export interface FileKind {
  label: string // 小标签上的字，最多 4 个字符
  badge: string // 小标签的底色
  tint: string // 文件标题卡片的浅色底
}

const BLUE: Omit<FileKind, 'label'> = { badge: 'bg-pop-blue', tint: 'bg-pop-blue/12' }
const PINK: Omit<FileKind, 'label'> = { badge: 'bg-pop-pink', tint: 'bg-pop-pink/14' }
const YELLOW: Omit<FileKind, 'label'> = { badge: 'bg-pop-yellow', tint: 'bg-pop-yellow/20' }
const GREEN: Omit<FileKind, 'label'> = { badge: 'bg-pop-green', tint: 'bg-pop-green/14' }
const PURPLE: Omit<FileKind, 'label'> = { badge: 'bg-pop-purple', tint: 'bg-pop-purple/14' }
const CORAL: Omit<FileKind, 'label'> = { badge: 'bg-pop-coral', tint: 'bg-pop-coral/12' }
const NEUTRAL: Omit<FileKind, 'label'> = { badge: 'bg-surface-strong', tint: 'bg-surface' }

const BY_EXT: Record<string, FileKind> = {
  ts: { label: 'TS', ...BLUE }, mts: { label: 'TS', ...BLUE }, cts: { label: 'TS', ...BLUE },
  tsx: { label: 'TSX', ...PINK }, jsx: { label: 'JSX', ...PINK },
  js: { label: 'JS', ...YELLOW }, mjs: { label: 'JS', ...YELLOW }, cjs: { label: 'JS', ...YELLOW },
  vue: { label: 'VUE', ...GREEN }, svelte: { label: 'SVE', ...CORAL },
  html: { label: 'HTML', ...CORAL }, htm: { label: 'HTML', ...CORAL },
  css: { label: 'CSS', ...PURPLE }, scss: { label: 'SCSS', ...PURPLE }, less: { label: 'LESS', ...PURPLE },
  sql: { label: 'SQL', ...GREEN }, prisma: { label: 'DB', ...GREEN },
  py: { label: 'PY', ...BLUE }, java: { label: 'JAVA', ...CORAL }, kt: { label: 'KT', ...PURPLE },
  go: { label: 'GO', ...BLUE }, rs: { label: 'RS', ...CORAL }, php: { label: 'PHP', ...PURPLE }, rb: { label: 'RB', ...CORAL },
  c: { label: 'C', ...BLUE }, h: { label: 'H', ...BLUE }, cpp: { label: 'C++', ...BLUE }, cs: { label: 'C#', ...PURPLE },
  swift: { label: 'SWFT', ...CORAL }, dart: { label: 'DART', ...BLUE },
  json: { label: '{ }', ...NEUTRAL }, yaml: { label: 'YML', ...NEUTRAL }, yml: { label: 'YML', ...NEUTRAL },
  toml: { label: 'TOML', ...NEUTRAL }, md: { label: 'MD', ...NEUTRAL }, txt: { label: 'TXT', ...NEUTRAL },
}

export function fileKind(path: string): FileKind {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const dot = name.lastIndexOf('.')
  const ext = dot <= 0 ? '' : name.slice(dot + 1)
  const known = BY_EXT[ext]
  if (known) return known
  // .env、.gitignore 这类以点开头的文件，以及没见过的扩展名
  const label = (ext || name.replace(/^\./, '')).slice(0, 4).toUpperCase() || '文件'
  return { label, ...NEUTRAL }
}

// 轮流使用的点缀色：给"第几部分""第几段"这样的序号上色
export const POP_CYCLE = ['bg-pop-yellow', 'bg-pop-blue', 'bg-pop-coral', 'bg-pop-green', 'bg-pop-purple', 'bg-pop-pink'] as const
