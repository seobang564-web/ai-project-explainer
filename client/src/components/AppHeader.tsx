import { Link } from 'react-router'
import { motion } from 'motion/react'
import { openDialog, useApiKeyStatus } from '../appState'

const spring = { type: 'spring', stiffness: 420, damping: 20 } as const

// 各页面共用的顶栏：左边是工具名（点了回首页），右边是"新手引导"和"设置"
// wide：内容区更宽的页面（如文件讲解）用，让顶栏和下面的内容左右对齐
// widthClass：页面有自己的宽度规则时（如带侧栏的项目详情页）直接传 max-w-* 类
export function AppHeader({ wide = false, widthClass }: { wide?: boolean; widthClass?: string }) {
  const apiKey = useApiKeyStatus()
  // 还没查到时不显示小圆点，免得闪一下
  const keyState = apiKey === null ? null : apiKey.configured ? 'ok' : 'missing'

  return (
    <header className="border-b border-line">
      <div className={`mx-auto flex items-center justify-between gap-4 px-6 py-4 sm:px-10 ${widthClass ?? (wide ? 'max-w-7xl' : 'max-w-5xl')}`}>
        <Link
          to="/"
          className="shrink-0 whitespace-nowrap rounded-full font-display text-lg font-bold tracking-tight text-ink"
        >
          AI 项目讲解平台
        </Link>
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <motion.button
            type="button"
            onClick={() => openDialog('guide')}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={spring}
            className="shrink-0 rounded-full px-4 py-1.5 font-semibold text-ink hover:bg-surface"
          >
            新手引导
          </motion.button>
          <motion.button
            type="button"
            onClick={() => openDialog('settings')}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={spring}
            className="flex shrink-0 items-center gap-2 rounded-full bg-surface px-4 py-1.5 font-semibold text-ink hover:bg-surface-strong"
          >
            {keyState && (
              <motion.span
                key={keyState}
                aria-hidden="true"
                className={`size-2.5 rounded-full ${keyState === 'ok' ? 'bg-pop-green' : 'bg-pop-coral'}`}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={spring}
              />
            )}
            设置
            {keyState === 'missing' && <span className="sr-only">（还没有填 API key）</span>}
          </motion.button>
        </div>
      </div>
    </header>
  )
}
