import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { closeDialog, guideSeen, openDialog, useApiKeyStatus, useDialog } from '../appState'
import { STEP_LOOKS, type StepKey } from '../projectSteps'
import { useHosted } from '../session'
import { ApiKeyForm } from './ApiKeyForm'
import { CloseButton, Modal } from './Modal'
import { CONSOLE_URL } from './SettingsDialog'
import { SHAPES, type ShapeKind } from './Shapes'
import { StepIcon } from './StepIcon'

// 新手引导：第一次打开时自动弹出，之后可以从顶栏的"新手引导"再看。
// 四步都是写好的固定内容，不调用 AI；只有第二步的表单会和后端打交道（保存 API key）。
// 有几句话本机模式和登录模式（见 session.ts 的 useHosted）说法不一样：数据存在哪、有没有上限。

const spring = { type: 'spring', stiffness: 420, damping: 20 } as const
const soft = { type: 'spring', stiffness: 300, damping: 26 } as const

interface GuideStep {
  nav: string // 左边目录里的名字
  title: string
  tint: string // 左栏的底色
  dot: string // 目录里当前这一步的圆点颜色
  shape: ShapeKind // 左栏底下的大图形
}

const STEPS: GuideStep[] = [
  { nav: '认识一下', title: '读懂你自己的项目', tint: 'bg-pop-blue/18', dot: 'bg-pop-blue', shape: 'nodes' },
  { nav: '填 API key', title: '填上你的 API key', tint: 'bg-pop-yellow/28', dot: 'bg-pop-yellow', shape: 'braces' },
  { nav: '导入项目', title: '导入第一个项目', tint: 'bg-pop-coral/16', dot: 'bg-pop-coral', shape: 'folder' },
  { nav: '学习顺序', title: '按这个顺序学', tint: 'bg-pop-green/18', dot: 'bg-pop-green', shape: 'check' },
]

export function OnboardingGuide() {
  const open = useDialog() === 'guide'
  // 第一次打开这个工具时自动弹出
  useEffect(() => {
    if (!guideSeen()) openDialog('guide')
  }, [])

  return (
    <Modal open={open} onClose={closeDialog} label="新手引导" widthClass="w-[min(60rem,calc(100vw-2rem))]">
      {/* 每次打开都从第一步开始 */}
      <GuideBody />
    </Modal>
  )
}

function GuideBody() {
  const reduce = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(1) // 1 往后翻 / -1 往前翻，决定内容从哪边滑进来
  const step = STEPS[index]!
  const last = index === STEPS.length - 1

  function go(to: number) {
    if (to === index || to < 0 || to >= STEPS.length) return
    setDirection(to > index ? 1 : -1)
    setIndex(to)
  }

  function finish() {
    closeDialog()
    // 首页上有导入卡片的话，滚到它那里，方便马上开始
    document.getElementById('import')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  }

  return (
    <div className="grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      {/* 左栏：四步目录。窄屏时变成顶上一排圆点 */}
      <aside className={`relative overflow-hidden p-5 transition-colors duration-300 md:p-7 ${step.tint}`}>
        <p className="font-display text-sm font-bold text-ink/70">新手引导</p>
        <ol className="mt-4 flex gap-2 md:mt-6 md:flex-col md:gap-1.5">
          {STEPS.map((s, i) => {
            const current = i === index
            const done = i < index
            return (
              <li key={s.nav} className="md:w-full">
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-current={current ? 'step' : undefined}
                  className={`group flex w-full items-center gap-3 rounded-full py-1.5 pr-4 pl-1.5 text-left transition-colors ${
                    current ? 'bg-paper' : 'hover:bg-paper/60'
                  }`}
                >
                  <motion.span
                    className={`flex size-8 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold text-ink ${
                      current ? s.dot : done ? 'bg-ink text-paper' : 'bg-paper'
                    }`}
                    animate={reduce ? undefined : { scale: current ? 1.08 : 1 }}
                    transition={spring}
                  >
                    {done ? (
                      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="var(--color-paper)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3.5 8.5l3 3 6-7" />
                      </svg>
                    ) : (
                      i + 1
                    )}
                  </motion.span>
                  <span className={`hidden text-sm md:inline ${current ? 'font-bold text-ink' : 'font-semibold text-ink/70'}`}>{s.nav}</span>
                  <span className="sr-only md:hidden">{s.nav}</span>
                </button>
              </li>
            )
          })}
        </ol>

        {/* 左下角的大图形，每一步换一个 */}
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-5 -left-3 hidden md:block">
          <AnimatePresence mode="wait">
            <motion.span
              key={step.shape}
              className="block size-36 [&>svg]:size-full"
              initial={reduce ? false : { opacity: 0, scale: 0.5, rotate: -30 }}
              animate={{ opacity: 1, scale: 1, rotate: -10 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: 20 }}
              transition={spring}
            >
              {SHAPES[step.shape]}
            </motion.span>
          </AnimatePresence>
        </div>
      </aside>

      {/* 右栏：这一步的内容 */}
      <div className="flex min-w-0 flex-col p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <p className="pt-2 text-sm font-semibold text-muted">
            第 {index + 1} 步 · 共 {STEPS.length} 步
          </p>
          <CloseButton onClick={closeDialog} />
        </div>

        <div className="mt-1 min-h-[27rem] overflow-x-clip">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={index}
              custom={direction}
              variants={{
                enter: (dir: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: dir * 36 }),
                show: { opacity: 1, x: 0 },
                leave: (dir: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: dir * -36 }),
              }}
              initial="enter"
              animate="show"
              exit="leave"
              transition={soft}
            >
              <h2 className="text-3xl leading-tight text-ink sm:text-4xl">{step.title}</h2>
              {index === 0 && <WelcomeStep />}
              {index === 1 && <KeyStep />}
              {index === 2 && <ImportStep />}
              {index === 3 && <OrderStep />}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {last ? (
            <span className="text-sm text-muted">以后想再看，点右上角的“新手引导”。</span>
          ) : (
            <button type="button" onClick={closeDialog} className="rounded-full px-2 py-1 text-sm font-semibold text-muted hover:text-ink">
              跳过引导
            </button>
          )}
          <div className="flex gap-2">
            {index > 0 && (
              <motion.button
                type="button"
                onClick={() => go(index - 1)}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                transition={spring}
                className="rounded-full bg-surface px-5 py-3 font-semibold text-ink hover:bg-surface-strong"
              >
                上一步
              </motion.button>
            )}
            <motion.button
              type="button"
              onClick={last ? finish : () => go(index + 1)}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={spring}
              className="rounded-full bg-ink px-6 py-3 font-semibold text-paper"
            >
              {last ? '开始使用' : '下一步'}
            </motion.button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- 第 1 步：这个工具是干什么的 ----------

const STAGES: { title: string; text: string; icon: ShapeKind; tint: string }[] = [
  { title: '看懂全貌', text: '架构图、模块关系、数据怎么流动。', icon: 'nodes', tint: 'bg-pop-blue/14' },
  { title: '深入细节', text: '每个文件是干嘛的，选几行就能问。', icon: 'magnifier', tint: 'bg-pop-coral/14' },
  { title: '验证理解', text: '出题、答辩模拟、动手改代码。', icon: 'check', tint: 'bg-pop-green/16' },
]

function WelcomeStep() {
  const hosted = useHosted()
  return (
    <>
      <p className="mt-3 text-muted">
        导入一个你用 AI 做出来的项目，它会带你先看懂全貌，再深入细节，最后检验你是不是真的懂了。
      </p>
      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {STAGES.map((s, i) => (
          <Pop key={s.title} index={i} className={`rounded-card p-4 ${s.tint}`}>
            <span aria-hidden="true" className="block size-9 [&>svg]:size-full">
              {SHAPES[s.icon]}
            </span>
            <h3 className="mt-3 text-lg text-ink">{s.title}</h3>
            <p className="mt-1 text-sm text-ink/75">{s.text}</p>
          </Pop>
        ))}
      </ol>
      <ul className="mt-5 flex flex-wrap gap-2">
        {(hosted ? ['项目只有你自己能看到', '用你自己的 API key', '免费、开源'] : ['不用注册和登录', '没有次数和大小上限', '免费、开源']).map((t) => (
          <li key={t} className="rounded-full bg-surface px-3.5 py-1.5 text-sm font-bold text-ink">
            {t}
          </li>
        ))}
      </ul>
      {hosted ? (
        <Note>
          你导入的项目和学习记录保存在这个网站的服务器上，<Strong>只有登录你的账号才能看到</Strong>。只有让 AI 讲解时，相关的代码才会发给你选的 AI 服务（默认是 Claude）。
        </Note>
      ) : (
        <Note>
          这个工具在<Strong>你自己的电脑上</Strong>运行，项目和学习记录都存在这台电脑里。只有让 AI 讲解时，相关的代码才会发给你选的 AI 服务（默认是 Claude）。
        </Note>
      )}
    </>
  )
}

// ---------- 第 2 步：填 API key ----------

function KeyStep() {
  const hosted = useHosted()
  const status = useApiKeyStatus()
  return (
    <>
      <p className="mt-3 text-muted">
        讲解是 AI 写的，默认用 Claude，所以需要一个你自己的 API key。费用按用量算在你自己的账号上，这个工具本身不收费。
        也可以在右上角的<Strong>设置</Strong>里换成 OpenAI、DeepSeek、通义千问、Kimi{!hosted && '，或者在本机跑的 Ollama'}。
      </p>
      {!status?.configured && (
        <ol className="mt-5 space-y-2.5">
          {[
            <>
              打开{' '}
              <a href={CONSOLE_URL} target="_blank" rel="noreferrer" className="link-underline">
                Claude 控制台
              </a>
              ，登录后进入 API keys。
            </>,
            <>新建一个 key，把它复制下来（以 sk-ant- 开头）。</>,
            <>粘贴到下面，点“保存并检测”。</>,
          ].map((text, i) => (
            <Pop key={i} index={i} className="flex items-start gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-pop-yellow font-display text-sm font-bold text-ink">
                {i + 1}
              </span>
              <span className="pt-0.5 text-ink">{text}</span>
            </Pop>
          ))}
        </ol>
      )}
      <div className="mt-5">
        {status && status.provider !== 'anthropic' ? (
          <p className={`rounded-field px-4 py-3 text-sm font-semibold text-ink ${status.configured ? 'bg-pop-green/18' : 'bg-pop-yellow/25'}`}>
            {status.configured
              ? `已经设置好了，现在用的是 ${status.providerName}。`
              : `现在选的是 ${status.providerName}，还没有设置好，请到右上角的“设置”里检查。`}
          </p>
        ) : (
          <ApiKeyForm />
        )}
      </div>
      <Note>
        {hosted
          ? 'key 加密后保存在这个网站的服务器上，只有你的账号能用，页面上只显示末四位。建议给这个网站单独建一个 key，并设好消费上限。'
          : 'key 只保存在这台电脑上，页面上只显示末四位。'}
        现在没有也可以先跳过，之后点右上角的<Strong>设置</Strong>再填；没填之前可以导入项目，但不能生成讲解。
      </Note>
    </>
  )
}

// ---------- 第 3 步：导入第一个项目 ----------

const WAYS: { title: string; text: string; icon: ShapeKind; tint: string }[] = [
  { title: '上传 zip', text: '把项目文件夹压缩成 zip，拖到首页的导入框里。', icon: 'folder', tint: 'bg-pop-yellow/22' },
  { title: '粘贴 GitHub 链接', text: '公开仓库直接粘贴地址，例如 github.com/用户名/仓库名。', icon: 'brackets', tint: 'bg-pop-blue/14' },
]

function ImportStep() {
  const hosted = useHosted()
  return (
    <>
      <p className="mt-3 text-muted">两种方式都可以，导入只要几秒钟，这一步不需要 API key。</p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {WAYS.map((w, i) => (
          <Pop key={w.title} index={i} className={`rounded-card p-5 ${w.tint}`}>
            <span aria-hidden="true" className="block size-10 [&>svg]:size-full">
              {SHAPES[w.icon]}
            </span>
            <h3 className="mt-3 text-xl text-ink">{w.title}</h3>
            <p className="mt-1 text-sm text-ink/75">{w.text}</p>
          </Pop>
        ))}
      </ul>
      <ul className="mt-5 space-y-2 text-sm text-ink">
        <Tick>会自动跳过 node_modules、.git、构建产物、图片和 .env，不用自己删。</Tick>
        <Tick>你的代码只会被读取和分析，不会被运行。</Tick>
        <Tick>
          {hosted ? '压缩包最大 100MB，最多保留 500 个代码文件。' : '没有大小上限。不过'}
          项目越大，生成讲解越慢，花的 API 费用也越多，<Strong>第一次建议先用一个小项目试试</Strong>。
        </Tick>
      </ul>
    </>
  )
}

// ---------- 第 4 步：推荐的学习顺序 ----------

const ORDER: { key: StepKey; text: string }[] = [
  { key: 'overview', text: '先看有哪些模块、数据怎么流动' },
  { key: 'features', text: '挑一个功能，从界面跟到数据库' },
  { key: 'files', text: '每个文件是干嘛的，选几行就能问' },
  { key: 'concepts', text: '答辩常问的知识点过一遍' },
  { key: 'quiz', text: '用你自己的代码出选择题' },
  { key: 'defense', text: 'AI 扮演老师连续追问' },
  { key: 'tasks', text: '动手改一小段，AI 帮你检查' },
  { key: 'mastery', text: '看哪些模块掌握了，哪些是盲区' },
]

function OrderStep() {
  return (
    <>
      <p className="mt-3 text-muted">
        导入之后，项目页面上有 8 个环节。不一定要全做，但<Strong>第一次建议从全景图开始</Strong>：先有全貌再看细节更容易懂，最后的掌握度地图也要用到它。
      </p>
      <ol className="mt-5 grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
        {ORDER.map((item, i) => {
          const look = STEP_LOOKS[item.key]
          return (
            <Pop key={item.key} index={i} step={0.04} className="flex items-center gap-3 rounded-field bg-surface py-2 pr-3 pl-2">
              <span className={`relative flex size-10 shrink-0 items-center justify-center rounded-full text-ink ${look.color}`}>
                <StepIcon step={look} className="size-5.5" />
                <span className="absolute -top-1 -left-1 flex size-4.5 items-center justify-center rounded-full bg-ink font-display text-[0.65rem] font-bold text-paper">
                  {i + 1}
                </span>
              </span>
              <span className="min-w-0">
                <span className="block font-display font-bold text-ink">{look.label}</span>
                <span className="block text-xs text-muted">{item.text}</span>
              </span>
            </Pop>
          )
        })}
      </ol>
      <Note>每个环节生成一次就存下来了，以后再打开不用重新生成，也不再花 API 费用。</Note>
    </>
  )
}

// ---------- 小零件 ----------

// 列表里的一项：一个接一个弹出来
function Pop({ index, step = 0.07, className, children }: { index: number; step?: number; className: string; children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <motion.li
      className={className}
      initial={reduce ? false : { opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...spring, delay: reduce ? 0 : 0.1 + index * step }}
    >
      {children}
    </motion.li>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-5 rounded-field bg-surface px-4 py-3 text-sm text-ink/80">{children}</p>
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-bold text-ink">{children}</strong>
}

function Tick({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-pop-green">
        <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="var(--color-ink)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      </span>
      <span>{children}</span>
    </li>
  )
}
