import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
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
import { FailedCard, PrimaryButton, ProgressSteps, type ProgressStep } from '../components/GenerationCards'
import { RelationDiagram } from '../components/RelationDiagram'
import { formatNumber } from '../format'

const spring = { type: 'spring', stiffness: 300, damping: 22 } as const
const POLL_MS = 2000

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
        if (autoStart && result.guide === null) void start()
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
            <header className="mt-6">
              <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink">
                <span className="size-2 rounded-full bg-pop-green" />
                文件讲解
              </span>
              <AnimatedTitle
                segments={[state.projectName]}
                className="mt-4 text-[2.25rem] leading-[1.15] break-words text-ink sm:text-5xl [&>span]:whitespace-normal"
              />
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
  return (
    <section className="mt-10 max-w-3xl rounded-card bg-surface p-6 sm:p-8">
      <h2 className="text-2xl text-ink">让 AI 给每个文件写一句说明</h2>
      <p className="mt-2 text-muted">
        AI 会把每个文件读一遍，告诉你它是干嘛的、里面最重要的是哪几部分。文件之间谁用到了谁，是直接从代码里的 import
        语句读出来的。大约需要一分钟，每个项目只生成一次。
      </p>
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
        <h2 className="text-xl text-ink">
          项目文件 <span className="text-sm font-normal text-muted">{formatNumber(guide.files.length)} 个</span>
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
  return (
    <div className="hidden lg:block">
      <section className="rounded-card bg-surface p-6 sm:p-8">
        <h2 className="text-2xl text-ink">从左边选一个文件</h2>
        <p className="mt-2 max-w-2xl text-muted">
          每个文件后面都有一句话，说明它是干嘛的。点开以后能看到它和哪些文件有联系、完整的代码，还可以选中几行问 AI"这几行是什么意思"。
          这个项目的 {formatNumber(guide.files.length)} 个文件之间，一共找到了 {formatNumber(relationCount)} 条引用关系。
        </p>
      </section>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <StartingPoints
          title="不知道从哪看起？先看入口"
          hint="没有别的文件用到它们，它们自己用到了很多文件，通常是程序开始运行的地方。"
          files={entries}
          count={(f) => `用到 ${f.uses.length} 个文件`}
          color="bg-pop-green"
          onOpen={onOpen}
        />
        <StartingPoints
          title="被用得最多的文件"
          hint="很多文件都依赖它们，是这个项目的公共零件。答辩时容易被问到。"
          files={hubs}
          count={(f) => `被 ${f.usedBy.length} 个文件用到`}
          color="bg-pop-blue"
          onOpen={onOpen}
        />
      </div>
    </div>
  )
}

function StartingPoints({
  title,
  hint,
  files,
  count,
  color,
  onOpen,
}: {
  title: string
  hint: string
  files: GuideFile[]
  count: (file: GuideFile) => string
  color: string
  onOpen: (fileId: string) => void
}) {
  const reduce = useReducedMotion()
  if (files.length === 0) return null
  return (
    <section className="rounded-card border border-line p-6">
      <h3 className="text-xl text-ink">{title}</h3>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      <ul className="mt-4 space-y-2">
        {files.map((f, i) => (
          <motion.li
            key={f.id}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: reduce ? 0 : 0.1 + i * 0.05 }}
          >
            <button
              type="button"
              onClick={() => onOpen(f.id)}
              className="flex w-full items-start gap-3 rounded-field bg-surface px-4 py-3 text-left hover:bg-surface-strong"
            >
              <span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 rounded-full ${color}`} />
              <span className="min-w-0">
                <span className="block font-mono text-sm font-semibold break-all text-ink">{f.path}</span>
                <span className="block text-xs text-muted">{count(f)}</span>
                {f.purpose && <span className="mt-1 line-clamp-2 block text-sm text-ink">{f.purpose}</span>}
              </span>
            </button>
          </motion.li>
        ))}
      </ul>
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
              className="flex w-full items-center gap-2 rounded-xl py-1.5 pr-2 text-left text-sm font-semibold text-ink hover:bg-surface"
              style={{ paddingLeft: `${depth * 0.9 + 0.5}rem` }}
            >
              <svg viewBox="0 0 12 12" aria-hidden="true" className={`size-3 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}>
                <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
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
              className={`block w-full rounded-xl py-1.5 pr-2 text-left ${current ? 'bg-ink text-paper' : 'hover:bg-surface'}`}
              style={{ paddingLeft: `${depth * 0.9 + 1.75}rem` }}
            >
              <span className={`block font-mono text-sm break-all ${current ? 'font-semibold' : 'text-ink'}`}>
                {file.path.slice(file.path.lastIndexOf('/') + 1)}
              </span>
              <span className={`line-clamp-2 block text-xs ${current ? 'text-paper/80' : 'text-muted'}`}>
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
  const [selection, setSelection] = useState<LineRange | null>(null)
  const [reveal, setReveal] = useState<{ line: number; nonce: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    getFileContent(projectId, file.id)
      .then(({ file: loaded }) => {
        if (!cancelled) setContent({ status: 'ready', file: loaded })
      })
      .catch((err: unknown) => {
        if (!cancelled) setContent({ status: 'error', message: err instanceof ApiError ? err.message : '代码加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [projectId, file.id])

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
  return (
    <motion.article
      ref={top}
      className="scroll-mt-4"
      initial={reduce ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring}
    >
      <header className="rounded-card bg-surface p-6 sm:p-8">
        <p className="font-mono text-sm break-all text-muted">{slash === -1 ? '项目根目录' : file.path.slice(0, slash + 1)}</p>
        <h2 className="mt-1 font-mono text-2xl font-bold break-all text-ink sm:text-3xl">{file.path.slice(slash + 1)}</h2>
        <p className="mt-1 text-xs font-semibold text-muted">
          {file.language} · {formatNumber(file.lineCount)} 行
        </p>
        <p className="mt-4 text-lg text-ink">
          {file.purpose ?? 'AI 没有读这个文件的内容（它是空文件，或者是很大的数据文件）。下面仍然可以看代码和提问。'}
        </p>
      </header>

      {file.keyParts.length > 0 && (
        <section className="mt-10">
          <h3 className="text-xl text-ink">里面最重要的几部分</h3>
          <p className="mt-1 text-sm text-muted">点一下，下面的代码会跳到那里并选中它。</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {file.keyParts.map((part, i) => (
              <li key={`${part.name}-${part.startLine}-${i}`}>
                <motion.button
                  type="button"
                  onClick={() => jumpTo({ start: part.startLine, end: Math.min(part.endLine, file.lineCount) })}
                  whileHover={reduce ? undefined : { y: -2 }}
                  whileTap={reduce ? undefined : { scale: 0.98 }}
                  className="h-full w-full rounded-field border border-line bg-paper px-4 py-3 text-left hover:border-ink"
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-mono text-sm font-semibold break-all text-ink">{part.name}</span>
                    <span className="shrink-0 text-xs text-muted">{rangeText(part.startLine, part.endLine)}</span>
                  </span>
                  <span className="mt-1 block text-sm text-ink">{part.what}</span>
                </motion.button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10">
        <h3 className="text-xl text-ink">它和哪些文件有联系</h3>
        <p className="mt-1 mb-4 text-sm text-muted">
          箭头指向"被用到"的那个文件。这些联系是从代码里的 import 语句读出来的，点一个文件可以跳过去看。
        </p>
        <RelationDiagram file={file} onOpen={onOpen} />
      </section>

      <section id="file-code" className="mt-10 scroll-mt-4">
        <h3 className="text-xl text-ink">代码</h3>
        <p className="mt-1 mb-4 text-sm text-muted">
          点行号选中一行，按住 Shift 再点另一行可以选一段，也可以直接用鼠标拖着选。在手机上点一下行号，再到下面的输入框里改"到第几行"。
        </p>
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

function rangeText(start: number, end: number): string {
  return start === end ? `第 ${start} 行` : `第 ${start}–${end} 行`
}

// ---------- 提问和回答 ----------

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
      <form onSubmit={submit} className="rounded-card border-2 border-ink bg-paper p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink">
          <span className="font-display text-lg font-bold">问问这几行</span>
          <label className="flex items-center gap-2">
            从第
            <input
              type="number"
              min={1}
              max={file.lineCount}
              value={selection?.start ?? ''}
              onChange={(e) => setLine('start', e.target.value)}
              aria-label="选中的第一行"
              className="w-20 rounded-xl border border-line-strong bg-paper px-2 py-1 text-center font-mono"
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
              className="w-20 rounded-xl border border-line-strong bg-paper px-2 py-1 text-center font-mono"
            />
            行
          </label>
          {!selection && <span className="text-muted">还没有选中代码</span>}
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
              className="mt-1.5 w-full rounded-field border border-line-strong bg-paper px-4 py-3 text-ink placeholder:text-muted disabled:opacity-60"
            />
          </div>
          <PrimaryButton type="submit" disabled={asking || full || !selection || tooMany}>
            {asking ? 'AI 正在看…' : '问 AI'}
          </PrimaryButton>
        </div>

        <p className="mt-3 text-xs text-muted">
          AI 会结合这个文件和相关文件来回答。已经问了 {used} / {file.limit.max} 个问题。
          {full && '这个项目的提问次数已经用完了，下面仍然可以看之前的回答。'}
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
    <div role="status" className="mt-4 flex items-center gap-3 rounded-card bg-surface p-5 text-sm text-muted">
      <span className="flex gap-1.5" aria-hidden="true">
        {['bg-pop-blue', 'bg-pop-yellow', 'bg-pop-coral'].map((color, i) => (
          <motion.span
            key={color}
            className={`size-2.5 rounded-full ${color}`}
            animate={reduce ? undefined : { y: [0, -6, 0] }}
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
  return (
    <motion.article
      layout={reduce ? false : 'position'}
      initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring}
      className="mt-4 rounded-card bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <LineChip start={answer.startLine} end={answer.endLine} onJump={onJump} strong />
        <h4 className="font-display text-lg font-bold text-ink">{answer.question}</h4>
      </div>
      <p className="mt-3 text-ink">{answer.answer}</p>

      {answer.lines.length > 0 && (
        <ol className="mt-4 space-y-2">
          {answer.lines.map((l) => (
            <li key={`${l.startLine}-${l.endLine}`} className="flex flex-col gap-1.5 rounded-field bg-paper p-3 sm:flex-row sm:items-start sm:gap-3">
              <LineChip start={l.startLine} end={l.endLine} onJump={onJump} />
              <span className="text-sm text-ink">{l.note}</span>
            </li>
          ))}
        </ol>
      )}

      {answer.related.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-ink">还可以去看</p>
          <ul className="mt-2 space-y-2">
            {answer.related.map((r) => (
              <li key={r.path} className="text-sm">
                {r.fileId ? (
                  <button type="button" onClick={() => onOpen(r.fileId!)} className="link-underline font-mono break-all">
                    {r.path}
                  </button>
                ) : (
                  <span className="font-mono font-semibold break-all text-ink">{r.path}</span>
                )}
                <span className="ml-2 text-muted">{r.why}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">由 {answer.model} 回答。AI 也可能讲错，可以点行号对照代码核对。</p>
    </motion.article>
  )
}

// 行号标签：点一下，代码跳到那里并选中
function LineChip({ start, end, onJump, strong = false }: { start: number; end: number; onJump: (range: LineRange) => void; strong?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onJump({ start, end })}
      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap ${
        strong ? 'bg-pop-yellow text-ink' : 'bg-surface text-ink hover:bg-surface-strong'
      }`}
    >
      {rangeText(start, end)}
    </button>
  )
}
