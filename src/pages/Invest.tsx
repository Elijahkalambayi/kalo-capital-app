import { useMemo, useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { AmountForm, Card, CardHead, Money, PageHead, Progress } from '../components/ui'
import { SimulateMonthButton } from '../components/Layout'
import { useUser } from '../lib/store'
import { BAND_INFO, OPPORTUNITIES, getOpp, matchesRisk } from '../lib/opportunities'
import { invest, projectedReturn, raised, MIN_INVEST } from '../lib/engine'
import { gbp, pct } from '../lib/money'
import type { RiskBand } from '../lib/types'
import { monthLabel } from '../lib/dates'

function InvestTabs() {
  return (
    <div className="seg" role="tablist">
      <NavLink to="/invest" end className={({ isActive }) => (isActive ? 'is-on' : '')}>Opportunities</NavLink>
      <NavLink to="/invest/portfolio" className={({ isActive }) => (isActive ? 'is-on' : '')}>My portfolio</NavLink>
    </div>
  )
}

function Band({ b }: { b: RiskBand }) {
  return <span className={`band band--${b}`}>Band {b} · {BAND_INFO[b].label}</span>
}

export function Invest() {
  const { data } = useUser()
  const [filter, setFilter] = useState<'all' | 'match' | RiskBand>('all')
  const list = useMemo(
    () =>
      OPPORTUNITIES.filter((o) => (filter === 'all' ? true : filter === 'match' ? matchesRisk(o.band, data.profile.risk) : o.band === filter)),
    [filter, data.profile.risk],
  )
  return (
    <div>
      <PageHead eyebrow="Peer-to-peer" title="Invest from £1" lede="Back fictional community borrowers with test money. Each one repays monthly with interest over its term." action={<InvestTabs />} />
      <div className="filters" role="group" aria-label="Filter opportunities">
        {([['all', 'All'], ['match', 'Matches my risk'], ['A', 'Band A'], ['B', 'Band B'], ['C', 'Band C']] as const).map(([k, l]) => (
          <button key={k} className={`chip ${filter === k ? 'is-on' : ''}`} onClick={() => setFilter(k)} aria-pressed={filter === k}>
            {l}
          </button>
        ))}
      </div>
      <div className="opp-grid">
        {list.map((o) => {
          const r = raised(data, o.id)
          const full = r >= o.target
          return (
            <Link key={o.id} to={`/invest/${o.id}`} className="opp card glass" data-testid={`opp-${o.id}`}>
              <div className="opp__top">
                <span className="opp__emoji" aria-hidden="true">{o.emoji}</span>
                <Band b={o.band} />
              </div>
              <h2 className="opp__title">{o.title}</h2>
              <p className="opp__by">{o.borrower} · {o.location}</p>
              <p className="opp__sum">{o.summary}</p>
              <div className="opp__stats">
                <div><span>Target return</span><strong>{pct(o.rate)} p.a.</strong></div>
                <div><span>Term</span><strong>{o.term} months</strong></div>
              </div>
              <Progress value={r} max={o.target} label="Funding progress" />
              <p className="opp__raised">
                {full ? 'Fully funded' : `${gbp(r).replace(/\.\d+$/, '')} of ${gbp(o.target).replace(/\.\d+$/, '')} raised`}
                {matchesRisk(o.band, data.profile.risk) && <span className="match">Matches your risk</span>}
              </p>
            </Link>
          )
        })}
      </div>
      {!list.length && <p className="empty">No opportunities match this filter.</p>}
      <p className="fine fine--dark">All borrowers are fictional and figures are illustrative. In real peer-to-peer lending your capital is at risk and returns are not guaranteed.</p>
    </div>
  )
}

export function OpportunityPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { data, run } = useUser()
  const o = getOpp(id)
  const [preview, setPreview] = useState(1000)
  if (!o)
    return (
      <div>
        <PageHead back={{ to: '/invest', label: 'Opportunities' }} title="Opportunity not found" lede="It may have been removed." />
      </div>
    )
  const r = raised(data, o.id)
  const remaining = Math.max(0, o.target - r)
  const mine = data.investments.filter((i) => i.oppId === o.id).reduce((a, i) => a + i.principal, 0)
  const max = Math.min(data.wallet, remaining)
  return (
    <div>
      <PageHead back={{ to: '/invest', label: 'Opportunities' }} eyebrow={o.category} title={o.title} lede={`${o.borrower} · ${o.location}`} />
      <div className="detail-grid">
        <Card>
          <div className="opp__top"><span className="opp__emoji" aria-hidden="true">{o.emoji}</span><Band b={o.band} /></div>
          <p className="detail__p">{o.summary}</p>
          <dl className="dl">
            <div><dt>Purpose</dt><dd>{o.purpose}</dd></div>
            <div><dt>Target return</dt><dd>{pct(o.rate)} per year (simple, flat)</dd></div>
            <div><dt>Term</dt><dd>{o.term} monthly repayments</dd></div>
            <div><dt>Risk</dt><dd>{BAND_INFO[o.band].desc}</dd></div>
            <div><dt>Raised</dt><dd>{gbp(r)} of {gbp(o.target)}</dd></div>
            {mine > 0 && <div><dt>You’ve invested</dt><dd>{gbp(mine)}</dd></div>}
          </dl>
          <Progress value={r} max={o.target} label="Funding progress" />
          <p className="tag tag--ill detail__fict">Fictional sample borrower</p>
        </Card>
        <Card>
          <CardHead title="Invest test money" eyebrow={`Wallet: ${gbp(data.wallet)}`} />
          {remaining <= 0 ? (
            <p className="empty">This opportunity is fully funded.</p>
          ) : data.wallet < MIN_INVEST ? (
            <div className="notice"><Icon name="info" size={18} /><p>You need at least £1 in your wallet. <Link to="/wallet?tab=deposit" className="link link--dark">Add test money</Link></p></div>
          ) : (
            <AmountForm
              label="Amount"
              cta="Invest test money"
              quick={[100, 500, 1000, 2500].filter((q) => q <= max)}
              max={max}
              min={MIN_INVEST}
              testId="invest-form"
              onSubmit={(p) => {
                const res = run((d) => invest(d, o.id, p))
                if (!res.ok) return res.error
                nav('/invest/portfolio')
                return null
              }}
            />
          )}
          <div className="calc">
            <p className="tile__l">Projection calculator</p>
            <div className="calc__row">
              <label htmlFor="calc-range">If you invest <strong>{gbp(preview)}</strong></label>
              <input id="calc-range" type="range" min={100} max={10000} step={100} value={preview} onChange={(e) => setPreview(Number(e.target.value))} />
            </div>
            <p>
              You’d receive about <strong>{gbp(preview + projectedReturn(preview, o.rate, o.term))}</strong> over {o.term} months, including <strong className="pos">{gbp(projectedReturn(preview, o.rate, o.term))}</strong> projected interest, paid as {gbp(Math.round((preview + projectedReturn(preview, o.rate, o.term)) / o.term))} a month.
            </p>
            <p className="fine fine--dark">Projection, not a promise. Late payments can happen; this prototype doesn’t model defaults.</p>
          </div>
        </Card>
      </div>
    </div>
  )
}

export function Portfolio() {
  const { data } = useUser()
  const inv = data.investments
  const active = inv.filter((i) => i.status === 'active')
  const totalIn = inv.reduce((a, i) => a + i.principal, 0)
  const outstandingP = active.reduce((a, i) => a + i.principal - i.principalReturned, 0)
  const earned = inv.reduce((a, i) => a + i.interestEarned, 0)
  const projected = inv.reduce((a, i) => a + projectedReturn(i.principal, i.rate, i.term), 0)
  return (
    <div>
      <PageHead eyebrow="Peer-to-peer" title="My portfolio" lede="Advance a month to receive repayments from your borrowers." action={<InvestTabs />} />
      <div className="kpis">
        <Card as="div" className="kpi"><span className="tile__l">Total invested</span><Money p={totalIn} className="kpi__v" /></Card>
        <Card as="div" className="kpi"><span className="tile__l">Still out</span><Money p={outstandingP} className="kpi__v" /></Card>
        <Card as="div" className="kpi"><span className="tile__l">Interest earned</span><Money p={earned} className="kpi__v pos" /></Card>
        <Card as="div" className="kpi"><span className="tile__l">Projected total interest</span><Money p={projected} className="kpi__v" /></Card>
      </div>
      <Card>
        <CardHead title="Positions" action={<SimulateMonthButton />} />
        {!inv.length ? (
          <div className="empty">
            <p>You haven’t invested yet.</p>
            <Link to="/invest" className="btn btn--light btn--sm">Browse opportunities</Link>
          </div>
        ) : (
          <ul className="pos-list" data-testid="positions">
            {[...inv].reverse().map((i) => {
              const o = getOpp(i.oppId)
              const proj = projectedReturn(i.principal, i.rate, i.term)
              return (
                <li key={i.id} className="pos-row">
                  <span className="opp__emoji opp__emoji--sm" aria-hidden="true">{o?.emoji}</span>
                  <div className="pos-row__main">
                    <Link to={`/invest/${i.oppId}`}><strong>{o?.borrower ?? 'Opportunity'}</strong></Link>
                    <span className="muted">
                      {gbp(i.principal)} · {pct(i.rate)} · {i.monthsPaid}/{i.term} repayments
                      {i.lateMonths > 0 && ` · ${i.lateMonths} late`} · since {monthLabel(data.createdAt, i.startMonth, true)}
                    </span>
                    <Progress value={i.monthsPaid} max={i.term} label="Repayments received" />
                  </div>
                  <div className="pos-row__nums">
                    <span className={`status status--${i.status}`}>{i.status === 'active' ? 'Active' : 'Completed'}</span>
                    <span className="pos">+{gbp(i.interestEarned)}</span>
                    <span className="muted">of +{gbp(proj)} projected</span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
