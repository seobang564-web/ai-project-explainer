import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import { listProjects, type ImportResponse, type ProjectSummary } from '../api'
import { openDialog, useApiKeyStatus } from '../appState'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { DeleteProjectDialog, TrashIcon } from '../components/DeleteProjectDialog'
import { AppHeader } from '../components/AppHeader'
import { FloatingShapes, type ShapeSpec } from '../components/FloatingShapes'
import { ImportCard } from '../components/ImportCard'
import { SHAPES as ICONS, type ShapeKind } from '../components/Shapes'
import { formatDate, formatNumber } from '../format'
import { useHosted } from '../session'

const STAGES: { n: string; title: string; text: string; icon: ShapeKind; tint: string }[] = [
  { n: '01', title: '看懂全貌', text: '架构图、模块关系和数据流。', icon: 'nodes', tint: 'bg-pop-blue/12' },
  { n: '02', title: '深入细节', text: '从模块到文件、函数，逐级讲解。', icon: 'magnifier', tint: 'bg-pop-coral/12' },
  { n: '03', title: '验证理解', text: '答辩模拟和针对你代码的提问。', icon: 'check', tint: 'bg-pop-green/14' },
]

// 标题区右侧的漂浮图形；窄屏只保留右上角几个小的
const SHAPES: ShapeSpec[] = [
  { kind: 'folder', top: '10%', left: '70%', size: 64, depth: 0.6, rotate: -8 },
  { kind: 'braces', top: '6%', left: 'calc(100% - 64px)', size: 48, depth: 0.9, rotate: 10, mobile: true },
  { kind: 'sparkle', top: '44%', left: '80%', size: 34, depth: 1.2 },
  { kind: 'question', top: '58%', left: '90%', size: 56, depth: 0.7, rotate: 6 },
  { kind: 'dot', top: '34%', left: '93%', size: 14, depth: 1.3 },
  { kind: 'sparkle', top: '20%', left: 'calc(100% - 104px)', size: 22, depth: 1.1, mobile: true },
]

// 项目卡片左上角图标的底色，按顺序轮流用
const CARD_TINTS = ['bg-pop-yellow/20', 'bg-pop-blue/14', 'bg-pop-coral/14', 'bg-pop-green/16', 'bg-pop-purple/14']

type ListState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; projects: ProjectSummary[] }

// 首页：导入项目 + 已导入的项目列表
export function HomePage() {
  const reduce = useReducedMotion()
  const hosted = useHosted()
  const navigate = useNavigate()
  const [list, setList] = useState<ListState>({ status: 'loading' })
  const [toDelete, setToDelete] = useState<ProjectSummary | null>(null)
  const apiKey = useApiKeyStatus()

  useEffect(() => {
    let cancelled = false
    listProjects()
      .then((data) => {
        if (!cancelled) setList({ status: 'ready', projects: data.projects })
      })
      .catch((err: unknown) => {
        if (!cancelled) setList({ status: 'error', message: err instanceof Error ? err.message : '加载失败' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  // 导入成功后直接进入项目详情页；cached 表示这份代码之前导入过
  function handleImported(result: ImportResponse) {
    void navigate(`/projects/${result.project.id}`, { state: { cached: result.cached } })
  }

  const projects = list.status === 'ready' ? list.projects : []
  const empty = list.status === 'ready' && projects.length === 0

  return (
    <div className="min-h-dvh">
      <AppHeader />

      <main className="mx-auto max-w-5xl px-6 pb-20 sm:px-10">
        <section className="relative py-12 sm:py-16">
          <FloatingShapes shapes={SHAPES} baseDelay={0.3} />
          <div className="relative max-w-xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
              <span className="size-2 rounded-full bg-pop-yellow" />
              {hosted ? '项目只有你自己能看到' : '在你自己的电脑上运行'}
            </span>
            <AnimatedTitle
              segments={['导入', '你的项目']}
              delay={0.05}
              className="mt-5 text-[2.5rem] leading-[1.1] text-ink sm:text-6xl"
            />
            <p className="mt-5 text-lg text-muted">
              导入一个你用 AI 做出来的项目，我们会带你先看懂全貌，再深入细节，最后检验你是不是真的懂了。
            </p>
          </div>
        </section>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 22, delay: reduce ? 0 : 0.2 }}
        >
          <ImportCard onImported={handleImported} />
        </motion.div>

        {/* 还没填 API key 时的提醒：导入不需要 key，生成讲解才需要 */}
        {apiKey && !apiKey.configured && (
          <motion.div
            role="status"
            className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card bg-pop-yellow/25 px-5 py-4"
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 22, delay: reduce ? 0 : 0.35 }}
          >
            <span aria-hidden="true" className="block size-9 shrink-0 [&>svg]:size-full">
              {ICONS.braces}
            </span>
            <p className="min-w-0 flex-1 text-ink">
              <span className="font-display font-bold">还差一步：填上 AI 服务的 API key。</span>{' '}
              <span className="text-ink/75">现在就可以导入项目，但生成讲解之前需要它。</span>
            </p>
            <motion.button
              type="button"
              onClick={() => openDialog('settings')}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 420, damping: 20 }}
              className="shrink-0 rounded-full bg-ink px-5 py-2 font-semibold text-paper"
            >
              去填
            </motion.button>
          </motion.div>
        )}

        {list.status === 'loading' && (
          <p role="status" className="mt-12 text-sm text-muted">
            正在加载项目…
          </p>
        )}
        {list.status === 'error' && (
          <p role="alert" className="mt-12 rounded-field bg-danger/8 px-4 py-3 text-sm font-medium text-danger">
            项目列表加载失败：{list.message}
          </p>
        )}

        {projects.length > 0 && (
          <section className="mt-14">
            <h2 className="text-2xl text-ink">
              已导入 <span className="text-muted">{projects.length}</span>
            </h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2">
              {projects.map((p, i) => (
                <motion.li
                  key={p.id}
                  className="relative"
                  initial={reduce ? false : { opacity: 0, y: 24, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  whileHover={reduce ? undefined : { y: -6 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20, delay: reduce ? 0 : Math.min(i, 8) * 0.06 }}
                >
                  <ProjectCard project={p} tint={CARD_TINTS[i % CARD_TINTS.length]!} />
                  {/* 卡片整个是一个链接，按钮不能放在链接里面，所以叠在卡片右上角 */}
                  <button
                    type="button"
                    onClick={() => setToDelete(p)}
                    aria-label={`删除 ${p.name}`}
                    title="删除这个项目"
                    className="absolute top-4 right-4 flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                  >
                    <TrashIcon />
                  </button>
                </motion.li>
              ))}
            </ul>
          </section>
        )}
        {toDelete && (
          <DeleteProjectDialog
            project={toDelete}
            open
            onClose={() => setToDelete(null)}
            onDeleted={() => {
              const id = toDelete.id
              setToDelete(null)
              setList((l) => (l.status === 'ready' ? { ...l, projects: l.projects.filter((x) => x.id !== id) } : l))
            }}
          />
        )}

        {empty && (
          <ol className="mt-14 grid gap-4 sm:grid-cols-3">
            {STAGES.map((s, i) => (
              <motion.li
                key={s.n}
                className="group rounded-card bg-surface p-6"
                initial={reduce ? false : { opacity: 0, y: 32, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                whileHover={reduce ? undefined : { y: -8 }}
                transition={{ type: 'spring', stiffness: 300, damping: 18, delay: reduce ? 0 : 0.1 + i * 0.1 }}
              >
                <div className="flex items-center justify-between">
                  <span className={`flex size-12 items-center justify-center rounded-2xl ${s.tint}`}>
                    <span
                      aria-hidden="true"
                      className="block size-7 transition-transform duration-300 ease-out group-hover:-rotate-12 group-hover:scale-110 [&>svg]:size-full"
                    >
                      {ICONS[s.icon]}
                    </span>
                  </span>
                  <span className="font-display text-sm font-bold text-muted">{s.n}</span>
                </div>
                <h2 className="mt-5 text-xl text-ink">{s.title}</h2>
                <p className="mt-1.5 text-sm text-muted">{s.text}</p>
              </motion.li>
            ))}
          </ol>
        )}
      </main>
    </div>
  )
}

function ProjectCard({ project, tint }: { project: ProjectSummary; tint: string }) {
  const techs = project.techStack.technologies.map((t) => t.name)
  // 没识别出框架时，退而显示主要语言
  const tags = (techs.length > 0 ? techs : project.techStack.languages.map((l) => l.name)).slice(0, 4)
  const more = Math.max(0, (techs.length > 0 ? techs.length : project.techStack.languages.length) - tags.length)

  return (
    <Link
      to={`/projects/${project.id}`}
      className="group block h-full rounded-card border border-line bg-paper p-6 transition-colors hover:border-ink"
    >
      <div className="flex items-start gap-4">
        <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${tint}`}>
          <span
            aria-hidden="true"
            className="block size-7 transition-transform duration-300 ease-out group-hover:-rotate-12 group-hover:scale-110 [&>svg]:size-full"
          >
            {ICONS.folder}
          </span>
        </span>
        <div className="min-w-0 flex-1 pr-8">
          <h3 className="truncate text-xl text-ink" title={project.name}>
            {project.name}
          </h3>
          <p className="mt-0.5 text-sm text-muted">
            {project.source === 'github' ? '来自 GitHub' : '来自 zip'} · {formatDate(project.createdAt)}
          </p>
        </div>
      </div>

      {tags.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2">
          {tags.map((t) => (
            <li key={t} className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
              {t}
            </li>
          ))}
          {more > 0 && <li className="rounded-full px-1 py-1 text-xs font-semibold text-muted">+{more}</li>}
        </ul>
      )}

      <p className="mt-5 text-sm text-muted">
        <span className="font-semibold text-ink">{formatNumber(project.fileCount)}</span> 个文件 ·{' '}
        <span className="font-semibold text-ink">{formatNumber(project.totalLines)}</span> 行 ·{' '}
        <span className="font-semibold text-ink">{formatNumber(project.chunkCount)}</span> 个代码块
      </p>
    </Link>
  )
}
