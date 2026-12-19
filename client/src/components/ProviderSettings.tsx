import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  ApiError,
  getSettings,
  saveProvider,
  type Price,
  type ProviderId,
  type ProviderPreset,
  type ProviderSettings,
  type SavedProvider,
} from '../api'
import { setApiKeyStatus, useApiKeyStatus } from '../appState'
import { useHosted } from '../session'
import { ApiKeyForm } from './ApiKeyForm'

type Notice = { kind: 'ok' | 'error'; text: string } | null

// 设置里的"用哪家 AI"：上面一排选服务商，下面是这家的设置。
// Claude 用原来的 key 表单；别家要填地址、key、两个模型和价格，保存前后端会先检测能不能用。
export function ProviderSettingsPanel() {
  const status = useApiKeyStatus()
  const [settings, setSettings] = useState<ProviderSettings | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<ProviderId | null>(null)
  const active = status?.provider ?? settings?.active ?? 'anthropic'

  useEffect(() => {
    let cancelled = false
    getSettings()
      .then((data) => {
        if (cancelled) return
        setSettings(data.provider)
        setSelected(data.provider.active)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (failed) return <p className="mt-3 text-sm text-muted">暂时查不到设置，请确认后端在运行。</p>
  if (!settings || !selected) return <p className="mt-3 text-sm text-muted">正在查…</p>
  const preset = settings.presets.find((p) => p.id === selected)!

  return (
    <div className="mt-4">
      <div role="radiogroup" aria-label="AI 服务商" className="flex flex-wrap gap-2">
        {settings.presets.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === selected}
            onClick={() => setSelected(p.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-sm font-semibold transition-colors ${
              p.id === selected ? 'border-ink bg-ink text-paper' : 'border-line text-ink hover:border-ink'
            }`}
          >
            {p.id === active && <span aria-hidden="true" className="size-2 rounded-full bg-pop-green" />}
            {p.name}
            {p.id === active && <span className="sr-only">（正在用）</span>}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">绿点是现在正在用的。同一时间只用一家，换来换去之前生成的内容都会保留。</p>

      <div className="mt-5">
        {selected === 'anthropic' ? (
          <ClaudePanel preset={preset} active={active === 'anthropic'} />
        ) : (
          <CompatForm
            key={selected}
            preset={preset}
            saved={settings.saved[selected] ?? null}
            active={active === selected}
            onSaved={(next) => setSettings(next)}
          />
        )}
      </div>
    </div>
  )
}

// 登录模式下，key 是存在别人的服务器上的。填 key 的地方把这件事说清楚
function HostedKeyNotes() {
  return (
    <>
      <li>· key 加密后保存在这个网站的服务器上，只有你的账号能用，页面上只显示末四位。</li>
      <li>
        · 加密能防止数据库泄露时 key 被直接看到，但管理这台服务器的人理论上仍然能解开。建议给这个网站单独建一个
        key，在服务商的控制台里设好消费上限，不用了就删掉。
      </li>
    </>
  )
}

function ClaudePanel({ preset, active }: { preset: ProviderPreset; active: boolean }) {
  const hosted = useHosted()
  const status = useApiKeyStatus()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function switchToClaude() {
    setBusy(true)
    setError(null)
    try {
      setApiKeyStatus((await saveProvider({ provider: 'anthropic' })).apiKey)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '出错了，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <p className="text-sm text-muted">
        {preset.note}费用按用量算在你自己的 Claude 账号上。还没有 key 的话，到{' '}
        <a href={preset.keyUrl ?? '#'} target="_blank" rel="noreferrer" className="link-underline">
          Claude 控制台
        </a>{' '}
        新建一个。
      </p>
      {!active && status?.claude.configured && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-field bg-surface px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-ink">Claude 的 key 已经填好了，现在用的是 {status.providerName}。</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void switchToClaude()}
            className="shrink-0 rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-paper disabled:opacity-45"
          >
            {busy ? '正在切换…' : '改用 Claude'}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-4">
        <ApiKeyForm />
      </div>
      <ul className="mt-5 space-y-1.5 text-sm text-muted">
        {hosted ? (
          <HostedKeyNotes />
        ) : (
          <>
            <li>· key 只保存在这台电脑的数据库文件里，页面上只显示末四位。</li>
            <li>· 也可以写在 server/.env 的 ANTHROPIC_API_KEY 里。两边都有时，用这里填的。</li>
          </>
        )}
        <li>· 在这里保存 Claude 的 key，就会改用 Claude。</li>
      </ul>
    </div>
  )
}

// 价格输入框里的文字。两个都空表示没填
type PriceText = { input: string; output: string }

function priceText(price: Price | null): PriceText {
  return price ? { input: String(price.input), output: String(price.output) } : { input: '', output: '' }
}

// 两个都空：null；两个都是数字：价格；其他情况：说明哪里不对
function parsePrice(text: PriceText, label: string): Price | null | string {
  const a = text.input.trim()
  const b = text.output.trim()
  if (a === '' && b === '') return null
  const input = Number(a)
  const output = Number(b)
  if (a === '' || b === '' || !Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) {
    return `${label}的价格要两个都填数字，或者两个都留空`
  }
  return { input, output }
}

function CompatForm({
  preset,
  saved,
  active,
  onSaved,
}: {
  preset: ProviderPreset
  saved: SavedProvider | null
  active: boolean
  onSaved: (settings: ProviderSettings) => void
}) {
  const hosted = useHosted()
  const start = saved ?? { ...preset, hasKey: false, keyHint: null }
  const choices = preset.baseUrlChoices // 不是 null 时，地址只能从这几个里选
  const [baseUrl, setBaseUrl] = useState(choices && !choices.includes(start.baseUrl) ? choices[0]! : start.baseUrl)
  const [apiKey, setApiKey] = useState('')
  const [strongModel, setStrongModel] = useState(start.strongModel)
  const [fastModel, setFastModel] = useState(start.fastModel)
  const [strongPrice, setStrongPrice] = useState(priceText(start.prices.strong))
  const [fastPrice, setFastPrice] = useState(priceText(start.prices.fast))
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const id = useId()

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const strong = parsePrice(strongPrice, '强模型')
    const fast = parsePrice(fastPrice, '快模型')
    if (typeof strong === 'string' || typeof fast === 'string') {
      setNotice({ kind: 'error', text: (typeof strong === 'string' ? strong : fast) as string })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const res = await saveProvider({
        provider: preset.id as Exclude<ProviderId, 'anthropic'>,
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        strongModel: strongModel.trim(),
        fastModel: fastModel.trim(),
        prices: { strong, fast },
      })
      setApiKeyStatus(res.apiKey)
      onSaved(res.provider)
      setApiKey('')
      setNotice({ kind: 'ok', text: `检测通过，已经保存好了，现在用的是 ${preset.name}。` })
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof ApiError ? err.message : '出错了，请重试' })
    } finally {
      setBusy(false)
    }
  }

  const keyPlaceholder = start.hasKey
    ? `已保存（末四位 ${start.keyHint ?? '****'}），不换就留空`
    : preset.needsKey
      ? '把 key 粘贴到这里'
      : '不需要的话留空'

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <p className="text-sm text-muted">
        {preset.note}
        {preset.keyUrl && (
          <>
            {' '}
            在{' '}
            <a href={preset.keyUrl} target="_blank" rel="noreferrer" className="link-underline">
              {preset.name} 的控制台
            </a>{' '}
            创建 key。
          </>
        )}
      </p>
      {active && (
        <p className="mt-3 rounded-field bg-pop-green/18 px-4 py-2.5 text-sm font-semibold text-ink">现在用的就是 {preset.name}。</p>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-url`} label="接口地址" className="sm:col-span-2">
          {choices ? (
            <select
              id={`${id}-url`}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              disabled={busy || choices.length === 1}
              className="block w-full rounded-field border-2 border-ink bg-paper px-3.5 py-2.5 font-mono text-sm text-ink disabled:opacity-60"
            >
              {choices.map((url) => (
                <option key={url} value={url}>
                  {url}
                </option>
              ))}
            </select>
          ) : (
            <TextInput id={`${id}-url`} value={baseUrl} onChange={setBaseUrl} placeholder="https://api.example.com/v1" disabled={busy} mono />
          )}
        </Field>
        <Field id={`${id}-key`} label="API key" className="sm:col-span-2">
          <TextInput id={`${id}-key`} value={apiKey} onChange={setApiKey} placeholder={keyPlaceholder} disabled={busy} mono password />
        </Field>
        <Field id={`${id}-strong`} label="强模型" hint="全景图、追踪、答辩">
          <TextInput id={`${id}-strong`} value={strongModel} onChange={setStrongModel} placeholder="模型名" disabled={busy} mono />
        </Field>
        <Field id={`${id}-fast`} label="快模型" hint="摘要、出题、概念">
          <TextInput id={`${id}-fast`} value={fastModel} onChange={setFastModel} placeholder="模型名，可以和强模型一样" disabled={busy} mono />
        </Field>
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold text-ink">价格（美元 / 每百万 token，用来估算和记账）</legend>
        <p className="mt-1 text-xs text-muted">
          不知道的话留空，就只显示要读多少 token，不显示金额。{!hosted && '本机的模型填 0。'}
        </p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <PriceInputs label="强模型" value={strongPrice} onChange={setStrongPrice} disabled={busy} />
          <PriceInputs label="快模型" value={fastPrice} onChange={setFastPrice} disabled={busy} />
        </div>
      </fieldset>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="h-12 shrink-0 rounded-full bg-ink px-6 font-semibold text-paper disabled:opacity-45"
        >
          {busy ? '正在检测…' : active ? '保存并检测' : `保存并改用 ${preset.name}`}
        </button>
        <span className="text-xs text-muted">检测时会用每个模型各发一个很短的请求。</span>
      </div>
      {hosted && (
        <ul className="mt-4 space-y-1.5 text-sm text-muted">
          <HostedKeyNotes />
        </ul>
      )}
      {notice && (
        <p role={notice.kind === 'error' ? 'alert' : 'status'} className={`mt-3 text-sm ${notice.kind === 'error' ? 'text-danger' : 'text-ink'}`}>
          {notice.text}
        </p>
      )}
    </form>
  )
}

function Field({ id, label, hint, className = '', children }: { id: string; label: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
        {hint && <span className="ml-1.5 font-normal text-muted">{hint}</span>}
      </label>
      <div className="mt-1.5">{children}</div>
    </div>
  )
}

function TextInput({
  id,
  value,
  onChange,
  placeholder,
  disabled,
  mono,
  password,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  mono?: boolean
  password?: boolean
}) {
  return (
    <input
      id={id}
      type={password ? 'password' : 'text'}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      className={`block w-full rounded-field border-2 border-ink bg-paper px-3.5 py-2.5 text-sm text-ink placeholder:text-muted disabled:opacity-60 ${mono ? 'font-mono' : ''}`}
    />
  )
}

function PriceInputs({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string
  value: PriceText
  onChange: (value: PriceText) => void
  disabled: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-center gap-2 rounded-field bg-surface px-3 py-2">
      <span className="w-14 shrink-0 text-sm font-semibold text-ink">{label}</span>
      <label htmlFor={`${id}-in`} className="shrink-0 text-xs text-muted">
        输入
      </label>
      <input
        id={`${id}-in`}
        inputMode="decimal"
        value={value.input}
        onChange={(e) => onChange({ ...value, input: e.target.value })}
        disabled={disabled}
        className="w-full min-w-0 rounded-md border border-line bg-paper px-2 py-1 font-mono text-sm text-ink"
      />
      <label htmlFor={`${id}-out`} className="shrink-0 text-xs text-muted">
        输出
      </label>
      <input
        id={`${id}-out`}
        inputMode="decimal"
        value={value.output}
        onChange={(e) => onChange({ ...value, output: e.target.value })}
        disabled={disabled}
        className="w-full min-w-0 rounded-md border border-line bg-paper px-2 py-1 font-mono text-sm text-ink"
      />
    </div>
  )
}
