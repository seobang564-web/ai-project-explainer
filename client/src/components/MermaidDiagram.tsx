import { useEffect, useId, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'

type Mermaid = (typeof import('mermaid'))['default']

// Mermaid 体积比较大，所以只在第一次要画图时才加载，不拖慢其他页面。
// 它需要具体的颜色值来计算，不能用 CSS 变量，下面的色值和 index.css 里的设计令牌保持一致。
let loading: Promise<Mermaid> | null = null
function loadMermaid(): Promise<Mermaid> {
  loading ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      // strict：图里的文字一律当作纯文本处理。这些文字来自 AI 对用户代码的描述，不能当作 HTML 执行
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: {
        fontFamily:
          'ui-rounded, "SF Pro Rounded", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
        fontSize: '15px',
        primaryColor: '#f4f4f5',
        primaryTextColor: '#141414',
        primaryBorderColor: '#8e8e93',
        lineColor: '#141414',
        textColor: '#141414',
        edgeLabelBackground: '#ffffff',
        clusterBkg: '#ffffff',
        clusterBorder: '#ebebed',
        actorBkg: '#f4f4f5',
        actorBorder: '#141414',
        actorTextColor: '#141414',
        signalColor: '#141414',
        signalTextColor: '#141414',
        sequenceNumberColor: '#ffffff', // 步骤编号写在黑色圆点上，用白字
        activationBkgColor: '#ffc94d',
        activationBorderColor: '#141414',
      },
      flowchart: { curve: 'basis', nodeSpacing: 36, rankSpacing: 56, padding: 14 },
      sequence: { actorMargin: 28, messageMargin: 44, mirrorActors: false, boxMargin: 8 },
    })
    return mermaid
  })
  return loading
}

interface Props {
  // Mermaid 语法的图定义
  code: string
  // 给读屏用的一句话说明（图里的信息在页面上另有文字版）
  label: string
}

// 把一段 Mermaid 定义渲染成 SVG 图。图比容器宽时可以左右滑动。
export function MermaidDiagram({ code, label }: Props) {
  const id = `mmd${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const box = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  // 记下"哪一份定义"画好了或画失败了；定义一变，就自动回到"正在画"的状态
  const [result, setResult] = useState<{ code: string; ok: boolean } | null>(null)
  const state = result?.code !== code ? 'loading' : result.ok ? 'ready' : 'error'

  useEffect(() => {
    let cancelled = false
    loadMermaid()
      .then((mermaid) => mermaid.render(id, code))
      .then(({ svg }) => {
        if (cancelled || !box.current) return
        box.current.innerHTML = svg
        // 小图保持原始大小；大图最多缩到 640px 宽，再窄就改成左右滑动，保证字看得清
        const el = box.current.querySelector('svg')
        if (el) {
          const width = el.viewBox.baseVal.width
          el.style.minWidth = `${Math.min(width, 640)}px`
          el.style.height = 'auto'
        }
        setResult({ code, ok: true })
      })
      .catch(() => {
        // 渲染失败时 Mermaid 可能会在页面底部留下一个临时节点，清掉它
        document.getElementById(`d${id}`)?.remove()
        if (!cancelled) setResult({ code, ok: false })
      })
    return () => {
      cancelled = true
    }
  }, [code, id])

  return (
    <div className="rounded-card border border-line bg-paper p-4 sm:p-6">
      {state === 'loading' && (
        <p role="status" className="py-10 text-center text-sm text-muted">
          正在画图…
        </p>
      )}
      {state === 'error' && (
        <p className="py-10 text-center text-sm text-muted">这张图没能画出来，下面的文字说明包含了同样的内容。</p>
      )}
      <motion.div
        ref={box}
        role="img"
        aria-label={label}
        className={`diagram overflow-x-auto [&>svg]:mx-auto [&>svg]:block ${state === 'ready' ? '' : 'hidden'}`}
        initial={false}
        animate={state === 'ready' ? { opacity: 1, scale: 1 } : { opacity: 0, scale: reduce ? 1 : 0.96 }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      />
    </div>
  )
}
