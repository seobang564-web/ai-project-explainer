// 项目的 8 个学习环节（全景图 → … → 掌握度地图）：名字、颜色、图标、做到哪了。
// 项目详情页两边的"学习路线"和"下一步"卡片、各功能页两边的说明侧栏共用这一份。
import type { ReactNode } from 'react'
import type { OverviewStatus, ProjectDetail } from './api'

export type StepKey = 'overview' | 'features' | 'files' | 'concepts' | 'quiz' | 'defense' | 'tasks' | 'mastery'

// 一个环节长什么样（和项目无关，哪个页面都能用）
export interface StepLook {
  label: string
  color: string // 图标底色（Tailwind 类）
  tint: string // 卡片的浅色底
  icon: ReactNode // 28×28 的线条图标（只有 path，外面的 svg 由使用的地方包）
}

export const STEP_LOOKS: Record<StepKey, StepLook> = {
  overview: {
    label: '全景图',
    color: 'bg-pop-blue',
    tint: 'bg-pop-blue/20',
    icon: (
      <>
        <rect x="3" y="4" width="9" height="7" rx="2" />
        <rect x="16" y="17" width="9" height="7" rx="2" />
        <rect x="16" y="4" width="9" height="7" rx="2" />
        <path d="M12 7.5h4M20.5 11v6M7.5 11v6.5a3 3 0 0 0 3 3H16" />
      </>
    ),
  },
  features: {
    label: '功能追踪',
    color: 'bg-pop-coral',
    tint: 'bg-pop-coral/18',
    icon: (
      <>
        <circle cx="5.5" cy="7" r="2.5" />
        <circle cx="22.5" cy="7" r="2.5" />
        <circle cx="22.5" cy="21" r="2.5" />
        <circle cx="5.5" cy="21" r="2.5" />
        <path d="M8 7h12M22.5 9.5v9M20 21H8" />
      </>
    ),
  },
  files: {
    label: '文件讲解',
    color: 'bg-pop-green',
    tint: 'bg-pop-green/20',
    icon: (
      <>
        <path d="M7 3.5h9l5 5v16H7z" />
        <path d="M16 3.5v5h5M10.5 14h7M10.5 18.5h7" />
      </>
    ),
  },
  concepts: {
    label: '概念清单',
    color: 'bg-pop-purple',
    tint: 'bg-pop-purple/20',
    icon: (
      <>
        <path d="M5 7h3M5 14h3M5 21h3" />
        <path d="M12 7h11M12 14h11M12 21h7" />
      </>
    ),
  },
  quiz: {
    label: '代码出题',
    color: 'bg-pop-yellow',
    tint: 'bg-pop-yellow/28',
    icon: (
      <>
        <rect x="4" y="4" width="20" height="20" rx="5" />
        <path d="M9.5 14.5l3 3 6-7" />
      </>
    ),
  },
  defense: {
    label: '答辩模拟',
    color: 'bg-pop-pink',
    tint: 'bg-pop-pink/20',
    icon: (
      <>
        <path d="M5 6.5h13a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-6l-4.5 4v-4H5z" />
        <path d="M9.5 12h7" />
      </>
    ),
  },
  tasks: {
    label: '小改动任务',
    color: 'bg-pop-green',
    tint: 'bg-pop-green/20',
    icon: (
      <>
        <path d="M17.5 5.5l5 5L11 22l-6 1 1-6z" />
        <path d="M15 8l5 5" />
      </>
    ),
  },
  mastery: {
    label: '掌握度地图',
    color: 'bg-pop-blue',
    tint: 'bg-pop-blue/20',
    icon: (
      <>
        <path d="M4 7.5l6.5-2.5 7 2.5L24 5v15.5L17.5 23l-7-2.5L4 23z" />
        <path d="M10.5 5v15.5M17.5 7.5V23" />
      </>
    ),
  },
}

// done 做过了 / running 正在生成 / todo 还没做（包括上次失败）
export type StepState = 'done' | 'running' | 'todo'

export interface ProjectStep extends StepLook {
  key: StepKey
  to: string
  state: StepState
  // 点"下一步"的大按钮时要不要直接开始生成（和中间入口卡片的规则一致）
  autoStart: boolean
  cta: string // 还没做时按钮上的字
  why: string // 一句话说明做这一步能得到什么
}

function fromStatus(status: OverviewStatus | null): StepState {
  if (status === 'done') return 'done'
  return status === 'running' ? 'running' : 'todo'
}

export function projectSteps(project: ProjectDetail): ProjectStep[] {
  const base = `/projects/${project.id}`
  const step = (key: StepKey, rest: Omit<ProjectStep, 'key' | keyof StepLook>): ProjectStep => ({ key, ...STEP_LOOKS[key], ...rest })
  return [
    step('overview', {
      to: `${base}/overview`,
      state: fromStatus(project.overviewStatus),
      autoStart: project.overviewStatus === null,
      cta: '生成全景图',
      why: '先看懂全貌：有哪些模块，数据怎么流动。',
    }),
    step('features', {
      to: `${base}/features`,
      state: fromStatus(project.featureListStatus),
      autoStart: project.featureListStatus === null,
      cta: '找出功能',
      why: '挑一个功能，看它从界面一路走到数据库。',
    }),
    step('files', {
      to: `${base}/files`,
      state: fromStatus(project.fileGuideStatus),
      autoStart: project.fileGuideStatus === null,
      cta: '生成文件讲解',
      why: '弄清每个文件是干嘛的，和谁有联系。',
    }),
    step('concepts', {
      to: `${base}/concepts`,
      state: fromStatus(project.conceptListStatus),
      autoStart: project.conceptListStatus === null,
      cta: '生成概念清单',
      why: '答辩常问的知识点，先过一遍。',
    }),
    step('quiz', {
      to: `${base}/quiz`,
      state: project.quizRoundCount > 0 ? 'done' : 'todo',
      autoStart: project.quizRoundCount === 0,
      cta: '出第一组题',
      why: '用你自己的代码考考自己，选完马上知道对错。',
    }),
    step('defense', {
      to: `${base}/defense`,
      state: project.defenseCount > 0 ? 'done' : 'todo',
      autoStart: false,
      cta: '去答辩',
      why: 'AI 扮演老师连续追问，提前练练怎么讲。',
    }),
    step('tasks', {
      to: `${base}/tasks`,
      state: project.taskRoundCount > 0 ? 'done' : 'todo',
      autoStart: project.taskRoundCount === 0,
      cta: '布置第一组任务',
      why: '动手改一小段代码，改完马上知道对不对。',
    }),
    step('mastery', {
      to: `${base}/mastery`,
      state: fromStatus(project.masteryMapStatus),
      autoStart: false,
      cta: '打开地图',
      why: '看看哪些模块已经掌握，哪些还是盲区。',
    }),
  ]
}
