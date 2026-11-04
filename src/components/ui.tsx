import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon'
import { gbp, gbpSigned, parseAmount, type Pence } from '../lib/money'
import { useKalo } from '../lib/store'
import type { Activity } from '../lib/types'
import { monthLabel } from '../lib/dates'

export const BANNER_TEXT = 'Prototype — test money only. Kalo Capital is not authorised by the FCA; no real money or credit is offered.'

export function Banner() {
  return (
    <div className="banner" role="note" aria-label="Prototype notice" data-testid="prototype-banner">
      <span className="banner__dot" aria-hidden="true" />
      <p>
        <strong>Prototype — test money only.</strong> Kalo Capital is not authorised by the FCA; no real money or credit is offered.
      </p>
    </div>
  )
}

/** Shows an amount, honouring the "hide balances" setting. */
export function Money({ p, signed = false, className = '' }: { p: Pence; signed?: boolean; className?: string }) {
  const { data } = useKalo()
  if (data?.settings.hideBalances) return <span className={`tnum ${className}`} aria-label="hidden amount">£•••</span>
  return <span className={`tnum ${className}`}>{signed ? gbpSigned(p) : gbp(p)}</span>
}

export function BigMoney({ p }: { p: Pence }) {
  const { data } = useKalo()
  if (data?.settings.hideBalances) return <span className="bigmoney tnum">£•••••</span>
  const [whole, dec] = gbp(p).split('.')
  return (
    <span className="bigmoney tnum" data-testid="wallet-balance">
      {whole}
      <span>.{dec}</span>
    </span>
  )
}

export function Card({ children, className = '', as: As = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article'; [k: string]: unknown }) {
  return (
    <As className={`card glass ${className}`} {...rest}>
      {children}
    </As>
  )
}

export function CardHead({ title, eyebrow, action }: { title: ReactNode; eyebrow?: string; action?: ReactNode }) {
  return (
    <header className="card__head">
      <div>
        {eyebrow && <p className="eyebrow eyebrow--sm">{eyebrow}</p>}
        <h2 className="card__title">{title}</h2>
      </div>
      {action}
    </header>
  )
}

export function Progress({ value, max, label }: { value: number; max: number; label?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} aria-label={label}>
      <i style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Field({ label, error, hint, children, id }: { label: string; error?: string | null; hint?: ReactNode; children: ReactNode; id: string }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p className="field__error" role="alert" id={`${id}-err`}>
          <Icon name="alert" size={14} /> {error}
        </p>
      ) : hint ? (
        <p className="field__hint">{hint}</p>
      ) : null}
    </div>
  )
}

/** Amount entry with quick-pick chips; calls onSubmit with pence once valid. */
export function AmountForm({
  label,
  cta,
  quick = [100, 500, 1000, 2500],
  onSubmit,
  max,
  min = 1,
  testId,
  ctaTone = 'light',
  extra,
}: {
  label: string
  cta: string
  quick?: Pence[]
  onSubmit: (p: Pence) => string | null // return error or null
  max?: Pence
  min?: Pence
  testId?: string
  ctaTone?: 'light' | 'ghost'
  extra?: ReactNode
}) {
  const id = useId()
  const [raw, setRaw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const r = parseAmount(raw)
    if (!r.ok) return setErr(r.error)
    if (r.pence < min) return setErr(`The minimum is ${gbp(min)}.`)
    if (max !== undefined && r.pence > max) return setErr(`The maximum here is ${gbp(max)}.`)
    const e2 = onSubmit(r.pence)
    if (e2) setErr(e2)
    else {
      setErr(null)
      setRaw('')
    }
  }
  return (
    <form className="amount-form" onSubmit={submit} noValidate data-testid={testId}>
      <Field label={label} error={err} id={id} hint={max !== undefined ? `Up to ${gbp(max)}` : undefined}>
        <div className="amount-input">
          <span aria-hidden="true">£</span>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={raw}
            aria-invalid={!!err}
            aria-describedby={err ? `${id}-err` : undefined}
            onChange={(e) => {
              setRaw(e.target.value)
              setErr(null)
            }}
          />
        </div>
      </Field>
      {quick.length > 0 && (
        <div className="chips">
          {quick.map((q) => (
            <button type="button" key={q} className="chip" onClick={() => (setRaw((q / 100).toFixed(q % 100 ? 2 : 0)), setErr(null))}>
              {gbp(q).replace('.00', '')}
            </button>
          ))}
          {max !== undefined && max > 0 && (
            <button type="button" className="chip" onClick={() => (setRaw((max / 100).toFixed(2)), setErr(null))}>
              Max
            </button>
          )}
        </div>
      )}
      {extra}
      <button className={`btn btn--${ctaTone} btn--block`} type="submit">
        {cta}
      </button>
    </form>
  )
}

const KIND_ICON: Record<Activity['kind'], string> = {
  welcome: 'sparkle',
  deposit: 'plus',
  withdraw: 'minus',
  invest: 'seed',
  return: 'arrowDown',
  late: 'clock',
  'credit-approved': 'check',
  'credit-declined': 'info',
  'credit-draw': 'credit',
  'credit-repay': 'repeat',
  'credit-missed': 'alert',
  month: 'calendar',
  id: 'shield',
}

export function ActivityList({ items, createdAt, empty = 'No activity yet.' }: { items: Activity[]; createdAt: number; empty?: string }) {
  if (!items.length) return <p className="empty">{empty}</p>
  return (
    <ul className="act" data-testid="activity-list">
      {items.map((a) => (
        <li key={a.id} className={`act__row act--${a.kind}`}>
          <i className="act__ic">
            <Icon name={KIND_ICON[a.kind]} size={16} />
          </i>
          <div className="act__txt">
            <strong>{a.title}</strong>
            <span>
              {monthLabel(createdAt, a.month, true)}
              {a.detail ? ` · ${a.detail}` : ''}
            </span>
          </div>
          {a.amount !== undefined && <Money p={a.amount} signed className={`act__amt ${a.amount > 0 ? 'is-pos' : ''}`} />}
        </li>
      ))}
    </ul>
  )
}

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('button, input, a')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      prev?.focus()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal__box glass" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal__head">
          <h2 className="card__title">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}

export function Toasts() {
  const { toasts, dismissToast } = useKalo()
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <button key={t.id} className={`toast glass toast--${t.tone}`} onClick={() => dismissToast(t.id)} data-testid="toast">
          <Icon name={t.tone === 'ok' ? 'check' : 'alert'} size={16} />
          {t.text}
        </button>
      ))}
    </div>
  )
}

export function PageHead({ eyebrow, title, lede, back, action }: { eyebrow?: string; title: string; lede?: ReactNode; back?: { to: string; label: string }; action?: ReactNode }) {
  return (
    <header className="page-head">
      {back && (
        <Link to={back.to} className="back">
          <Icon name="arrowLeft" size={16} /> {back.label}
        </Link>
      )}
      <div className="page-head__row">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="page-title">{title}</h1>
        </div>
        {action}
      </div>
      {lede && <p className="lede lede--dark page-lede">{lede}</p>}
    </header>
  )
}

export function SimTag() {
  return <span className="tag tag--ill">Simulated</span>
}
