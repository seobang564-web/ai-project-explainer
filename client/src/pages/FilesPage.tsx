import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ApiError,
  askFileQuestion,
  getFileContent,
  getGuide,
  getProject,
  QUESTION_MAX,
  startGuide,
  type FileAnswer,
  type FileContent,
  type FileGuide,
  type GuideFile,
} from '../api'
import { AnimatedTitle } from '../components/AnimatedTitle'
import { AppHeader } from '../components/AppHeader'
import { CodeViewer, type LineRange } from '../components/CodeViewer'
import { FloatingShapes, type ShapeSpec } from '../components/FloatingShapes'
import { FailedCard, PrimaryButton, ProgressSteps, type ProgressStep } from '../components/GenerationCards'
import { RelationDiagram } from '../components/RelationDiagram'
import { RichText } from '../components/RichText'
import { SHAPES as ICONS, type ShapeKind } from '../components/Shapes'
import { fileKind, POP_CYCLE } from '../fileKinds'
import { formatNumber } from '../format'
import { rangeText, splitLead, splitSentences } from '../text'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const bouncy = { type: 'spring', stiffness: 420, damping: 16 } as const
const POLL_MS = 2000

// 标题右边漂浮的小图形（纯装饰，窄屏不显示）
const HERO_SHAPES: ShapeSpec[] = [
  { kind: 'folder', top: '4%', left: '62%', size: 58, depth: 0.6, rotate: -8, show: 'hidden md:block' },
  { kind: 'nodes', top: '40%', left: '74%', size: 62, depth: 0.9, rotate: 6, show: 'hidden md:block' },
  { kind: 'question', top: '6%', left: '87%', size: 54, depth: 0.7, rotate: 8, show: 'hidden md:block' },
  { kind: 'sparkle', top: '58%', left: '92%', size: 30, depth: 1.2, show: 'hidden md:block' },
  { kind: 'dot', top: '18%', left: '78%', size: 12, depth: 1.3, show: 'hidden md:block' },
]

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projectName: string; guide: FileGuide | null }

// 文件讲解页面。左边是项目的文件夹目录，每个文件后面有一句话说明；
// 点一个文件，右边显示它是干嘛的、和哪些文件有联系、完整的代码，还可以选中几行向 AI 提问。
export function FilesPage() {
  const { id = '', fileId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  // 从项目详情页点"生成文件讲解"进来时，自动开始生成
  const autoStart = (location.state as { autoStart?: boolean } | null)?.autoStart === true
  const [state, setState] = useState<State>({ status: 'loading' })
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  // 从概念清单、出题、答辩模拟点"去看讲解"进来时，链接直接指向某个文件。
  // 这时如果文件讲解还没生成过，也自动开始生成，生成好以后会直接打开那个文件
  const cameForFile = useRef(fileId !== undefined)

  const start = useCallback(async () => {
    setStarting(true)
    setStartError(null)
    try {
      const { guide } = await startGuide(id)
      setState((s) => (s.status === 'ready' ? { ...s, guide } : s))
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : '没能开始生成，请检查网络后重试')
    } finally {
      setStarting(false)
    }
  }, [id])

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getGuide(id)])
      .then(([project, result]) => {
        if (cancelled) return
        setState({ status: 'ready', projectName: project.project.name, guide: result.guide })
        if ((autoStart || cameForFile.current) && result.guide === null) void start()
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这个项目' : '加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id, autoStart, start])

  const running = state.status === 'ready' && state.guide?.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      getGuide(id)
        .then(({ guide }) => setState((s) => (s.status === 'ready' ? { ...s, guide } : s)))
        .catch(() => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [running, id])

  const guide = state.status === 'ready' ? state.guide : null
  const openFile = useCallback((target: string) => navigate(`/projects/${id}/files/${target}`), [navigate, id])

  return (
    <div className="min-h-dvh">
      <AppHeader wide />
      <main className="mx-auto max-w-7xl px-6 pb-24 sm:px-10">
        <Link to={`/projects/${id}`} className="link-underline mt-8 inline-block text-sm">
          ← 返回项目
        </Link>

        {state.status === 'loading' && (
          <p role="status" className="mt-10 text-sm text-muted">
            正在加载…
          </p>
        )}
        {state.status === 'error' && (
          <div className="mt-10">
            <h1 className="text-4xl text-ink">{state.message}</h1>
            <p className="mt-3 text-muted">它可能已经不存在，或者不属于当前账号。</p>
          </div>
        )}
        {state.status === 'ready' && (
          <>
            <header className="relative mt-6 pb-2">
              <FloatingShapes shapes={HERO_SHAPES} baseDelay={0.2} />
              <div className="relative">
                <span className="inline-flex items-center gap-2 rounded-full bg-pop-green/25 px-3 py-1 text-xs font-bold text-ink">
                  <span className="size-2 rounded-full bg-pop-green" />
                  文件讲解
                </span>
                <AnimatedTitle
                  segments={[state.projectName]}
                  className="mt-4 max-w-3xl text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
                />
                {guide?.status === 'done' && <HeroStats guide={guide} />}
              </div>
            </header>

            {guide === null && <StartCard onStart={start} starting={starting} error={startError} />}
            {guide?.status === 'running' && <Generating stage={guide.stage} />}
            {guide?.status === 'failed' && (
              <div className="max-w-3xl">
                <FailedCard message={guide.error} onRetry={start} starting={starting} error={startError} />
              </div>
            )}
            {guide?.status === 'done' && <Explorer projectId={id} guide={guide} fileId={fileId} onOpen={openFile} />}
          </>
        )}
      </main>
    </div>
  )
}

// ---------- 还没生成 / 生成中 ----------

function StartCard({ onStart, starting, error }: { onStart: () => void; starting: boolean; error: string | null }) {
  const reduce = useReducedMotion()
  return (
    <section className="mt-10 max-w-3xl rounded-card bg-pop-green/14 p-6 sm:p-8">
      <h2 className="text-3xl text-ink">让 AI 把每个文件讲一遍</h2>
      <p className="mt-2 text-ink">生成以后，你会得到这三样东西。大约需要一分钟，每个项目只生成一次。</p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-3">
        {HOW_TO.map((step, i) => (
          <motion.li
            key={step.title}
            className="rounded-field bg-paper p-4"
            initial={reduce ? false : { opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...bouncy, delay: reduce ? 0 : 0.1 + i * 0.08 }}
          >
            <span aria-hidden="true" className="block size-9 [&>svg]:size-full">
              {ICONS[step.icon]}
            </span>
            <p className="mt-3 font-display text-base font-bold text-ink">{step.title}</p>
            <p className="mt-1 text-sm text-muted">{step.text}</p>
          </motion.li>
        ))}
      </ul>
      <div className="mt-6">
        <PrimaryButton onClick={onStart} disabled={starting}>
          {starting ? '正在开始…' : '生成文件讲解'}
        </PrimaryButton>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </section>
  )
}

// 这个页面能做的三件事（开始前的介绍和欢迎区共用）
const HOW_TO: { icon: ShapeKind; title: string; text: string; tint: string }[] = [
  { icon: 'magnifier', title: '每个文件一句话', text: '它是干嘛的，里面最重要的是哪几部分。', tint: 'bg-pop-coral/12' },
  { icon: 'nodes', title: '谁和谁有联系', text: '一幅图看清它用到了谁、谁用到了它。', tint: 'bg-pop-blue/12' },
  { icon: 'question', title: '选几行问 AI', text: '看不懂的代码选中就问，回答会存下来。', tint: 'bg-pop-yellow/22' },
]

// 标题下面的三个大数字
function HeroStats({ guide }: { guide: FileGuide }) {
  const reduce = useReducedMotion()
  const relations = guide.files.reduce((n, f) => n + f.uses.length, 0)
  const languages = new Set(guide.files.map((f) => f.language)).size
  const stats = [
    { value: guide.files.length, label: '个文件', tint: 'bg-pop-yellow/30' },
    { value: relations, label: '条文件之间的联系', tint: 'bg-pop-blue/20' },
    { value: languages, label: '种文件类型', tint: 'bg-pop-pink/22' },
  ]
  return (
    <ul className="mt-5 flex flex-wrap gap-3">
      {stats.map((s, i) => (
        <motion.li
          key={s.label}
          className={`flex items-baseline gap-2 rounded-2xl px-4 py-2 ${s.tint}`}
          initial={reduce ? false : { opacity: 0, scale: 0.7, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ ...bouncy, delay: reduce ? 0 : 0.25 + i * 0.08 }}
        >
          <span className="font-display text-3xl leading-none font-bold text-ink">{formatNumber(s.value)}</span>
          <span className="text-sm font-semibold text-ink">{s.label}</span>
        </motion.li>
      ))}
    </ul>
  )
}

const STEPS = [
  { key: 'reading', title: '读代码', text: '看看哪些文件已经有摘要了', color: 'bg-pop-blue' },
  { key: 'summarizing', title: '写文件说明', text: '给还没有摘要的文件各写一份', color: 'bg-pop-coral' },
  { key: 'relating', title: '找文件之间的联系', text: '读每个文件的 import 语句', color: 'bg-pop-green' },
] as const

function Generating({ stage }: { stage: string }) {
  // stage 形如 reading、summarizing:1/2、relating
  const [name, extra] = stage.split(':')
  const active = Math.max(0, STEPS.findIndex((s) => s.key === name))
  const steps: ProgressStep[] = STEPS.map((s) => (s.key === 'summarizing' && name === 'summarizing' ? { ...s, extra } : s))
  return (
    <div className="max-w-3xl">
      <ProgressSteps
        heading="AI 正在读每个文件…"
        hint="大约需要一分钟，文件多的话会久一些。可以先离开这个页面，回来时进度还在。"
        steps={steps}
        active={active}
      />
    </div>
  )
}

// ---------- 目录 + 文件详情 ----------

function Explorer({
  projectId,
  guide,
  fileId,
  onOpen,
}: {
  projectId: string
  guide: FileGuide
  fileId: string | undefined
  onOpen: (fileId: string) => void
}) {
  const selected = guide.files.find((f) => f.id === fileId) ?? null
  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[21rem_minmax(0,1fr)]">
      {/* 窄屏：选了文件以后只显示文件详情，目录收起来，用上面的链接回去 */}
      <aside className={`${selected ? 'hidden lg:block' : ''} lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-auto`}>
        <h2 className="flex items-center gap-2.5 text-2xl text-ink">
          <span aria-hidden="true" className="block size-7 [&>svg]:size-full">
            {ICONS.folder}
          </span>
          项目文件
          <span className="rounded-full bg-pop-yellow px-2.5 py-0.5 font-sans text-xs font-bold text-ink">{formatNumber(guide.files.length)}</span>
        </h2>
        <Tree files={guide.files} selectedId={selected?.id ?? null} onOpen={onOpen} />
      </aside>

      <div className="min-w-0">
        {selected ? (
          <>
            <Link to={`/projects/${projectId}/files`} className="link-underline mb-4 inline-block text-sm lg:hidden">
              ← 所有文件
            </Link>
            <FileDetail key={selected.id} projectId={projectId} file={selected} onOpen={onOpen} />
          </>
        ) : (
          <Welcome guide={guide} onOpen={onOpen} />
        )}
      </div>
    </div>
  )
}

// 还没选文件时：告诉学生可以从哪些文件看起
function Welcome({ guide, onOpen }: { guide: FileGuide; onOpen: (fileId: string) => void }) {
  // 被用得最多的文件：项目的"公共零件"，很多地方都依赖它
  const hubs = [...guide.files].filter((f) => f.usedBy.length > 0).sort((a, b) => b.usedBy.length - a.usedBy.length).slice(0, 5)
  // 入口文件：没有别的文件用到它，它自己却用到了不少文件，通常是程序开始运行的地方
  // 只算从 import 语句读出来的关系，AI 推测的联系不算数
  const imports = (f: GuideFile) => f.uses.filter((u) => u.source === 'import').length
  const entries = guide.files
    .filter((f) => f.usedBy.length === 0 && imports(f) > 0)
    .sort((a, b) => imports(b) - imports(a))
    .slice(0, 5)
  const relationCount = guide.files.reduce((n, f) => n + f.uses.length, 0)
  const reduce = useReducedMotion()
  return (
    <div className="hidden lg:block">
      <section className="rounded-card bg-pop-yellow/22 p-6 sm:p-8">
        <h2 className="text-3xl text-ink">从左边挑一个文件，点开它</h2>
        <p className="mt-2 max-w-2xl text-ink">
          这个项目的 <strong className="font-bold">{formatNumber(guide.files.length)}</strong> 个文件之间，一共找到了{' '}
          <strong className="font-bold">{formatNumber(relationCount)}</strong> 条引用关系。点开任何一个文件，都能做这三件事：
        </p>
        <ol className="mt-5 grid gap-3 sm:grid-cols-3">
          {HOW_TO.map((step, i) => (
            <motion.li
              key={step.title}
              className="group rounded-field bg-paper p-4"
              initial={reduce ? false : { opacity: 0, y: 24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              whileHover={reduce ? undefined : { y: -6 }}
              transition={{ ...bouncy, delay: reduce ? 0 : 0.1 + i * 0.08 }}
            >
              <div className="flex items-center justify-between">
                <span className={`flex size-11 items-center justify-center rounded-2xl ${step.tint}`}>
                  <span
                    aria-hidden="true"
                    className="block size-6 transition-transform duration-300 ease-out group-hover:scale-110 group-hover:-rotate-12 [&>svg]:size-full"
                  >
                    {ICONS[step.icon]}
                  </span>
                </span>
                <span className="font-display text-sm font-bold text-muted">0{i + 1}</span>
              </div>
              <p className="mt-3 font-display text-lg font-bold text-ink">{step.title}</p>
              <p className="mt-1 text-sm text-muted">{step.text}</p>
            </motion.li>
          ))}
        </ol>
      </section>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <StartingPoints
          title="不知道从哪看起？先看入口"
          hint="没有别的文件用到它们，它们自己用到了很多文件，通常是程序开始运行的地方。"
          files={entries}
          count={(f) => `用到 ${f.uses.length} 个文件`}
          tint="bg-pop-green/14"
          pill="bg-pop-green"
          onOpen={onOpen}
        />
        <StartingPoints
          title="被用得最多的文件"
          hint="很多文件都依赖它们，是这个项目的公共零件。答辩时容易被问到。"
          files={hubs}
          count={(f) => `被 ${f.usedBy.length} 个文件用到`}
          tint="bg-pop-blue/12"
          pill="bg-pop-blue"
          onOpen={onOpen}
        />
      </div>
    </div>
  )
}

// 文件类型的小标签，例如蓝色的 TS、粉色的 TSX
function KindBadge({ path, large = false }: { path: string; large?: boolean }) {
  const kind = fileKind(path)
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center font-mono font-bold text-ink ${kind.badge} ${
        large ? 'size-14 rounded-2xl text-sm' : 'h-5 min-w-9 rounded-md px-1 text-[10px]'
      }`}
    >
      {kind.label}
    </span>
  )
}

function StartingPoints({
  title,
  hint,
  files,
  count,
  tint,
  pill,
  onOpen,
}: {
  title: string
  hint: string
  files: GuideFile[]
  count: (file: GuideFile) => string
  tint: string
  pill: string
  onOpen: (fileId: string) => void
}) {
  const reduce = useReducedMotion()
  if (files.length === 0) return null
  return (
    <section className={`rounded-card p-6 ${tint}`}>
      <h3 className="text-2xl text-ink">{title}</h3>
      <p className="mt-1 text-sm text-ink/75">{hint}</p>
      <ol className="mt-4 space-y-2.5">
        {files.map((f, i) => {
          const [lead, rest] = splitLead(f.purpose ?? '')
          return (
            <motion.li
              key={f.id}
              initial={reduce ? false : { opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              whileHover={reduce ? undefined : { x: 6 }}
              transition={{ ...spring, delay: reduce ? 0 : 0.15 + i * 0.06 }}
            >
              <button
                type="button"
                onClick={() => onOpen(f.id)}
                className="flex w-full items-start gap-3 rounded-field border-2 border-transparent bg-paper px-4 py-3 text-left hover:border-ink"
              >
                <span aria-hidden="true" className="w-6 shrink-0 font-display text-2xl leading-7 font-bold text-ink">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <KindBadge path={f.path} />
                    <span className="font-mono text-sm font-bold break-all text-ink">{f.path.slice(f.path.lastIndexOf('/') + 1)}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${pill}`}>{count(f)}</span>
                  </span>
                  {f.purpose && (
                    <span className="mt-1.5 line-clamp-2 block text-sm text-ink">
                      {lead && <strong className="font-bold">{lead}：</strong>}
                      {rest}
                    </span>
                  )}
                  <span className="mt-1 block font-mono text-xs break-all text-muted">{f.path}</span>
                </span>
              </button>
            </motion.li>
          )
        })}
      </ol>
    </section>
  )
}

// ---------- 目录树 ----------

interface DirNode {
  name: string
  path: string
  dirs: DirNode[]
  files: GuideFile[]
}

function buildTree(files: GuideFile[]): DirNode {
  const root: DirNode = { name: '', path: '', dirs: [], files: [] }
  for (const file of files) {
    let node = root
    for (const part of file.path.split('/').slice(0, -1)) {
      let next = node.dirs.find((d) => d.name === part)
      if (!next) {
        next = { name: part, path: node.path ? `${node.path}/${part}` : part, dirs: [], files: [] }
        node.dirs.push(next)
      }
      node = next
    }
    node.files.push(file)
  }
  return root
}

function Tree({ files, selectedId, onOpen }: { files: GuideFile[]; selectedId: string | null; onOpen: (fileId: string) => void }) {
  const root = useMemo(() => buildTree(files), [files])
  // 文件不多时全部展开；多的时候只展开第一层。用户手动开合过的文件夹记在这里
  const expandAll = files.length <= 80
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  // 选中文件所在的每一级文件夹都要展开，不然在目录里看不到它
  const selectedPath = files.find((f) => f.id === selectedId)?.path ?? ''
  const isOpen = (dir: DirNode, depth: number) =>
    toggled[dir.path] ?? (expandAll || depth === 0 || selectedPath.startsWith(`${dir.path}/`))

  // 换了文件以后，让目录滚到选中的那一行（只滚目录这一栏，不动整个页面）
  const currentRow = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const row = currentRow.current
    const box = row?.closest('aside')
    if (!row || !box || box.scrollHeight <= box.clientHeight) return
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    const hidden = top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight
    if (hidden) box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3) })
  }, [selectedId])

  const renderDir = (node: DirNode, depth: number) => (
    <ul className={depth === 0 ? 'mt-3' : ''}>
      {node.dirs.map((dir) => {
        const open = isOpen(dir, depth)
        return (
          <li key={dir.path}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setToggled((t) => ({ ...t, [dir.path]: !open }))}
              className="flex w-full items-center gap-2 rounded-xl py-1.5 pr-2 text-left font-display text-sm font-bold text-ink hover:bg-pop-yellow/25"
              style={{ paddingLeft: `${depth * 0.9 + 0.5}rem` }}
            >
              <svg viewBox="0 0 12 12" aria-hidden="true" className={`size-3 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}>
                <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span aria-hidden="true" className="block size-4 shrink-0 [&>svg]:size-full">
                {ICONS.folder}
              </span>
              <span className="break-all">{dir.name}</span>
            </button>
            {open && renderDir(dir, depth + 1)}
          </li>
        )
      })}
      {node.files.map((file) => {
        const current = file.id === selectedId
        return (
          <li key={file.id}>
            <button
              type="button"
              ref={current ? currentRow : undefined}
              onClick={() => onOpen(file.id)}
              aria-current={current ? 'true' : undefined}
              className={`block w-full rounded-xl py-2 pr-2 text-left transition-transform duration-200 ${
                current ? 'bg-ink text-paper' : 'hover:translate-x-1 hover:bg-surface'
              }`}
              style={{ paddingLeft: `${depth * 0.9 + 0.75}rem` }}
            >
              <span className="flex items-center gap-2">
                <KindBadge path={file.path} />
                <span className={`min-w-0 flex-1 font-mono text-sm font-semibold break-all ${current ? '' : 'text-ink'}`}>
                  {file.path.slice(file.path.lastIndexOf('/') + 1)}
                </span>
                {/* 被很多文件用到的"公共零件"，在目录里就标出来 */}
                {file.usedBy.length >= 3 && (
                  <span className="shrink-0 rounded-full bg-pop-blue px-2 py-0.5 text-[10px] font-bold text-ink">{file.usedBy.length} 处在用</span>
                )}
              </span>
              <span className={`mt-0.5 line-clamp-2 block text-xs ${current ? 'text-paper/85' : 'text-muted'}`}>
                {file.purpose ?? 'AI 没有读这个文件的内容'}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
  return renderDir(root, 0)
}

// ---------- 一个文件的详情 ----------

type ContentState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; file: FileContent }

function FileDetail({ projectId, file, onOpen }: { projectId: string; file: GuideFile; onOpen: (fileId: string) => void }) {
  const reduce = useReducedMotion()
  const [content, setContent] = useState<ContentState>({ status: 'loading' })
  // 从概念清单、出题、答辩模拟跳过来时，链接里带着 ?lines=12-30：一打开就选中那几行，代码加载好后滚到那里
  const [searchParams] = useSearchParams()
  const [linked] = useState(() => parseLinesParam(searchParams.get('lines')))
  const [selection, setSelection] = useState<LineRange | null>(linked)
  const [reveal, setReveal] = useState<{ line: number; nonce: number } | null>(linked ? { line: linked.start, nonce: 1 } : null)

  useEffect(() => {
    let cancelled = false
    getFileContent(projectId, file.id)
      .then(({ file: loaded }) => {
        if (cancelled) return
        setContent({ status: 'ready', file: loaded })
        if (linked && loaded.lineCount > 0) {
          // 行号超出文件范围时拉回来
          const start = Math.min(linked.start, loaded.lineCount)
          const end = Math.min(Math.max(linked.end, start), loaded.lineCount)
          setSelection({ start, end })
          setReveal({ line: start, nonce: 2 })
          requestAnimationFrame(() => document.getElementById('file-code')?.scrollIntoView({ block: 'start' }))
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setContent({ status: 'error', message: err instanceof ApiError ? err.message : '代码加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [projectId, file.id, linked])

  // 从关系图或回答里跳到这个文件时，页面可能正停在上一个文件的中间：滚回这个文件的开头
  const top = useRef<HTMLElement>(null)
  useEffect(() => {
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' })
  }, [])

  // 选中一段并把代码滚到那里（点"关键部分"或回答里的行号时用）
  const jumpTo = (range: LineRange) => {
    setSelection(range)
    setReveal((r) => ({ line: range.start, nonce: (r?.nonce ?? 0) + 1 }))
    document.getElementById('file-code')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }

  const slash = file.path.lastIndexOf('/')
  const kind = fileKind(file.path)
  const [lead, rest] = splitLead(file.purpose ?? '')
  return (
    <motion.article
      ref={top}
      className="scroll-mt-4"
      initial={reduce ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring}
    >
      <header className={`rounded-card p-6 sm:p-8 ${kind.tint}`}>
        <div className="flex items-start gap-4">
          <motion.span
            className="shrink-0"
            initial={reduce ? false : { scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: -6 }}
            whileHover={reduce ? undefined : { rotate: 6, scale: 1.08 }}
            transition={bouncy}
          >
            <KindBadge path={file.path} large />
          </motion.span>
          <div className="min-w-0">
            <p className="font-mono text-sm break-all text-ink/70">{slash === -1 ? '项目根目录' : file.path.slice(0, slash + 1)}</p>
            <h2 className="mt-0.5 font-mono text-3xl font-bold break-all text-ink sm:text-4xl">{file.path.slice(slash + 1)}</h2>
          </div>
        </div>

        {/* 这个文件是干嘛的：整页最重要的一句话，字最大 */}
        <p className="mt-5 font-display text-xl leading-snug font-bold text-ink sm:text-2xl">
          {file.purpose ? (
            <>
              {lead && <span className="mr-2 rounded-lg bg-paper px-2 py-0.5">{lead}</span>}
              <RichText text={rest} />
            </>
          ) : (
            'AI 没有读这个文件的内容（它是空文件，或者是很大的数据文件）。下面仍然可以看代码和提问。'
          )}
        </p>

        <ul className="mt-5 flex flex-wrap gap-2 text-xs font-bold text-ink">
          <li className="rounded-full bg-paper px-3 py-1">{file.language}</li>
          <li className="rounded-full bg-paper px-3 py-1">{formatNumber(file.lineCount)} 行</li>
          <li className="rounded-full bg-pop-blue px-3 py-1">被 {file.usedBy.length} 个文件用到</li>
          <li className="rounded-full bg-pop-green px-3 py-1">用到 {file.uses.length} 个文件</li>
        </ul>
      </header>

      {file.keyParts.length > 0 && (
        <section className="mt-12">
          <SectionTitle icon="sparkle" title="里面最重要的几部分" hint="点一下，下面的代码会跳到那里并选中它。" />
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {file.keyParts.map((part, i) => (
              <motion.li
                key={`${part.name}-${part.startLine}-${i}`}
                initial={reduce ? false : { opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...spring, delay: reduce ? 0 : 0.08 + Math.min(i, 8) * 0.05 }}
              >
                <motion.button
                  type="button"
                  onClick={() => jumpTo({ start: part.startLine, end: Math.min(part.endLine, file.lineCount) })}
                  whileHover={reduce ? undefined : { y: -4 }}
                  whileTap={reduce ? undefined : { scale: 0.97 }}
                  transition={bouncy}
                  className="flex h-full w-full items-start gap-3 rounded-field border-2 border-line bg-paper px-4 py-3.5 text-left hover:border-ink"
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-8 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold text-ink ${POP_CYCLE[i % POP_CYCLE.length]}`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="font-mono text-base font-bold break-all text-ink">{part.name}</span>
                      <span className="shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink">
                        {rangeText(part.startLine, part.endLine)}
                      </span>
                    </span>
                    <span className="mt-1 block text-sm text-ink">
                      <RichText text={part.what} />
                    </span>
                  </span>
                </motion.button>
              </motion.li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-12">
        <SectionTitle
          icon="nodes"
          title="它和哪些文件有联系"
          hint={'箭头指向"被用到"的那个文件。这些联系是从代码里的 import 语句读出来的，点一个文件可以跳过去看。'}
        />
        <div className="mt-5">
          <RelationDiagram file={file} onOpen={onOpen} />
        </div>
      </section>

      <section id="file-code" className="mt-12 scroll-mt-4">
        <SectionTitle
          icon="brackets"
          title="代码"
          hint={'点行号选中一行，按住 Shift 再点另一行可以选一段，也可以直接用鼠标拖着选。在手机上点一下行号，再到下面的输入框里改"到第几行"。'}
        />
        <div className="mt-5" />
        {content.status === 'loading' && (
          <p role="status" className="text-sm text-muted">
            正在加载代码…
          </p>
        )}
        {content.status === 'error' && (
          <p role="alert" className="text-sm font-medium text-danger">
            {content.message}
          </p>
        )}
        {content.status === 'ready' && (
          <>
            {content.file.lineCount === 0 ? (
              <p className="rounded-field border border-dashed border-line-strong p-4 text-sm text-muted">这个文件是空的。</p>
            ) : (
              <CodeViewer path={file.path} lines={content.file.lines} selection={selection} onSelect={setSelection} reveal={reveal} />
            )}
            <Questions
              projectId={projectId}
              file={content.file}
              selection={selection}
              onSelect={setSelection}
              onJump={jumpTo}
              onOpen={onOpen}
            />
          </>
        )}
      </section>
    </motion.article>
  )
}

// 每个小节的标题：一个彩色小图形 + 大标题 + 一句说明
function SectionTitle({ icon, title, hint }: { icon: ShapeKind; title: string; hint: string }) {
  const reduce = useReducedMotion()
  return (
    <div>
      <div className="flex items-center gap-3">
        <motion.span
          aria-hidden="true"
          className="block size-9 shrink-0 [&>svg]:size-full"
          initial={reduce ? false : { scale: 0, rotate: -40 }}
          whileInView={{ scale: 1, rotate: 0 }}
          viewport={{ once: true }}
          transition={bouncy}
        >
          {ICONS[icon]}
        </motion.span>
        <h3 className="text-2xl text-ink sm:text-[1.75rem]">{title}</h3>
      </div>
      <p className="mt-2 text-sm text-muted">{hint}</p>
    </div>
  )
}

// 解析链接里的 ?lines=12-30（或 ?lines=12）
function parseLinesParam(value: string | null): LineRange | null {
  const match = value ? /^(\d+)(?:-(\d+))?$/.exec(value) : null
  if (!match) return null
  const start = Math.max(1, Number(match[1]))
  return { start, end: Math.max(start, Number(match[2] ?? match[1])) }
}

// ---------- 提问和回答 ----------

// 现成的几种问法，点一下填进输入框
const QUICK_QUESTIONS = ['这几行是什么意思？', '为什么要这样写？', '去掉这几行会怎样？', '答辩时老师可能怎么问？']

function Questions({
  projectId,
  file,
  selection,
  onSelect,
  onJump,
  onOpen,
}: {
  projectId: string
  file: FileContent
  selection: LineRange | null
  onSelect: (range: LineRange) => void
  onJump: (range: LineRange) => void
  onOpen: (fileId: string) => void
}) {
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [answers, setAnswers] = useState<FileAnswer[]>(file.questions)
  const [used, setUsed] = useState(file.limit.used)
  const full = used >= file.limit.max
  const tooMany = selection !== null && selection.end - selection.start + 1 > file.limit.maxLines
  const reduce = useReducedMotion()

  // 行号输入框：键盘和读屏用户用它来选行，和在代码上点选是同一份状态
  const setLine = (which: 'start' | 'end', raw: string) => {
    const n = Math.min(file.lineCount, Math.max(1, Math.trunc(Number(raw)) || 1))
    const current = selection ?? { start: n, end: n }
    onSelect(which === 'start' ? { start: n, end: Math.max(n, current.end) } : { start: Math.min(n, current.start), end: n })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!selection) {
      setError('先在上面的代码里选中几行')
      return
    }
    setAsking(true)
    setError(null)
    try {
      const result = await askFileQuestion(projectId, file.id, selection.start, selection.end, question.trim())
      // 问过一样的问题时后端直接返回旧回答：把它挪到最前面，不重复显示
      setAnswers((list) => [result.question, ...list.filter((a) => a.id !== result.question.id)])
      if (!result.cached) setUsed((n) => n + 1)
      setQuestion('')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '没能问成功，请检查网络后重试')
    } finally {
      setAsking(false)
    }
  }

  return (
    <div className="mt-5">
      <form onSubmit={submit} className="rounded-card border-2 border-ink bg-pop-yellow/22 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <motion.span
            aria-hidden="true"
            className="block size-10 shrink-0 [&>svg]:size-full"
            animate={reduce || !selection ? undefined : { rotate: [0, -10, 10, 0] }}
            transition={{ duration: 0.5 }}
            key={selection ? `${selection.start}-${selection.end}` : 'none'}
          >
            {ICONS.question}
          </motion.span>
          <div>
            <h3 className="text-2xl text-ink">问问这几行</h3>
            <p className="text-sm text-ink/75">看不懂就问。AI 会结合这个文件和相关文件来回答。</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-semibold text-ink">
          <label className="flex items-center gap-2">
            从第
            <input
              type="number"
              min={1}
              max={file.lineCount}
              value={selection?.start ?? ''}
              onChange={(e) => setLine('start', e.target.value)}
              aria-label="选中的第一行"
              className="w-20 rounded-xl border-2 border-ink bg-paper px-2 py-1 text-center font-mono font-bold"
            />
            行
          </label>
          <label className="flex items-center gap-2">
            到第
            <input
              type="number"
              min={1}
              max={file.lineCount}
              value={selection?.end ?? ''}
              onChange={(e) => setLine('end', e.target.value)}
              aria-label="选中的最后一行"
              className="w-20 rounded-xl border-2 border-ink bg-paper px-2 py-1 text-center font-mono font-bold"
            />
            行
          </label>
          {!selection && <span className="rounded-full bg-paper px-3 py-1 font-normal text-muted">还没有选中代码</span>}
        </div>

        {/* 现成的问法：点一下填进输入框，可以再改 */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink">不知道怎么问？</span>
          {QUICK_QUESTIONS.map((q, i) => (
            <motion.button
              key={q}
              type="button"
              onClick={() => setQuestion(q)}
              disabled={asking || full}
              whileHover={reduce ? undefined : { y: -3, rotate: i % 2 === 0 ? -1.5 : 1.5 }}
              whileTap={reduce ? undefined : { scale: 0.94 }}
              transition={bouncy}
              className={`rounded-full border-2 px-3 py-1 text-sm font-semibold text-ink disabled:opacity-60 ${
                question === q ? 'border-ink bg-ink text-paper' : 'border-transparent bg-paper hover:border-ink'
              }`}
            >
              {q}
            </motion.button>
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="file-question" className="block text-sm font-semibold text-ink">
              你的问题
            </label>
            <input
              id="file-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={QUESTION_MAX}
              placeholder="不填就问：这几行是什么意思？"
              autoComplete="off"
              disabled={asking || full}
              className="mt-1.5 w-full rounded-field border-2 border-ink bg-paper px-4 py-3 text-ink placeholder:text-muted disabled:opacity-60"
            />
          </div>
          <PrimaryButton type="submit" disabled={asking || full || !selection || tooMany}>
            {asking ? 'AI 正在看…' : '问 AI'}
          </PrimaryButton>
        </div>

        <p className="mt-3 text-xs text-ink/75">
          这个项目已经问了 <strong className="font-bold text-ink">{used}</strong> / {file.limit.max} 个问题。
          {full && '提问次数已经用完了，下面仍然可以看之前的回答。'}
        </p>
        {tooMany && (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            一次最多选 {file.limit.maxLines} 行，可以分几次问。
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {error}
          </p>
        )}
      </form>

      <div aria-live="polite">
        {asking && <Thinking />}
        {answers.length > 0 && (
          <h3 className="mt-10 flex items-center gap-2.5 text-2xl text-ink">
            问过的问题
            <span className="rounded-full bg-pop-yellow px-2.5 py-0.5 font-sans text-xs font-bold text-ink">{answers.length}</span>
          </h3>
        )}
        <AnimatePresence initial={false}>
          {answers.map((a) => (
            <AnswerCard key={a.id} answer={a} onJump={onJump} onOpen={onOpen} />
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

// AI 回答之前：三个小圆点轮流跳
function Thinking() {
  const reduce = useReducedMotion()
  return (
    <div role="status" className="mt-4 flex items-center gap-3 rounded-card bg-pop-blue/12 p-5 font-display text-base font-bold text-ink">
      <span className="flex gap-1.5" aria-hidden="true">
        {['bg-pop-blue', 'bg-pop-yellow', 'bg-pop-coral'].map((color, i) => (
          <motion.span
            key={color}
            className={`size-3 rounded-full ${color}`}
            animate={reduce ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.12, ease: 'easeInOut' }}
          />
        ))}
      </span>
      AI 正在看这几行，一般几秒钟就好…
    </div>
  )
}

function AnswerCard({
  answer,
  onJump,
  onOpen,
}: {
  answer: FileAnswer
  onJump: (range: LineRange) => void
  onOpen: (fileId: string) => void
}) {
  const reduce = useReducedMotion()
  // 第一句话就是结论，单独放大；后面的内容每两句分一段，不堆成一整块
  const [headline, ...others] = splitSentences(answer.answer)
  const paragraphs: string[] = []
  for (let i = 0; i < others.length; i += 2) paragraphs.push(others.slice(i, i + 2).join(''))
  return (
    <motion.article
      layout={reduce ? false : 'position'}
      initial={reduce ? false : { opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring}
      className="mt-4 overflow-hidden rounded-card border-2 border-ink bg-paper"
    >
      <header className="flex items-start gap-3 bg-pop-blue/14 px-5 py-4 sm:px-6">
        <span aria-hidden="true" className="mt-0.5 block size-8 shrink-0 [&>svg]:size-full">
          {ICONS.question}
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="font-display text-xl leading-snug font-bold text-ink">{answer.question}</h4>
          <div className="mt-2">
            <LineChip start={answer.startLine} end={answer.endLine} onJump={onJump} color="bg-pop-yellow" />
          </div>
        </div>
      </header>

      <div className="p-5 sm:p-6">
        {headline && (
          <p className="font-display text-xl leading-relaxed font-bold text-ink">
            <RichText text={headline} />
          </p>
        )}
        {paragraphs.map((text, i) => (
          <p key={i} className="mt-3 text-ink">
            <RichText text={text} />
          </p>
        ))}

        {answer.lines.length > 0 && (
          <div className="mt-6">
            <p className="font-display text-base font-bold text-ink">一段一段看</p>
            <ol className="mt-3 space-y-2.5">
              {answer.lines.map((l, i) => (
                <motion.li
                  key={`${l.startLine}-${l.endLine}`}
                  className="flex items-start gap-3 rounded-field bg-surface p-3.5"
                  initial={reduce ? false : { opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ ...spring, delay: reduce ? 0 : 0.1 + i * 0.06 }}
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold text-ink ${POP_CYCLE[i % POP_CYCLE.length]}`}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <LineChip start={l.startLine} end={l.endLine} onJump={onJump} color="bg-paper" />
                    <p className="mt-1.5 text-sm text-ink">
                      <RichText text={l.note} />
                    </p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>
        )}

        {answer.related.length > 0 && (
          <div className="mt-6">
            <p className="font-display text-base font-bold text-ink">还可以去看</p>
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {answer.related.map((r) => (
                <li key={r.path}>
                  <motion.button
                    type="button"
                    disabled={!r.fileId}
                    onClick={() => r.fileId && onOpen(r.fileId)}
                    whileHover={reduce || !r.fileId ? undefined : { y: -3 }}
                    whileTap={reduce || !r.fileId ? undefined : { scale: 0.97 }}
                    transition={bouncy}
                    className="h-full w-full rounded-field border-2 border-transparent bg-pop-green/16 p-3.5 text-left enabled:hover:border-ink"
                  >
                    <span className="flex items-center gap-2">
                      <KindBadge path={r.path} />
                      <span className="min-w-0 flex-1 font-mono text-sm font-bold break-all text-ink">{r.path}</span>
                      {r.fileId && (
                        <span aria-hidden="true" className="font-bold text-ink">
                          →
                        </span>
                      )}
                    </span>
                    <span className="mt-1.5 block text-sm text-ink">{r.why}</span>
                  </motion.button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-5 text-xs text-muted">由 {answer.model} 回答。AI 也可能讲错，可以点行号对照代码核对。</p>
      </div>
    </motion.article>
  )
}

// 行号标签：点一下，代码跳到那里并选中
function LineChip({ start, end, onJump, color }: { start: number; end: number; onJump: (range: LineRange) => void; color: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.button
      type="button"
      onClick={() => onJump({ start, end })}
      whileHover={reduce ? undefined : { scale: 1.06 }}
      whileTap={reduce ? undefined : { scale: 0.94 }}
      transition={bouncy}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-ink px-3 py-0.5 text-xs font-bold whitespace-nowrap text-ink ${color}`}
    >
      {rangeText(start, end)}
      <span aria-hidden="true">↑</span>
    </motion.button>
  )
}
