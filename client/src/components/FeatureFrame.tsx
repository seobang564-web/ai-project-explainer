// 各功能页（全景图、功能追踪、文件讲解……）共用的页面外壳：
// 顶栏 + 中间的页面内容 + 宽屏时两边的说明侧栏。侧栏里只放这个功能自己的内容：
// 左边是"这一页是干嘛的、怎么用、花不花次数"，右边是"重点看什么、答辩时可能怎么问、小提示"；
// 屏幕又宽又高时，左边多一张"这一页的词"，右边多一张"看完你应该能"。
// 说明文字在 src/featureGuides.ts 里，是写好的固定内容，不调用 AI。
import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { FEATURE_GUIDES, type CostKind, type FeatureGuide, type GuideKey } from '../featureGuides'
import { STEP_LOOKS } from '../projectSteps'
import { useMediaQuery } from '../useMediaQuery'
import { AppHeader } from './AppHeader'
import type { ShapeSpec } from './FloatingShapes'
import { bouncy, cardVariants, railVariants, soft, useTilt } from './railMotion'
import { EdgeShapes, RailShell } from './RailShell'
import { SHAPES, type ShapeKind } from './Shapes'
import { StepIcon } from './StepIcon'

// 页面宽度的两套规则。顶栏用同一组宽度，这样站名和退出按钮跟下面的内容左右对齐。
// normal：中间最宽 1024。屏幕宽 1280 以上有右栏，1536 以上两栏都有，1800、2000 以上两栏再加宽。
// wide：中间本来就有 1200（文件讲解、地图、任务工作台）。屏幕宽 1700 以上才放得下右栏，2000 以上两栏都有。
const LAYOUTS = {
  normal: {
    page: 'max-w-5xl xl:max-w-[88.5rem] 2xl:max-w-[106rem] 3xl:max-w-[112rem] 4xl:max-w-[118rem]',
    grid: 'xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-x-10 2xl:grid-cols-[15rem_minmax(0,1fr)_17rem] 3xl:grid-cols-[17rem_minmax(0,1fr)_20rem] 3xl:gap-x-12 4xl:grid-cols-[20rem_minmax(0,1fr)_23rem]',
    left: 'hidden 2xl:block',
    right: 'hidden xl:block',
    leftQuery: '(min-width: 96rem)',
    rightQuery: '(min-width: 80rem)',
  },
  wide: {
    page: 'max-w-7xl min-[106.25rem]:max-w-[101rem] 4xl:max-w-[120rem]',
    grid: 'min-[106.25rem]:grid min-[106.25rem]:grid-cols-[minmax(0,1fr)_18rem] min-[106.25rem]:gap-x-12 4xl:grid-cols-[16rem_minmax(0,1fr)_18rem]',
    left: 'hidden 4xl:block',
    right: 'hidden min-[106.25rem]:block',
    leftQuery: '(min-width: 125rem)',
    rightQuery: '(min-width: 106.25rem)',
  },
} as const

const ROOMY_QUERY = '(min-width: 112.5rem) and (min-height: 62.5rem)'

export function FeatureFrame({
  guide,
  width = 'normal',
  children,
}: {
  guide: GuideKey
  // narrow：内容比较窄的页面（答辩），中间那栏里再收窄居中；wide：内容很宽的页面
  width?: 'normal' | 'narrow' | 'wide'
  children: ReactNode
}) {
  const layout = LAYOUTS[width === 'wide' ? 'wide' : 'normal']
  // 侧栏只在够宽的屏幕上才渲染
  const showLeft = useMediaQuery(layout.leftQuery)
  const showRight = useMediaQuery(layout.rightQuery)
  // 屏幕又宽又高、侧栏还有空地时，每栏多放一张卡
  const roomy = useMediaQuery(ROOMY_QUERY)
  const content = FEATURE_GUIDES[guide]

  return (
    <div className="min-h-dvh">
      <EdgeShapes />
      <AppHeader widthClass={layout.page} />
      <div className={`mx-auto px-6 sm:px-10 ${layout.page} ${layout.grid}`}>
        <aside className={layout.left} aria-label={`${content.name}：是什么、怎么用`}>
          {showLeft && <GuideLeft key={guide} guide={content} roomy={roomy} />}
        </aside>
        <main className="min-w-0 pb-24">{width === 'narrow' ? <div className="mx-auto max-w-[51rem]">{children}</div> : children}</main>
        <aside className={layout.right} aria-label={`${content.name}：重点和提示`}>
          {showRight && <GuideRight key={guide} guide={content} roomy={roomy} />}
        </aside>
      </div>
    </div>
  )
}

// 侧栏底下漂浮的小图形：每个功能挑了和它沾边的几种，摆放位置是固定的
const SHAPE_SPOTS: Omit<ShapeSpec, 'kind'>[] = [
  { top: '34px', left: '10%', size: 50, depth: 0.5, rotate: -10 },
  { top: '84px', left: '60%', size: 44, depth: 0.9, rotate: 8 },
  { top: '176px', left: '28%', size: 38, depth: 0.7 },
  { top: '250px', left: '66%', size: 34, depth: 1.1, rotate: -6 },
  { top: '318px', left: '12%', size: 42, depth: 0.6, rotate: 6 },
]

function shapesFor(kinds: ShapeKind[]): ShapeSpec[] {
  return SHAPE_SPOTS.map((spot, i) => ({ ...spot, kind: kinds[i % kinds.length]! }))
}

function RailColumn({ children, kinds }: { children: ReactNode; kinds: ShapeKind[] }) {
  const reduce = useReducedMotion()
  return (
    <RailShell shapes={shapesFor(kinds)}>
      <motion.div className="flex flex-col gap-3.5" variants={railVariants} initial={reduce ? false : 'hidden'} animate="show">
        {children}
      </motion.div>
    </RailShell>
  )
}

// ---------- 左栏：是什么、怎么用、花不花次数 ----------

function GuideLeft({ guide, roomy }: { guide: FeatureGuide; roomy: boolean }) {
  return (
    <RailColumn kinds={guide.shapes[0]}>
      <WhatCard guide={guide} />
      <HowCard guide={guide} />
      <CostCard guide={guide} />
      {roomy && <TermsCard guide={guide} />}
    </RailColumn>
  )
}

// 这一页是什么：大图标、名字、一句话
function WhatCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  const tilt = useTilt(5)
  const look = STEP_LOOKS[guide.step]
  return (
    <motion.div variants={cardVariants}>
      <motion.section
        aria-label="这一页是什么"
        className={`relative overflow-hidden rounded-card p-5 ${look.tint}`}
        style={tilt.style}
        {...tilt.handlers}
        whileHover="hover"
        transition={soft}
      >
        <motion.span
          aria-hidden="true"
          className={`flex size-14 items-center justify-center rounded-[1.25rem] text-ink ${look.color}`}
          animate={reduce ? undefined : { rotate: [0, -8, 6, 0] }}
          transition={{ duration: 0.8, delay: 1.2, repeat: Infinity, repeatDelay: 6 }}
          variants={{ hover: { scale: 1.12, rotate: -10 } }}
        >
          <StepIcon step={look} className="size-8" />
        </motion.span>
        <p className="mt-4 text-xs font-bold text-ink/70">这一页是</p>
        <h2 className="mt-0.5 text-2xl leading-tight text-ink">{guide.name}</h2>
        <p className="mt-2.5 text-[0.95rem] leading-relaxed font-semibold text-ink">{guide.what}</p>
      </motion.section>
    </motion.div>
  )
}

const HOW_COLORS = ['bg-pop-blue', 'bg-pop-yellow', 'bg-pop-pink']

// 怎么用：三步，序号用一条线连起来
function HowCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  return (
    <motion.section variants={cardVariants} aria-label="怎么用" className="rounded-card border-2 border-ink bg-paper p-5">
      <h2 className="text-lg text-ink">怎么用</h2>
      <ol className="relative mt-4 space-y-4">
        {/* 把三个序号连起来的线，从上往下画出来 */}
        <motion.span
          aria-hidden="true"
          className="absolute top-4 bottom-4 left-4 w-1 origin-top -translate-x-1/2 rounded-full bg-surface-strong"
          initial={reduce ? false : { scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ duration: 0.5, ease: 'easeOut', delay: reduce ? 0 : 0.7 }}
        />
        {guide.how.map((text, i) => (
          <motion.li
            key={text}
            className="relative flex items-start gap-3"
            initial={reduce ? false : { opacity: 0, x: -14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ ...soft, delay: reduce ? 0 : 0.6 + i * 0.14 }}
          >
            <motion.span
              className={`flex size-8 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold text-ink ${HOW_COLORS[i % HOW_COLORS.length]}`}
              initial={reduce ? false : { scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ ...bouncy, delay: reduce ? 0 : 0.6 + i * 0.14 }}
            >
              {i + 1}
            </motion.span>
            <span className="pt-1 text-sm text-ink">{text}</span>
          </motion.li>
        ))}
      </ol>
    </motion.section>
  )
}

const COST_PILLS: Record<CostKind, { text: string; color: string }> = {
  analysis: { text: '1 次分析', color: 'bg-pop-blue' },
  chat: { text: '1 次对话', color: 'bg-pop-pink' },
  free: { text: '不花', color: 'bg-pop-green' },
}

// 这一页的操作花不花今天的次数
function CostCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  return (
    <motion.section variants={cardVariants} aria-label="花不花次数" className="rounded-card bg-surface p-5">
      <h2 className="flex items-center gap-2 text-lg text-ink">
        <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-pop-yellow">
          <svg viewBox="0 0 16 16" className="size-4" fill="var(--color-ink)">
            <path d="M9.3 1L3 9.2h4L6.3 15 13 6.6H8.8z" />
          </svg>
        </span>
        花不花次数
      </h2>
      <ul className="mt-3.5 space-y-2.5">
        {guide.costs.map((cost, i) => (
          <li key={cost.action} className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 text-ink">{cost.action}</span>
            <motion.span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${COST_PILLS[cost.kind].color}`}
              initial={reduce ? false : { scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ ...bouncy, delay: reduce ? 0 : 0.9 + i * 0.1 }}
            >
              {COST_PILLS[cost.kind].text}
            </motion.span>
          </li>
        ))}
      </ul>
    </motion.section>
  )
}

// 这一页的词：页面上会碰到的几个说法，各用一句话解释
function TermsCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  const look = STEP_LOOKS[guide.step]
  return (
    <motion.section variants={cardVariants} aria-label="这一页的词" className="rounded-card border-2 border-ink bg-paper p-5">
      <h2 className="text-lg text-ink">这一页的词</h2>
      <dl className="mt-3.5 space-y-3">
        {guide.terms.map((term, i) => (
          <motion.div
            key={term.word}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...soft, delay: reduce ? 0 : 0.9 + i * 0.1 }}
          >
            <motion.dt
              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${look.tint}`}
              whileHover={{ scale: 1.08, rotate: -3 }}
              transition={bouncy}
            >
              {term.word}
            </motion.dt>
            <dd className="mt-1 text-sm text-ink">{term.mean}</dd>
          </motion.div>
        ))}
      </dl>
    </motion.section>
  )
}

// ---------- 右栏：重点看什么、答辩时可能怎么问、小提示 ----------

function GuideRight({ guide, roomy }: { guide: FeatureGuide; roomy: boolean }) {
  return (
    <RailColumn kinds={guide.shapes[1]}>
      <FocusCard guide={guide} />
      <AskCard guide={guide} />
      {roomy && <CanCard guide={guide} />}
      <TipCard guide={guide} />
    </RailColumn>
  )
}

// 重点看什么：三条，每条前面一个弹出来的对勾
function FocusCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  const look = STEP_LOOKS[guide.step]
  return (
    <motion.section variants={cardVariants} aria-label="重点看什么" className="rounded-card border-2 border-ink bg-paper p-5">
      <h2 className="flex items-center gap-2 text-lg text-ink">
        <span aria-hidden="true" className="size-7 [&>svg]:size-full">
          {SHAPES.magnifier}
        </span>
        重点看什么
      </h2>
      <ul className="mt-4 space-y-3.5">
        {guide.focus.map((text, i) => (
          <motion.li
            key={text}
            className="flex items-start gap-3"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...soft, delay: reduce ? 0 : 0.55 + i * 0.12 }}
          >
            <motion.span
              aria-hidden="true"
              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${look.color}`}
              initial={reduce ? false : { scale: 0, rotate: -90 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ ...bouncy, delay: reduce ? 0 : 0.65 + i * 0.12 }}
            >
              <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="var(--color-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2.5 6.2l2.3 2.3 4.7-5" />
              </svg>
            </motion.span>
            <span className="text-sm font-medium text-ink">{text}</span>
          </motion.li>
        ))}
      </ul>
    </motion.section>
  )
}

// 答辩时可能这样问：一张像对话气泡的卡，鼠标移上去会跟着倾斜。
// 底色是黄色；出题页自己就是黄色的，这张卡换成粉色，免得一栏全是黄的
function AskCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  const tilt = useTilt(6)
  return (
    <motion.div variants={cardVariants}>
      <motion.section
        aria-label="答辩时可能这样问"
        className={`relative rounded-card rounded-bl-md p-5 ${guide.step === 'quiz' ? 'bg-pop-pink/20' : 'bg-pop-yellow/30'}`}
        style={tilt.style}
        {...tilt.handlers}
        whileHover="hover"
        transition={soft}
      >
        <motion.span
          aria-hidden="true"
          className="absolute -top-4 -right-2 size-14 [&>svg]:size-full"
          animate={reduce ? undefined : { rotate: [8, -4, 8], y: [0, -4, 0] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          variants={{ hover: { scale: 1.18, rotate: -12 } }}
        >
          {SHAPES.question}
        </motion.span>
        <p className="pr-12 text-xs font-bold text-ink/70">答辩时可能这样问</p>
        <p className="mt-2 font-display text-xl leading-snug font-bold text-ink">“{guide.ask.question}”</p>
        <div className="mt-4 rounded-2xl bg-paper/80 p-3.5">
          <p className="text-xs font-bold text-ink">回答思路</p>
          <p className="mt-1 text-sm text-ink">{guide.ask.hint}</p>
        </div>
      </motion.section>
    </motion.div>
  )
}

// 看完你应该能：三件事，前面的小方框一个接一个打上勾
function CanCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  const look = STEP_LOOKS[guide.step]
  return (
    <motion.section variants={cardVariants} aria-label="看完你应该能" className={`rounded-card p-5 ${look.tint}`}>
      <h2 className="text-lg text-ink">看完你应该能</h2>
      <ul className="mt-3.5 space-y-3">
        {guide.can.map((text, i) => (
          <li key={text} className="flex items-start gap-3">
            <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-paper">
              <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="var(--color-ink)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <motion.path
                  d="M2.5 6.2l2.3 2.3 4.7-5"
                  initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.35, ease: 'easeOut', delay: reduce ? 0 : 1.3 + i * 0.35 }}
                />
              </svg>
            </span>
            <span className="text-sm font-medium text-ink">{text}</span>
          </li>
        ))}
      </ul>
    </motion.section>
  )
}

// 小提示：一条这个功能特有的注意事项
function TipCard({ guide }: { guide: FeatureGuide }) {
  const reduce = useReducedMotion()
  return (
    <motion.section variants={cardVariants} aria-label="小提示" className="rounded-card bg-surface p-5">
      <h2 className="flex items-center gap-2 text-lg text-ink">
        <motion.span
          aria-hidden="true"
          className="size-6 [&>svg]:size-full"
          animate={reduce ? undefined : { rotate: [0, 90], scale: [1, 1.2, 1] }}
          transition={{ duration: 1, delay: 1.6, repeat: Infinity, repeatDelay: 5, ease: 'easeInOut' }}
        >
          {SHAPES.sparkle}
        </motion.span>
        小提示
      </h2>
      <p className="mt-2.5 text-sm text-ink">{guide.tip}</p>
    </motion.section>
  )
}
