import { useState } from 'react'
import { ApiError, deleteProject } from '../api'
import { formatNumber } from '../format'
import { CloseButton, Modal } from './Modal'

interface Target {
  id: string
  name: string
  fileCount: number
}

// 删除项目前的确认弹窗。删除只动这个工具自己的数据库，不碰电脑上原来的项目文件
export function DeleteProjectDialog({
  project,
  open,
  onClose,
  onDeleted,
}: {
  project: Target
  open: boolean
  onClose: () => void
  onDeleted: () => void
}) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close() {
    if (deleting) return
    setError(null)
    onClose()
  }

  async function confirm() {
    setDeleting(true)
    setError(null)
    try {
      await deleteProject(project.id)
      setDeleting(false)
      onDeleted()
    } catch (err) {
      // 已经不在了也算删掉了
      if (err instanceof ApiError && err.status === 404) {
        setDeleting(false)
        onDeleted()
        return
      }
      setError(err instanceof ApiError ? err.message : '没能删除，请重试')
      setDeleting(false)
    }
  }

  return (
    <Modal open={open} onClose={close} label="删除项目" widthClass="w-[min(32rem,calc(100vw-2rem))]">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 className="min-w-0 text-2xl break-words text-ink">删除「{project.name}」？</h2>
          <CloseButton onClick={close} />
        </div>
        <p className="mt-3 text-ink">
          这个项目的 {formatNumber(project.fileCount)} 个文件副本，以及生成过的全景图、讲解、答题、答辩和任务记录会一起删掉，
          <span className="font-semibold">删了不能恢复</span>。
        </p>
        <p className="mt-2 text-sm text-muted">
          只删这个工具里存的东西，你电脑上原来的项目文件不受影响。以后想再学，重新导入就行（之前生成过的内容要重新生成）。
        </p>
        {error && (
          <p role="alert" className="mt-4 rounded-field bg-danger/8 px-4 py-3 text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={deleting}
            className="rounded-full bg-danger px-6 py-3 font-semibold text-paper transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
          >
            {deleting ? '正在删除…' : '删除'}
          </button>
          <button type="button" onClick={close} disabled={deleting} className="rounded-full px-5 py-3 font-semibold text-ink hover:bg-surface">
            取消
          </button>
        </div>
      </div>
    </Modal>
  )
}

// 小垃圾桶图标
export function TrashIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.75 6.5v4.5M9.25 6.5v4.5" />
    </svg>
  )
}
