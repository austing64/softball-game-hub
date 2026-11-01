import { useEffect, useState, type ReactNode } from 'react'

export function Card({
  children,
  className = ''
}: {
  children: ReactNode
  className?: string
}): JSX.Element {
  return (
    <div className={`rounded-lg border border-field-700 bg-field-900 ${className}`}>{children}</div>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}): JSX.Element {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-chalk/50">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  )
}

type ButtonVariant = 'primary' | 'ghost' | 'danger'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-field-600 text-chalk hover:bg-field-600/80 border-field-600',
  ghost: 'bg-transparent text-chalk/80 hover:bg-field-800 border-field-700',
  danger: 'bg-transparent text-clay hover:bg-clay/10 border-clay/40'
}

export function Button({
  children,
  onClick,
  variant = 'ghost',
  disabled,
  type = 'button',
  className = '',
  title
}: {
  children: ReactNode
  onClick?: () => void
  variant?: ButtonVariant
  disabled?: boolean
  type?: 'button' | 'submit'
  className?: string
  title?: string
}): JSX.Element {
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`rounded border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

export function Input({
  value,
  onChange,
  placeholder,
  type = 'text',
  className = ''
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  className?: string
}): JSX.Element {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`rounded border border-field-700 bg-field-950 px-3 py-1.5 text-sm outline-none placeholder:text-chalk/25 focus:border-field-600 ${className}`}
    />
  )
}

export function Select<T extends string | number>({
  value,
  onChange,
  options,
  className = ''
}: {
  value: T
  onChange: (v: string) => void
  options: { value: T; label: string; disabled?: boolean }[]
  className?: string
}): JSX.Element {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`rounded border border-field-700 bg-field-950 px-2 py-1.5 text-sm outline-none focus:border-field-600 ${className}`}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Banner({ message, onDismiss }: { message: string; onDismiss?: () => void }): JSX.Element {
  return (
    <div className="mb-4 flex items-start justify-between gap-4 rounded border border-clay/50 bg-clay/10 px-4 py-3 text-sm text-clay">
      <span>{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="shrink-0 text-clay/60 hover:text-clay">
          ✕
        </button>
      )}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className="rounded-lg border border-dashed border-field-700 px-6 py-12 text-center text-sm text-chalk/40">
      {children}
    </div>
  )
}

export function Loading(): JSX.Element {
  return <p className="px-1 py-8 text-sm text-chalk/30">Loading…</p>
}

/** A team's colour as a small chip, so teams stay recognisable across every screen. */
export function TeamDot({ color, className = '' }: { color: string; className?: string }): JSX.Element {
  return (
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${className}`}
      style={{ backgroundColor: color }}
    />
  )
}

export function Table({
  head,
  children
}: {
  head: ReactNode[]
  children: ReactNode
}): JSX.Element {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-field-700 text-left text-xs uppercase tracking-wider text-chalk/40">
            {head.map((h, i) => (
              <th key={i} className={`px-3 py-2 font-medium ${i === 0 ? '' : 'text-right'}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-field-800">{children}</tbody>
      </table>
    </div>
  )
}

export function Td({
  children,
  align = 'right',
  className = ''
}: {
  children: ReactNode
  align?: 'left' | 'right'
  className?: string
}): JSX.Element {
  return (
    <td className={`px-3 py-2 ${align === 'right' ? 'text-right font-score' : ''} ${className}`}>
      {children}
    </td>
  )
}

interface ConfirmRequest {
  message: string
  confirmLabel: string
  resolve: (ok: boolean) => void
}

let showConfirm: ((request: ConfirmRequest) => void) | null = null

/**
 * Ask before something that can't be undone. An in-app stand-in for window.confirm: in Electron
 * on Windows a native confirm leaves every text box unclickable until the window loses focus.
 */
export function confirmAction(message: string, confirmLabel = 'Delete'): Promise<boolean> {
  return new Promise((resolve) => {
    if (showConfirm) showConfirm({ message, confirmLabel, resolve })
    else resolve(window.confirm(message))
  })
}

/** Where confirmAction's question appears. Mounted once, at the root of the app. */
export function ConfirmHost(): JSX.Element | null {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)

  useEffect(() => {
    showConfirm = setRequest
    return () => {
      showConfirm = null
    }
  }, [])

  useEffect(() => {
    if (!request) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') answer(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!request) return null
  function answer(ok: boolean): void {
    request?.resolve(ok)
    setRequest(null)
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
      onClick={() => answer(false)}
    >
      <Card className="w-full max-w-sm space-y-4 p-5">
        <div onClick={(e) => e.stopPropagation()} className="space-y-4">
          <p className="text-sm">{request.message}</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => answer(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => answer(true)}>
              {request.confirmLabel}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
