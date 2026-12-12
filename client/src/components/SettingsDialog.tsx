import { closeDialog, useDialog } from '../appState'
import { ApiKeyForm } from './ApiKeyForm'
import { CloseButton, Modal } from './Modal'
import { SHAPES } from './Shapes'

// Claude 控制台：在这里创建 API key
export const CONSOLE_URL = 'https://platform.claude.com/'

// 设置弹窗。目前只有一项：自己的 Claude API key
export function SettingsDialog() {
  const open = useDialog() === 'settings'
  return (
    <Modal open={open} onClose={closeDialog} label="设置">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="block size-11 shrink-0 [&>svg]:size-full">
              {SHAPES.braces}
            </span>
            <h2 className="text-3xl text-ink">设置</h2>
          </div>
          <CloseButton onClick={closeDialog} />
        </div>

        <h3 className="mt-7 text-xl text-ink">Claude API key</h3>
        <p className="mt-1.5 text-sm text-muted">
          讲解、出题、答辩都是 Claude 写的，所以要用你自己的 API key。费用按用量算在你自己的 Claude 账号上，这个工具本身不收费。还没有的话，到{' '}
          <a href={CONSOLE_URL} target="_blank" rel="noreferrer" className="link-underline">
            Claude 控制台
          </a>{' '}
          新建一个。
        </p>
        <div className="mt-5">
          <ApiKeyForm />
        </div>

        <ul className="mt-6 space-y-1.5 text-sm text-muted">
          <li>· key 只保存在这台电脑的数据库文件里，页面上只显示末四位。</li>
          <li>· 也可以写在 server/.env 的 ANTHROPIC_API_KEY 里。两边都有时，用这里填的。</li>
        </ul>
      </div>
    </Modal>
  )
}
