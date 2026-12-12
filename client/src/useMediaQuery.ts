import { useCallback, useSyncExternalStore } from 'react'

// 屏幕是否满足某个媒体查询，例如 useMediaQuery('(min-width: 1280px)')。窗口大小变了会自动更新
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
