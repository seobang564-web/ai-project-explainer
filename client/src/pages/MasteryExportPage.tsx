import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError, getMastery, type LinkedRef, type Mastery, type MasteryModule } from '../api'
import { PrimaryButton } from '../components/GenerationCards'
import { REGION_BY_LAYER } from '../mastery/regions'
import { STATES, STATE_ORDER } from '../mastery/states'
import { rangeText } from '../text'

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; mastery: Mastery }

const VERDICT_TEXT = { partial: '没讲完整', wrong: '答错了', skipped: '没答上来' } as const

function refText(ref: LinkedRef): string {
  return `${ref.path} ${rangeText(ref.startLine, ref.endLine)}`
}

// 答辩准备材料：把掌握度地图整理成一页适合打印的清单（用浏览器的"打印 → 存储为 PDF"导出）。
// 内容都来自已有的记录，不调用 AI。
export function MasteryExportPage() {
  const { id = '' } = useParams()
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    getMastery(id)
      .then(({ mastery }) => {
        if (!cancelled) setState({ status: 'ready', mastery })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const notFound = err instanceof ApiError && err.status === 404
        setState({ status: 'error', message: notFound ? '找不到这个项目' : '加载失败，请刷新重试' })
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const mastery = state.status === 'ready' ? state.mastery : null
  // 最需要补的排在前面
  const modules = useMemo(
    () =>
      [...(mastery?.modules ?? [])].sort(
        (a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || (a.score ?? -1) - (b.score ?? -1),
      ),
    [mastery],
  )
  // 导出的日期：打开页面时算一次
  const [today] = useState(() => new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }))

  return (
    <div className="min-h-dvh bg-paper">
      <div className="mx-auto max-w-3xl px-6 py-8 sm:px-10 print:max-w-none print:px-0 print:py-0">
        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <Link to={`/projects/${id}/mastery`} className="link-underline text-sm">
            ← 返回地图
          </Link>
          {mastery?.modules && <PrimaryButton onClick={() => window.print()}>打印 / 存为 PDF</PrimaryButton>}
        </div>

        {state.status === 'loading' && (
          <p role="status" className="mt-10 text-sm text-muted">
            正在加载…
          </p>
        )}
        {state.status === 'error' && <h1 className="mt-10 text-4xl text-ink">{state.message}</h1>}
        {mastery && !mastery.modules && (
          <div className="mt-10">
            <h1 className="text-3xl text-ink">地图还没准备好</h1>
            <p className="mt-3 text-muted">先打开一次掌握度地图，等它准备好以后再导出。</p>
          </div>
        )}

        {mastery?.modules && mastery.totals && (
          <article className="mt-8 print:mt-0">
            <p className="text-sm font-bold text-muted">答辩准备材料 · {today}</p>
            <h1 className="mt-1 text-4xl leading-tight break-words text-ink">{mastery.projectName}</h1>
            <p className="mt-4 text-lg font-medium text-ink">
              {mastery.totals.modules} 个模块里，已掌握 {mastery.totals.mastered} 个，半懂 {mastery.totals.partial} 个，盲区 {mastery.totals.weak} 个，
              还没探索 {mastery.totals.unknown} 个。
            </p>
            <p className="mt-1 text-sm text-muted">
              依据是你在这个平台上留下的 {mastery.totals.records} 条记录（选择题、答辩模拟、小改动任务）。下面按“最需要补”的顺序排列。
            </p>

            <ol className="mt-6 flex flex-wrap gap-2 print:hidden">
              {modules.map((m) => (
                <li key={m.id}>
                  <a href={`#m-${m.id}`} className={`inline-block rounded-full border-2 border-ink px-3 py-0.5 text-sm font-bold text-ink ${STATES[m.state].pin}`}>
                    {STATES[m.state].icon} {m.name}
                  </a>
                </li>
              ))}
            </ol>

            {modules.map((m) => (
              <ModuleSection key={m.id} m={m} />
            ))}

            <p className="mt-10 border-t border-line pt-4 text-xs text-muted">
              由 AI 项目讲解平台根据做题、答辩和任务记录整理。题目解析和答辩要点是 AI 写的，可能有不严谨的地方，拿不准时以代码为准。
            </p>
          </article>
        )}
      </div>
    </div>
  )
}

function ModuleSection({ m }: { m: MasteryModule }) {
  const state = STATES[m.state]
  const region = REGION_BY_LAYER[m.layer]
  const nothing = m.quiz.wrong.length === 0 && m.defense.weak.length === 0 && m.tasks.open.length === 0
  return (
    <section id={`m-${m.id}`} className="mt-8 scroll-mt-6 break-inside-avoid-page border-t-2 border-ink pt-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full border-2 border-ink px-2.5 py-px text-sm font-bold ${state.pin}`}>
          {state.icon} {state.label}
        </span>
        <span className="text-sm font-bold text-muted">
          {region.name}
          {m.score !== null && ` · ${m.score} 分 · ${m.records} 条记录`}
        </span>
      </div>
      <h2 className="mt-2 text-2xl text-ink">{m.name}</h2>
      <p className="mt-1 text-ink">{m.responsibility}</p>
      {m.refs.length > 0 && <p className="mt-2 font-mono text-xs break-all text-muted">代码位置：{m.refs.map(refText).join('；')}</p>}

      {m.state === 'unknown' && <p className="mt-3 font-medium text-ink">这块还没有任何记录。答辩前至少做几道相关的题，或者用自己的话把它的职责讲一遍。</p>}
      {m.state !== 'unknown' && nothing && <p className="mt-3 font-medium text-ink">这块目前没有答错或没讲清楚的地方。</p>}

      {m.quiz.wrong.length > 0 && (
        <div className="mt-4">
          <h3 className="text-base text-ink">答错的题（{m.quiz.wrong.length} 道）</h3>
          <ul className="mt-2 space-y-3">
            {m.quiz.wrong.map((q) => (
              <li key={q.id} className="break-inside-avoid rounded-field border border-line-strong p-3">
                <p className="font-medium text-ink">{q.question}</p>
                <p className="mt-1 text-sm text-ink">
                  <span className="font-bold">正确答案：</span>
                  {q.correct}
                </p>
                <p className="mt-1 text-sm text-ink">
                  <span className="font-bold">为什么：</span>
                  {q.explanation}
                </p>
                <p className="mt-1 font-mono text-xs break-all text-muted">{refText(q.ref)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.defense.weak.length > 0 && (
        <div className="mt-4">
          <h3 className="text-base text-ink">答辩里没讲好的问题（{m.defense.weak.length} 个）</h3>
          <ul className="mt-2 space-y-3">
            {m.defense.weak.map((t, i) => (
              <li key={i} className="break-inside-avoid rounded-field border border-line-strong p-3">
                <p className="font-medium text-ink">
                  {t.question}
                  <span className="ml-2 text-sm font-bold text-danger">{VERDICT_TEXT[t.verdict]}</span>
                </p>
                {t.keyPoints.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-sm text-ink">
                    {t.keyPoints.map((k, j) => (
                      <li key={j}>{k}</li>
                    ))}
                  </ul>
                )}
                {t.ref && <p className="mt-1 font-mono text-xs break-all text-muted">{refText(t.ref)}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.tasks.open.length > 0 && (
        <p className="mt-4 text-sm text-ink">
          <span className="font-bold">还没通过的小改动任务：</span>
          {m.tasks.open.map((t) => t.title).join('；')}
        </p>
      )}

      {m.concepts.length > 0 && (
        <div className="mt-4">
          <h3 className="text-base text-ink">这块涉及的知识点，老师可能这样问</h3>
          <ul className="mt-2 space-y-2 text-sm text-ink">
            {m.concepts.map((c) => (
              <li key={c.name} className="break-inside-avoid">
                <span className="font-bold">
                  {c.name}
                  {c.must && '（常问）'}：
                </span>
                {c.what}
                <span className="block text-muted">可能会问：{c.askedLike}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
