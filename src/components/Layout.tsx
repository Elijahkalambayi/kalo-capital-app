import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Logo } from '../brand/Logo'
import { Icon } from './Icon'
import { Banner, Toasts } from './ui'
import { useKalo } from '../lib/store'
import { advanceMonth } from '../lib/engine'
import { monthLabel } from '../lib/dates'

export const LANDING_URL = 'https://kalo-capital.pages.dev/'

const APP_LINKS = [
  { to: '/app', label: 'Home', icon: 'home', end: true },
  { to: '/invest', label: 'Invest', icon: 'chart' },
  { to: '/credit', label: 'Credit', icon: 'credit' },
  { to: '/trust', label: 'Trust', icon: 'gauge' },
  { to: '/wallet', label: 'Wallet', icon: 'wallet' },
]

function useScrolled() {
  const [s, setS] = useState(false)
  useEffect(() => {
    const on = () => setS(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return s
}

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => window.scrollTo(0, 0), [pathname])
  return null
}

function Backdrop() {
  return (
    <div className="app-bg" aria-hidden="true">
      <div className="hero__grid" />
      <div className="hero__glow hero__glow--a" />
      <div className="hero__glow hero__glow--b" />
    </div>
  )
}

export function SimulateMonthButton({ className = 'btn btn--ghost btn--sm' }: { className?: string }) {
  const { run } = useKalo()
  return (
    <button className={className} onClick={() => run(advanceMonth)} data-testid="advance-month">
      <Icon name="forward" size={16} /> Advance a month
    </button>
  )
}

function Footer() {
  const year = new Date().getFullYear()
  return (
    <footer className="app-footer">
      <div className="container">
        <div className="app-footer__top">
          <Logo height={40} />
          <nav aria-label="Footer" className="app-footer__links">
            <a href={LANDING_URL} target="_blank" rel="noreferrer">
              About Kalo Capital <Icon name="arrowUpRight" size={14} />
            </a>
            <Link to="/about-prototype">About this prototype</Link>
          </nav>
        </div>
        <div className="footer__disclaimer">
          <p>
            <strong>Important information.</strong> This is an interactive prototype for demonstration only. All balances, investments, credit and Trust Scores are simulated with test money stored in your browser. Kalo Capital is not authorised or regulated by the Financial Conduct Authority (FCA), does not hold customer money, and does not provide lending, investment or any other regulated financial services. All borrowers and opportunities shown are fictional.
          </p>
        </div>
        <div className="footer__bottom">
          <span>© {year} Kalo Capital. Prototype build.</span>
          <span>United Kingdom</span>
        </div>
      </div>
    </footer>
  )
}

export function AppShell() {
  const { data } = useKalo()
  const scrolled = useScrolled()
  const initials = (data?.profile.name || '?').trim().slice(0, 2).toUpperCase()
  return (
    <div className="shell shell--app">
      <ScrollTop />
      <Backdrop />
      <div className={`topbar ${scrolled ? 'is-scrolled' : ''}`}>
        <Banner />
        <header className="nav-app">
          <div className="container nav-app__inner">
            <Link to="/app" className="nav__brand" aria-label="Kalo Capital — home">
              <Logo height={34} />
            </Link>
            <nav className="nav__links" aria-label="Primary">
              {APP_LINKS.map((l) => (
                <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'is-active' : '')}>
                  {l.label}
                </NavLink>
              ))}
            </nav>
            <div className="nav__cta">
              {data && (
                <span className="month-pill" title="Simulated date" data-testid="sim-month">
                  <Icon name="calendar" size={14} /> {monthLabel(data.createdAt, data.month, true)}
                </span>
              )}
              <SimulateMonthButton className="btn btn--ghost btn--sm hide-sm" />
              <NavLink to="/settings" className="avatar-btn" aria-label="Settings and profile" data-testid="nav-settings">
                {initials}
              </NavLink>
            </div>
          </div>
        </header>
      </div>
      <main className="main container" id="main">
        <Outlet />
      </main>
      <Footer />
      <nav className="tabbar" aria-label="App">
        {APP_LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `tabbar__item ${isActive ? 'is-active' : ''}`}>
            <Icon name={l.icon} size={20} />
            <span>{l.label}</span>
          </NavLink>
        ))}
      </nav>
      <Toasts />
    </div>
  )
}

export function PublicShell({ children }: { children?: ReactNode }) {
  const scrolled = useScrolled()
  const { account } = useKalo()
  return (
    <div className="shell shell--public">
      <ScrollTop />
      <Backdrop />
      <div className={`topbar ${scrolled ? 'is-scrolled' : ''}`}>
        <Banner />
        <header className="nav-app">
          <div className="container nav-app__inner">
            <Link to="/" className="nav__brand" aria-label="Kalo Capital prototype — start">
              <Logo height={34} />
            </Link>
            <div className="nav__cta">
              {account ? (
                <Link to="/app" className="btn btn--light btn--sm">
                  Open app
                </Link>
              ) : (
                <>
                  <Link to="/login" className="btn btn--ghost btn--sm">
                    Log in
                  </Link>
                  <Link to="/signup" className="btn btn--light btn--sm">
                    Create demo account
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>
      </div>
      <main className="main main--public container">{children ?? <Outlet />}</main>
      <Footer />
      <Toasts />
    </div>
  )
}
