import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ApiError,
  getProject,
  type Dependency,
  type ProjectDetail,
  type ProjectFile,
  type SkippedCounts,
  type Technology,
} from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { AppHeader } from '../components/AppHeader'
import { DeleteProjectDialog, TrashIcon } from '../components/DeleteProjectDialog'
import { InfoRail, JourneyRail } from '../components/ProjectRails'
import { EdgeShapes } from '../components/RailShell'
import { formatCompact, formatDate, formatNumber, POP_COLORS } from '../format'
import { useMediaQuery } from '../useMediaQuery'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const NEUTRAL = 'var(--color-line-strong)'

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; project: ProjectDetail }

// 项目详情页：展示导入和解析的结果（统计、语言、技术栈、目录、依赖），以及全景图的入口，不展示代码
export function ProjectPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const cached = (location.state as { cached?: boolean } | null)?.cached === true
  const [state, setState] = useState<State>({ status: 'loading' })
  // 侧栏只在够宽的屏幕上才渲染，窄屏不用白白去查掌握度
  const showRight = useMediaQuery('(min-width: 80rem)')
  const showLeft = useMediaQuery('(min-width: 96rem)')

  useEffect(() => {
    let cancelled = false
    getProject(id)
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', project: data.project })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这个项目' : '项目加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const project = state.status === 'ready' ? state.project : null

  return (
    <div className="min-h-dvh">
      <EdgeShapes />
      <AppHeader widthClass={PAGE_WIDTH} />
      <div className={`mx-auto px-6 sm:px-10 ${PAGE_WIDTH} ${PAGE_GRID}`}>
        {/* 左栏：学习路线（屏幕宽 1536 以上才有） */}
        <aside className="hidden 2xl:block">{project && showLeft && <JourneyRail project={project} />}</aside>

        <main className="min-w-0 pb-24">
          <Link to="/" className="link-underline mt-8 inline-block text-sm">
            ← 我的项目
          </Link>

          {state.status === 'loading' && (
            <p role="status" className="mt-10 text-sm text-muted">
              正在加载项目…
            </p>
          )}
          {state.status === 'error' && (
            <div className="mt-10">
              <h1 className="text-4xl text-ink">{state.message}</h1>
              <p className="mt-3 text-muted">它可能已经被删除了。可以回到首页，看看现在有哪些项目。</p>
            </div>
          )}
          {project && <ProjectView project={project} cached={cached} />}
          {project && <DeleteSection project={project} />}
        </main>

        {/* 右栏：掌握度、下一步（屏幕宽 1280 以上才有） */}
        <aside className="hidden xl:block">{project && showRight && <InfoRail project={project} />}</aside>
      </div>
    </div>
  )
}

// 页面最下面：删除这个项目
function DeleteSection({ project }: { project: ProjectDetail }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  return (
    <section className="mt-16 border-t border-line pt-6">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-muted transition-colors hover:bg-danger/10 hover:text-danger"
      >
        <TrashIcon />
        删除这个项目
      </button>
      <DeleteProjectDialog project={project} open={open} onClose={() => setOpen(false)} onDeleted={() => void navigate('/')} />
    </section>
  )
}

// 页面的宽度：窄屏只有中间一栏（和以前一样）；1280 以上加右栏，1536 以上再加左栏，更宽的屏幕两栏再加宽。
// 顶栏用同一组宽度，这样站名和退出按钮跟下面的内容左右对齐。
const PAGE_WIDTH = 'max-w-5xl xl:max-w-[88.5rem] 2xl:max-w-[104rem] 3xl:max-w-[111rem] 4xl:max-w-[118rem]'
const PAGE_GRID =
  'xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-x-10 2xl:grid-cols-[13rem_minmax(0,1fr)_17rem] 3xl:grid-cols-[16rem_minmax(0,1fr)_20rem] 3xl:gap-x-12 4xl:grid-cols-[20rem_minmax(0,1fr)_23rem]'

function ProjectView({ project, cached }: { project: ProjectDetail; cached: boolean }) {
  // 每种语言固定一个颜色，语言占比条和目录树里的小圆点共用
  const languageColors = useMemo(() => {
    const map = new Map<string, string>()
    project.techStack.languages.forEach((l, i) => map.set(l.name, POP_COLORS[i] ?? NEUTRAL))
    return map
  }, [project.techStack.languages])

  return (
    <>
      <header className="mt-6">
        <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
          <span className={`size-2 rounded-full ${project.source === 'github' ? 'bg-pop-purple' : 'bg-pop-yellow'}`} />
          {project.source === 'github' ? '来自 GitHub' : '来自 zip'} · {formatDate(project.createdAt)}
        </span>
        <AnimatedTitle
          segments={[project.name]}
          className="mt-4 text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
        />
        {project.sourceUrl && (
          <a href={project.sourceUrl} target="_blank" rel="noreferrer" className="link-underline mt-3 inline-block text-sm break-all">
            {project.sourceUrl}
          </a>
        )}
        {cached && (
          <p role="status" className="mt-5 rounded-field bg-pop-green/14 px-4 py-3 text-sm font-medium text-ink">
            这份代码之前导入过，直接用了已有的解析结果，没有重复解析。
          </p>
        )}
      </header>

      <Pipeline project={project} />

      <OverviewEntry project={project} />
      <FeaturesEntry project={project} />
      <FilesEntry project={project} />
      <ConceptsEntry project={project} />
      <QuizEntry project={project} />
      <DefenseEntry project={project} />
      <TasksEntry project={project} />
      <MasteryEntry project={project} />

      <Section title="用了哪些语言" delay={0.1}>
        <LanguageBar project={project} colors={languageColors} />
      </Section>

      <Section title="技术栈" hint="根据依赖文件和特征文件识别，每一项都标了出处，可以自己去核对。" delay={0.15}>
        <TechStack technologies={project.techStack.technologies} />
      </Section>

      <Section
        title="目录结构"
        hint={`已经去掉无关文件。超过约 ${formatNumber(project.chunkMaxTokens)} token 的文件会被切成几块，点一下可以看每块的行号范围。`}
        delay={0.2}
      >
        <FileTree files={project.files} colors={languageColors} />
      </Section>

      <Section title="依赖" hint="项目在依赖文件里声明要用到的第三方库。" delay={0.25}>
        <Dependencies dependencies={project.dependencies} />
      </Section>
    </>
  )
}

// 全景图入口：按钮上的字跟着全景图的状态变
const OVERVIEW_ENTRY = {
  none: { text: '让 AI 读一遍代码，画出模块、数据流和技术选型。大约需要一两分钟。', button: '生成全景图' },
  running: { text: 'AI 正在读这个项目，可以进去看进度。', button: '查看进度' },
  done: { text: '已经生成好了：模块、数据流、技术选型，都标了对应的代码位置。', button: '查看全景图' },
  failed: { text: '上次没有生成成功，可以进去重试。', button: '去重试' },
} as const

function OverviewEntry({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  const status = project.overviewStatus ?? 'none'
  const entry = OVERVIEW_ENTRY[status]
  return (
    <motion.section
      aria-label="项目全景图"
      className="mt-6 flex flex-col gap-5 rounded-card border-2 border-ink bg-paper p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
      initial={reduce ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: reduce ? 0 : 0.05 }}
    >
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-pop-blue">
          <svg viewBox="0 0 28 28" className="size-7" fill="none" stroke="var(--color-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="9" height="7" rx="2" />
            <rect x="16" y="17" width="9" height="7" rx="2" />
            <rect x="16" y="4" width="9" height="7" rx="2" />
            <path d="M12 7.5h4M20.5 11v6M7.5 11v6.5a3 3 0 0 0 3 3H16" />
          </svg>
        </span>
        <div>
          <h2 className="text-2xl text-ink">项目全景图</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">{entry.text}</p>
        </div>
      </div>
      <motion.div
        className="shrink-0"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.94 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      >
        <Link
          to={`/projects/${project.id}/overview`}
          state={status === 'none' ? { autoStart: true } : undefined}
          className="inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper"
        >
          {entry.button}
        </Link>
      </motion.div>
    </motion.section>
  )
}

const FEATURES_ENTRY = {
  none: { text: '选一个功能（比如"登录"），看它从界面到接口、数据库再返回的完整链路，每一步都配上对应的代码。', button: '找出功能' },
  running: { text: 'AI 正在找这个项目有哪些功能，可以进去看进度。', button: '查看进度' },
  done: { text: '功能清单已经列好了。选一个功能，看它的完整链路和每一步对应的代码。', button: '选一个功能' },
  failed: { text: '上次没能列出功能，可以进去重试，或者自己输入一个功能名。', button: '去看看' },
} as const

function FeaturesEntry({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  const status = project.featureListStatus ?? 'none'
  const entry = FEATURES_ENTRY[status]
  return (
    <motion.section
      aria-label="按功能追踪"
      className="mt-4 flex flex-col gap-5 rounded-card border-2 border-ink bg-paper p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
      initial={reduce ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: reduce ? 0 : 0.1 }}
    >
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-pop-coral">
          <svg viewBox="0 0 28 28" className="size-7" fill="none" stroke="var(--color-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="5.5" cy="7" r="2.5" />
            <circle cx="22.5" cy="7" r="2.5" />
            <circle cx="22.5" cy="21" r="2.5" />
            <circle cx="5.5" cy="21" r="2.5" />
            <path d="M8 7h12M22.5 9.5v9M20 21H8" />
          </svg>
        </span>
        <div>
          <h2 className="text-2xl text-ink">按功能追踪</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">{entry.text}</p>
        </div>
      </div>
      <motion.div
        className="shrink-0"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.94 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      >
        <Link
          to={`/projects/${project.id}/features`}
          state={status === 'none' ? { autoStart: true } : undefined}
          className="inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper"
        >
          {entry.button}
        </Link>
      </motion.div>
    </motion.section>
  )
}

// 文件讲解入口：每个文件是干嘛的、和谁有联系，还能选几行代码提问
const FILES_ENTRY = {
  none: { text: '每个文件是干嘛的、哪个文件和哪个文件有联系，还可以选中几行代码问 AI 是什么意思。', button: '生成文件讲解' },
  running: { text: 'AI 正在读每个文件，大约需要一分钟。', button: '查看进度' },
  done: { text: '每个文件的说明和文件之间的联系已经整理好了，可以点开文件、选几行代码提问。', button: '查看文件讲解' },
  failed: { text: '上次生成失败了，可以进去重试。', button: '去重试' },
} as const

function FilesEntry({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  const status = project.fileGuideStatus ?? 'none'
  const entry = FILES_ENTRY[status]
  return (
    <motion.section
      aria-label="文件讲解"
      className="mt-4 flex flex-col gap-5 rounded-card border-2 border-ink bg-paper p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
      initial={reduce ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: reduce ? 0 : 0.15 }}
    >
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-pop-green">
          <svg viewBox="0 0 28 28" className="size-7" fill="none" stroke="var(--color-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 3.5h9l5 5v16H7z" />
            <path d="M16 3.5v5h5M10.5 14h7M10.5 18.5h7" />
          </svg>
        </span>
        <div>
          <h2 className="text-2xl text-ink">文件讲解</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">{entry.text}</p>
        </div>
      </div>
      <motion.div
        className="shrink-0"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.94 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      >
        <Link
          to={`/projects/${project.id}/files`}
          state={status === 'none' ? { autoStart: true } : undefined}
          className="inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper"
        >
          {entry.button}
        </Link>
      </motion.div>
    </motion.section>
  )
}

// 概念清单、出题、答辩模拟三个入口长得一样，共用这一个卡片
function EntryCard({
  label,
  text,
  button,
  to,
  autoStart,
  color,
  delay,
  icon,
}: {
  label: string
  text: string
  button: string
  to: string
  autoStart: boolean
  color: string
  delay: number
  icon: ReactNode
}) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      aria-label={label}
      className="mt-4 flex flex-col gap-5 rounded-card border-2 border-ink bg-paper p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
      initial={reduce ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: reduce ? 0 : delay }}
    >
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${color}`}>
          <svg viewBox="0 0 28 28" className="size-7" fill="none" stroke="var(--color-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            {icon}
          </svg>
        </span>
        <div>
          <h2 className="text-2xl text-ink">{label}</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">{text}</p>
        </div>
      </div>
      <motion.div
        className="shrink-0"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.94 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      >
        <Link to={to} state={autoStart ? { autoStart: true } : undefined} className="inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper">
          {button}
        </Link>
      </motion.div>
    </motion.section>
  )
}

// 概念清单入口：项目涉及哪些知识点，每个知识点在代码的哪里
const CONCEPTS_ENTRY = {
  none: { text: '这个项目涉及哪些知识点（比如 JWT、ORM、状态管理），每个知识点是什么、出现在代码的哪里。', button: '生成概念清单' },
  running: { text: 'AI 正在找这个项目的知识点，可以进去看进度。', button: '查看进度' },
  done: { text: '知识点已经列好了，每个都能点到代码里对应的位置。', button: '查看概念清单' },
  failed: { text: '上次生成失败了，可以进去重试。', button: '去重试' },
} as const

function ConceptsEntry({ project }: { project: ProjectDetail }) {
  const status = project.conceptListStatus ?? 'none'
  const entry = CONCEPTS_ENTRY[status]
  return (
    <EntryCard
      label="概念清单"
      text={entry.text}
      button={entry.button}
      to={`/projects/${project.id}/concepts`}
      autoStart={status === 'none'}
      color="bg-pop-purple"
      delay={0.2}
      icon={
        <>
          <path d="M5 7h3M5 14h3M5 21h3" />
          <path d="M12 7h11M12 14h11M12 21h7" />
        </>
      }
    />
  )
}

// 出题入口：基于自己的代码做选择题
function QuizEntry({ project }: { project: ProjectDetail }) {
  const started = project.quizRoundCount > 0
  return (
    <EntryCard
      label="针对代码出题"
      text={
        started
          ? `已经出过 ${project.quizRoundCount} 组题。可以接着做，或者再出一组。`
          : 'AI 指着你自己的代码出选择题，比如“删掉这几行会发生什么”。选完马上知道对错和原因。'
      }
      button={started ? '继续做题' : '出第一组题'}
      to={`/projects/${project.id}/quiz`}
      autoStart={!started}
      color="bg-pop-yellow"
      delay={0.25}
      icon={
        <>
          <rect x="4" y="4" width="20" height="20" rx="5" />
          <path d="M9.5 14.5l3 3 6-7" />
        </>
      }
    />
  )
}

// 答辩模拟入口：AI 扮演老师连续追问
function DefenseEntry({ project }: { project: ProjectDetail }) {
  const started = project.defenseCount > 0
  return (
    <EntryCard
      label="答辩模拟"
      text={
        started
          ? `已经开过 ${project.defenseCount} 场。可以继续没答完的那一场、回看点评，或者再来一场。`
          : 'AI 扮演答辩老师连续追问，你打字回答。答不上来时给你要点，并带你回到对应代码的讲解。'
      }
      button={started ? '进入答辩模拟' : '去答辩'}
      to={`/projects/${project.id}/defense`}
      autoStart={false}
      color="bg-pop-pink"
      delay={0.3}
      icon={
        <>
          <path d="M5 6.5h13a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-6l-4.5 4v-4H5a0 0 0 0 1 0 0z" />
          <path d="M9.5 12h7" />
        </>
      }
    />
  )
}

function Section({ title, hint, delay, children }: { title: string; hint?: string; delay: number; children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      className="mt-14"
      initial={reduce ? false : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: reduce ? 0 : delay }}
    >
      <h2 className="text-2xl text-ink">{title}</h2>
      {hint && <p className="mt-1.5 max-w-2xl text-sm text-muted">{hint}</p>}
      <div className="mt-5">{children}</div>
    </motion.section>
  )
}

// ---------- 导入流程图解 ----------

// 数字从 0 滚动到目标值（先快后慢，约 0.9 秒）
function CountUp({ value }: { value: number }) {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (reduce) return
    let frame = 0
    let start: number | null = null
    const tick = (now: number) => {
      start ??= now
      const t = Math.min(1, (now - start) / 900)
      setShown(Math.round(value * (1 - (1 - t) ** 3)))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, reduce])
  return <>{formatCompact(reduce ? value : shown)}</>
}

const SKIP_LABELS: Record<keyof SkippedCounts, string> = {
  ignoredDir: '依赖和构建目录里的文件',
  ignoredFile: '锁文件、日志、.env 等',
  binary: '图片等二进制文件',
  tooLarge: '超过大小上限的文件（单个超过 5MB）',
  generated: '压缩或生成的代码',
  encoding: '无法识别编码的文件',
  overLimit: '超出数量或总大小上限的文件',
}

function Pipeline({ project }: { project: ProjectDetail }) {
  const reduce = useReducedMotion()
  const steps = [
    { value: project.fileCount + project.skippedCount, unit: '个', label: '压缩包里的文件', color: 'bg-pop-blue' },
    { value: project.skippedCount, unit: '个', label: '跳过的无关文件', color: 'bg-pop-coral' },
    { value: project.fileCount, unit: '个', label: `保留下来的文件，共 ${formatNumber(project.totalLines)} 行`, color: 'bg-pop-yellow' },
    { value: project.chunkCount, unit: '块', label: `切分后的代码块，约 ${formatCompact(project.totalTokens)} token`, color: 'bg-pop-green' },
  ]
  const skippedParts = (Object.keys(SKIP_LABELS) as (keyof SkippedCounts)[]).filter((k) => (project.skipped[k] ?? 0) > 0)

  return (
    <section aria-label="导入结果" className="mt-10 rounded-card bg-surface p-6 sm:p-8">
      <ol className="grid gap-6 sm:grid-cols-4 sm:gap-0">
        {steps.map((s, i) => (
          <motion.li
            key={s.label}
            className="relative flex items-center gap-4 sm:block"
            initial={reduce ? false : { opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 16, delay: reduce ? 0 : 0.15 + i * 0.12 }}
          >
            {/* 连到下一步的线（宽屏横着，窄屏不画） */}
            {i < steps.length - 1 && (
              <motion.span
                aria-hidden="true"
                className="absolute top-6 left-12 hidden h-1 w-[calc(100%-3rem)] origin-left rounded-full bg-ink/15 sm:block"
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.35, ease: 'easeOut', delay: reduce ? 0 : 0.3 + i * 0.12 }}
              />
            )}
            <span
              className={`relative flex size-12 shrink-0 items-center justify-center rounded-full font-display text-lg font-bold text-ink ${s.color}`}
            >
              {i + 1}
            </span>
            <div className="sm:mt-4 sm:pr-4">
              <p className="font-display text-3xl leading-none font-bold text-ink">
                <CountUp value={s.value} />
                <span className="ml-1 text-base font-semibold text-muted">{s.unit}</span>
              </p>
              <p className="mt-1.5 text-sm text-muted">{s.label}</p>
            </div>
          </motion.li>
        ))}
      </ol>

      {skippedParts.length > 0 && (
        <p className="mt-6 border-t border-ink/10 pt-4 text-sm text-muted">
          跳过的文件：
          {skippedParts.map((k, i) => (
            <span key={k}>
              {i > 0 && '，'}
              {SKIP_LABELS[k]} <span className="font-semibold text-ink">{formatNumber(project.skipped[k] ?? 0)}</span> 个
            </span>
          ))}
          。
        </p>
      )}
    </section>
  )
}

// ---------- 语言占比 ----------

// 占比：保留一位小数；太小或接近 100% 时不显示成 0% / 100%
function formatPercent(ratio: number): string {
  if (ratio >= 1) return '100%'
  const pct = ratio * 100
  if (pct < 0.1) return '<0.1%'
  if (pct > 99.9) return '>99.9%'
  return `${pct.toFixed(1).replace(/\.0$/, '')}%`
}

function LanguageBar({ project, colors }: { project: ProjectDetail; colors: Map<string, string> }) {
  const reduce = useReducedMotion()
  const languages = project.techStack.languages
  const total = languages.reduce((sum, l) => sum + l.lines, 0)
  if (languages.length === 0 || total === 0) {
    return <p className="text-sm text-muted">没有识别出编程语言（项目里可能只有文档或配置文件）。</p>
  }
  return (
    <div>
      <div
        role="img"
        aria-label={`语言占比：${languages.map((l) => `${l.name} ${formatPercent(l.lines / total)}`).join('，')}`}
        className="flex h-6 gap-1 overflow-hidden rounded-full"
      >
        {languages.map((l, i) => (
          <motion.span
            key={l.name}
            className="h-full origin-left rounded-full"
            style={{ backgroundColor: colors.get(l.name) ?? NEUTRAL, flexGrow: l.lines, minWidth: 6 }}
            initial={reduce ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ ...spring, delay: reduce ? 0 : 0.2 + i * 0.07 }}
          />
        ))}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {languages.map((l) => (
          <li key={l.name} className="flex items-center gap-2">
            <span className="size-3 rounded-full" style={{ backgroundColor: colors.get(l.name) ?? NEUTRAL }} />
            <span className="font-semibold text-ink">{l.name}</span>
            <span className="text-muted">
              {formatPercent(l.lines / total)} · {formatNumber(l.files)} 个文件 ·{' '}
              {formatNumber(l.lines)} 行
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------- 技术栈 ----------

const CATEGORY_COLORS: Record<string, string> = {
  前端: 'bg-pop-blue',
  后端: 'bg-pop-coral',
  数据库: 'bg-pop-green',
  构建与工具: 'bg-pop-yellow',
  测试: 'bg-pop-purple',
  'AI 与数据': 'bg-pop-pink',
  桌面与移动端: 'bg-pop-blue',
}

function evidenceText(e: Technology['evidence']) {
  return e.line ? `${e.path} 第 ${e.line} 行` : e.path
}

function TechStack({ technologies }: { technologies: Technology[] }) {
  const reduce = useReducedMotion()
  if (technologies.length === 0) {
    return <p className="text-sm text-muted">没有识别出常见的框架或工具。</p>
  }
  const groups = new Map<string, Technology[]>()
  for (const t of technologies) groups.set(t.category, [...(groups.get(t.category) ?? []), t])

  // 每一项在整个列表里的序号，用来让它们依次出现
  const order = new Map(technologies.map((t, i) => [t.name, i]))
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {[...groups.entries()].map(([category, items]) => (
        <div key={category} className="rounded-card border border-line p-5">
          <h3 className="flex items-center gap-2 text-base text-ink">
            <span className={`size-3 rounded-full ${CATEGORY_COLORS[category] ?? 'bg-line-strong'}`} />
            {category}
          </h3>
          <ul className="mt-3 space-y-2.5">
            {items.map((t) => (
              <motion.li
                key={t.name}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5"
                initial={reduce ? false : { opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...spring, delay: reduce ? 0 : 0.25 + Math.min(order.get(t.name) ?? 0, 14) * 0.04 }}
              >
                <span className="rounded-full bg-surface px-3 py-1 text-sm font-semibold text-ink">{t.name}</span>
                <span className="text-xs break-all text-muted">出处：{evidenceText(t.evidence)}</span>
              </motion.li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

// ---------- 目录树 ----------

interface DirNode {
  name: string
  path: string
  dirs: DirNode[]
  files: ProjectFile[]
  fileCount: number
}

function buildTree(files: ProjectFile[]): DirNode {
  const root: DirNode = { name: '', path: '', dirs: [], files: [], fileCount: 0 }
  for (const file of files) {
    const parts = file.path.split('/')
    let node = root
    node.fileCount++
    for (const part of parts.slice(0, -1)) {
      let next = node.dirs.find((d) => d.name === part)
      if (!next) {
        next = { name: part, path: node.path ? `${node.path}/${part}` : part, dirs: [], files: [], fileCount: 0 }
        node.dirs.push(next)
      }
      next.fileCount++
      node = next
    }
    node.files.push(file)
  }
  return root
}

function FileTree({ files, colors }: { files: ProjectFile[]; colors: Map<string, string> }) {
  const root = useMemo(() => buildTree(files), [files])
  // 文件不多时全部展开；多的时候只展开第一层
  const expandAll = files.length <= 60
  return (
    <div className="rounded-card border border-line p-3 sm:p-4">
      <DirContents node={root} depth={0} colors={colors} expandAll={expandAll} />
    </div>
  )
}

function DirContents({ node, depth, colors, expandAll }: { node: DirNode; depth: number; colors: Map<string, string>; expandAll: boolean }) {
  return (
    <ul>
      {node.dirs.map((dir) => (
        <DirRow key={dir.path} dir={dir} depth={depth} colors={colors} expandAll={expandAll} />
      ))}
      {node.files.map((file) => (
        <FileRow key={file.id} file={file} depth={depth} colors={colors} />
      ))}
    </ul>
  )
}

const rowClass =
  'flex w-full items-center gap-2.5 rounded-xl py-1.5 pr-3 text-left text-sm transition-colors hover:bg-surface'

function Chevron({ open }: { open: boolean }) {
  return (
    <motion.svg viewBox="0 0 16 16" className="size-3.5 shrink-0 text-muted" aria-hidden="true" animate={{ rotate: open ? 90 : 0 }} transition={spring}>
      <path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </motion.svg>
  )
}

function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          className="overflow-hidden"
          initial={reduce ? false : { height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={reduce ? undefined : { height: 0, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function DirRow({ dir, depth, colors, expandAll }: { dir: DirNode; depth: number; colors: Map<string, string>; expandAll: boolean }) {
  const [open, setOpen] = useState(expandAll || depth === 0)
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={rowClass} style={{ paddingLeft: 8 + depth * 20 }}>
        <Chevron open={open} />
        <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden="true">
          <path d="M4 14a5 5 0 0 1 5-5h9l5 5h16a5 5 0 0 1 5 5v17a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="var(--color-pop-yellow)" />
        </svg>
        <span className="min-w-0 truncate font-semibold text-ink">{dir.name}</span>
        <span className="ml-auto shrink-0 text-xs text-muted">{formatNumber(dir.fileCount)} 个文件</span>
      </button>
      <Collapse open={open}>
        <DirContents node={dir} depth={depth + 1} colors={colors} expandAll={expandAll} />
      </Collapse>
    </li>
  )
}

function FileRow({ file, depth, colors }: { file: ProjectFile; depth: number; colors: Map<string, string> }) {
  const [open, setOpen] = useState(false)
  const name = file.path.slice(file.path.lastIndexOf('/') + 1)
  const multi = file.chunks.length > 1
  const indent = 8 + depth * 20

  const inner = (
    <>
      {multi ? <Chevron open={open} /> : <span className="size-3.5 shrink-0" />}
      <span
        className="size-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: colors.get(file.language) ?? 'var(--color-surface-strong)' }}
      />
      <span className="min-w-0 truncate text-ink">{name}</span>
      <span className="hidden shrink-0 text-xs text-muted sm:inline">{file.language}</span>
      {multi && (
        <span className="shrink-0 rounded-full bg-pop-green/18 px-2 py-0.5 text-xs font-semibold text-ink">
          切成 {file.chunks.length} 块
        </span>
      )}
      <span className="ml-auto shrink-0 text-xs text-muted">{formatNumber(file.lineCount)} 行</span>
    </>
  )

  if (!multi) {
    return (
      <li className={rowClass} style={{ paddingLeft: indent }}>
        {inner}
      </li>
    )
  }
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={rowClass} style={{ paddingLeft: indent }}>
        {inner}
      </button>
      <Collapse open={open}>
        <div className="pt-1 pr-3 pb-3" style={{ paddingLeft: indent + 26 }}>
          {/* 每一段的宽度对应这一块的行数 */}
          <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
            {file.chunks.map((c) => (
              <span
                key={c.index}
                className="h-full rounded-full"
                style={{ flexGrow: c.endLine - c.startLine + 1, backgroundColor: POP_COLORS[c.index % POP_COLORS.length] }}
              />
            ))}
          </div>
          <ol className="mt-3 flex flex-wrap gap-2">
            {file.chunks.map((c) => (
              <li key={c.index} className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs text-ink">
                <span className="size-2 rounded-full" style={{ backgroundColor: POP_COLORS[c.index % POP_COLORS.length] }} />
                第 {formatNumber(c.startLine)}–{formatNumber(c.endLine)} 行
                <span className="text-muted">约 {formatNumber(c.tokenEstimate)} token</span>
              </li>
            ))}
          </ol>
        </div>
      </Collapse>
    </li>
  )
}

// ---------- 依赖 ----------

const ECOSYSTEM_LABELS: Record<string, string> = {
  npm: 'npm',
  pip: 'Python',
  maven: 'Maven',
  gradle: 'Gradle',
  go: 'Go',
  cargo: 'Rust',
  composer: 'PHP',
}

function Dependencies({ dependencies }: { dependencies: Dependency[] }) {
  if (dependencies.length === 0) {
    return <p className="text-sm text-muted">没有找到依赖文件（如 package.json、requirements.txt、pom.xml）。</p>
  }
  const groups = new Map<string, Dependency[]>()
  for (const d of dependencies) groups.set(d.manifest, [...(groups.get(d.manifest) ?? []), d])
  return (
    <div className="space-y-4">
      {[...groups.entries()].map(([manifest, items]) => (
        <DependencyGroup key={manifest} manifest={manifest} items={items} />
      ))}
    </div>
  )
}

const PREVIEW = 8

function DependencyGroup({ manifest, items }: { manifest: string; items: Dependency[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, PREVIEW)
  return (
    <div className="rounded-card border border-line p-5">
      <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-ink">
        <span className="break-all">{manifest}</span>
        <span className="rounded-full bg-surface px-2.5 py-0.5 font-sans text-xs font-semibold text-muted">
          {ECOSYSTEM_LABELS[items[0]!.ecosystem] ?? items[0]!.ecosystem} · {items.length} 个
        </span>
      </h3>
      <ul className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {shown.map((d) => (
          <li key={`${d.kind}:${d.name}`} className="flex min-w-0 items-baseline gap-2 text-sm">
            <span className="min-w-0 truncate font-semibold text-ink" title={d.name}>
              {d.name}
            </span>
            {d.version && <span className="shrink-0 text-muted">{d.version}</span>}
            {d.kind === 'dev' && (
              <span className="shrink-0 rounded-full bg-pop-yellow/30 px-2 py-0.5 text-xs font-semibold text-ink">开发用</span>
            )}
            {d.line && <span className="ml-auto shrink-0 text-xs text-muted">第 {d.line} 行</span>}
          </li>
        ))}
      </ul>
      {items.length > PREVIEW && (
        <button type="button" onClick={() => setAll((v) => !v)} className="link-underline mt-4 text-sm">
          {all ? '收起' : `显示全部 ${items.length} 个`}
        </button>
      )}
    </div>
  )
}

// 小改动任务入口：自己动手改一小段代码，AI 检查改得对不对
function TasksEntry({ project }: { project: ProjectDetail }) {
  const started = project.taskRoundCount > 0
  return (
    <EntryCard
      label="小改动任务"
      text={
        started
          ? `已经布置过 ${project.taskRoundCount} 组任务。可以接着改，或者再布置一组。`
          : 'AI 布置几个小任务，比如“给这个接口加一个字段”。你自己动手改，改完 AI 告诉你对不对、差在哪一行。'
      }
      button={started ? '继续做任务' : '布置第一组任务'}
      to={`/projects/${project.id}/tasks`}
      autoStart={!started}
      color="bg-pop-green"
      delay={0.35}
      icon={
        <>
          <path d="M17.5 5.5l5 5L11 22l-6 1 1-6z" />
          <path d="M15 8l5 5" />
        </>
      }
    />
  )
}

// 掌握度地图入口：哪些模块已经掌握、哪些是盲区
function MasteryEntry({ project }: { project: ProjectDetail }) {
  const ready = project.overviewStatus === 'done'
  return (
    <EntryCard
      label="掌握度地图"
      text={
        ready
          ? '一张小岛地图：答对的题、答辩里讲清楚的问题、改出来的任务，会让对应模块的雾散开。盲区一眼就能看到，还能导出成答辩准备材料。'
          : '一张小岛地图，显示哪些模块已经掌握、哪些是盲区。地图上的模块来自项目全景图，所以要先生成全景图。'
      }
      button={ready ? '打开地图' : '查看地图'}
      to={`/projects/${project.id}/mastery`}
      autoStart={false}
      color="bg-pop-blue"
      delay={0.4}
      icon={
        <>
          <path d="M4 7.5l6.5-2.5 7 2.5L24 5v15.5L17.5 23l-7-2.5L4 23z" />
          <path d="M10.5 5v15.5M17.5 7.5V23" />
        </>
      }
    />
  )
}
