import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Field } from '../components/ui'
import { MiniRing } from '../components/ScoreRing'
import { useKalo } from '../lib/store'
import * as storage from '../lib/storage'

export function Welcome() {
  const { account } = useKalo()
  return (
    <section className="welcome">
      <div className="welcome__copy">
        <p className="status-pill">
          <span className="status-pill__dot" />
          Interactive prototype · Test money only
        </p>
        <h1 className="display welcome__title">Try Kalo, with test money.</h1>
        <p className="hero__sub">Invest from £1. Access responsible credit. Build financial trust.</p>
        <p className="hero__p">
          A working demo of the Kalo experience: start with £100 of test money, back fictional community projects, apply for a small credit line decided by a transparent Trust Score, and watch your score change as you simulate the months.
        </p>
        <div className="hero__ctas">
          {account ? (
            <Link to="/app" className="btn btn--light btn--lg">
              Open the app <Icon name="arrowRight" size={18} />
            </Link>
          ) : (
            <>
              <Link to="/signup" className="btn btn--light btn--lg" data-testid="cta-signup">
                Create a demo account <Icon name="arrowRight" size={18} />
              </Link>
              <Link to="/login" className="btn btn--ghost btn--lg">
                Log in
              </Link>
            </>
          )}
        </div>
        <ul className="hero__points">
          <li><Icon name="pound" size={16} /> Invest from £1</li>
          <li><Icon name="gauge" size={16} /> Behavioural Trust Score</li>
          <li><Icon name="shield" size={16} /> No real bank or card details, ever</li>
        </ul>
      </div>
      <div className="welcome__panel">
        {[
          ['wallet', '£100 test wallet', 'Seeded on sign-up. Add or remove fake funds at any time.'],
          ['seed', 'Peer-to-peer from £1', 'Six fictional community opportunities with projected returns.'],
          ['credit', 'Inclusive credit', 'Limit and rate set by your Trust Score, with every factor shown.'],
          ['forward', 'Simulate time', 'Advance a month to see repayments, returns and score changes.'],
        ].map(([ic, t, d]) => (
          <div key={t} className="feature-tile glass">
            <i className="tile-ic"><Icon name={ic} size={18} /></i>
            <div>
              <strong>{t}</strong>
              <p>{d}</p>
            </div>
          </div>
        ))}
        <div className="feature-tile glass feature-tile--score">
          <MiniRing value={62} size={52} />
          <div>
            <strong>Trust Score, 0–100</strong>
            <p>Built from on-time repayments, saving consistency, account age and a simulated identity check.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function AuthCard({ title, lede, children, foot }: { title: string; lede: string; children: React.ReactNode; foot: React.ReactNode }) {
  return (
    <section className="auth">
      <div className="auth__card glass">
        <p className="eyebrow eyebrow--sm">Demo account</p>
        <h1 className="h3--lg">{title}</h1>
        <p className="auth__lede">{lede}</p>
        {children}
        <div className="auth__foot">{foot}</div>
      </div>
      <p className="fine fine--dark fine--center">Accounts are stored only in this browser. Never use a real password you use elsewhere.</p>
    </section>
  )
}

export function SignUp() {
  const nav = useNavigate()
  const { setSession } = useKalo()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [ack, setAck] = useState(false)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const er: Record<string, string> = {}
    if (!storage.EMAIL_RE.test(email.trim())) er.email = 'Enter a valid email address.'
    const pe = storage.validatePassword(pw)
    if (pe) er.password = pe
    if (pw2 !== pw) er.confirm = 'Passwords do not match.'
    if (!ack) er.ack = 'Please confirm you understand this is a prototype.'
    setErrs(er)
    if (Object.keys(er).length) return
    setBusy(true)
    const r = await storage.signUp(email, pw)
    setBusy(false)
    if (!r.ok) return setErrs({ [r.field || 'email']: r.error })
    setSession(r.account)
    nav('/onboarding')
  }

  return (
    <AuthCard
      title="Create your demo account"
      lede="Use any email. No verification, bank or card details are needed or accepted."
      foot={
        <>
          Already have one? <Link to="/login" className="link link--dark">Log in</Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="form" data-testid="signup-form">
        <Field label="Email" id="su-email" error={errs.email}>
          <input id="su-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errs.email} placeholder="you@example.com" />
        </Field>
        <Field label="Password" id="su-pw" error={errs.password} hint="At least 8 characters with a letter and a number.">
          <input id="su-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!errs.password} />
        </Field>
        <Field label="Confirm password" id="su-pw2" error={errs.confirm}>
          <input id="su-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-invalid={!!errs.confirm} />
        </Field>
        <label className={`check ${errs.ack ? 'has-error' : ''}`}>
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="su-ack" />
          <span>I understand this is a prototype using test money only. No real money or credit is offered.</span>
        </label>
        {errs.ack && <p className="field__error" role="alert"><Icon name="alert" size={14} /> {errs.ack}</p>}
        <button className="btn btn--light btn--block btn--lg" type="submit" disabled={busy}>
          {busy ? <span className="spinner" /> : 'Create account'}
        </button>
      </form>
    </AuthCard>
  )
}

export function LogIn() {
  const nav = useNavigate()
  const { setSession } = useKalo()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !pw) return setErr('Enter your email and password.')
    setBusy(true)
    const r = await storage.logIn(email, pw)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    setSession(r.account)
    nav(storage.loadData(r.account.id).profile.onboarded ? '/app' : '/onboarding')
  }
  return (
    <AuthCard
      title="Welcome back"
      lede="Log in to the demo account you created in this browser."
      foot={
        <>
          New here? <Link to="/signup" className="link link--dark">Create a demo account</Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="form" data-testid="login-form">
        <Field label="Email" id="li-email">
          <input id="li-email" type="email" autoComplete="email" value={email} onChange={(e) => (setEmail(e.target.value), setErr(null))} />
        </Field>
        <Field label="Password" id="li-pw" error={err}>
          <input id="li-pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => (setPw(e.target.value), setErr(null))} aria-invalid={!!err} />
        </Field>
        <button className="btn btn--light btn--block btn--lg" type="submit" disabled={busy}>
          {busy ? <span className="spinner" /> : 'Log in'}
        </button>
      </form>
    </AuthCard>
  )
}

export function NotFound() {
  return (
    <section className="auth">
      <div className="auth__card glass" style={{ textAlign: 'center' }}>
        <p className="eyebrow eyebrow--sm" style={{ justifyContent: 'center' }}>404</p>
        <h1 className="h3--lg">This page doesn’t exist</h1>
        <p className="auth__lede">The link may be out of date.</p>
        <Link to="/" className="btn btn--light btn--block">Go to start</Link>
      </div>
    </section>
  )
}

export function AboutPrototype() {
  return (
    <section className="prose">
      <p className="eyebrow">About this prototype</p>
      <h1 className="page-title">What’s real, and what’s simulated</h1>
      <div className="card glass prose__card">
        <h2 className="card__title">Simulated</h2>
        <ul className="ticks ticks--dark">
          <li>All money is test money stored in your browser’s localStorage. Deposits and withdrawals just change a number.</li>
          <li>The identity check is a simulation. No documents, bank details or card details are collected.</li>
          <li>Every borrower and opportunity is fictional. Returns and late payments are generated by a simple, deterministic model.</li>
          <li>Time is simulated: “Advance a month” moves the calendar forward one month.</li>
          <li>Accounts are demo-only and exist only on this device.</li>
        </ul>
      </div>
      <div className="card glass prose__card">
        <h2 className="card__title">How the Trust Score works</h2>
        <p>Four transparent factors add up to a score out of 100: on-time repayments (35), saving consistency over 6 months (30), account age up to 12 months (20) and the simulated identity check (15). The credit limit and rate come directly from score tiers, and the Trust Score page shows every input.</p>
      </div>
      <div className="card glass prose__card">
        <h2 className="card__title">Regulatory position</h2>
        <p>Kalo Capital is not authorised or regulated by the Financial Conduct Authority. A real service would need FCA authorisation or a regulated partner, an e-money or payments provider, KYC and AML checks, affordability assessments and a full security review.</p>
      </div>
      <Link to="/" className="link link--dark">Back to start <Icon name="arrowRight" size={16} /></Link>
    </section>
  )
}
