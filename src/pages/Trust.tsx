import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Card, CardHead, PageHead } from '../components/ui'
import { ScoreRing } from '../components/ScoreRing'
import { SimulateMonthButton } from '../components/Layout'
import { useUser } from '../lib/store'
import { factors, repaymentStats, scoreBand, tips, trustScore } from '../lib/trust'
import { monthLabel } from '../lib/dates'

function HistoryChart({ points, createdAt }: { points: { month: number; score: number }[]; createdAt: number }) {
  const W = 600
  const H = 200
  const pad = { l: 34, r: 12, t: 14, b: 28 }
  const pts = points.slice(-13)
  const n = Math.max(pts.length - 1, 1)
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / n
  const y = (s: number) => pad.t + (H - pad.t - pad.b) * (1 - s / 100)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.score).toFixed(1)}`).join(' ')
  const area = pts.length > 1 ? `${d} L${x(pts.length - 1)} ${H - pad.b} L${x(0)} ${H - pad.b}Z` : ''
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Trust Score history">
      <defs>
        <linearGradient id="hist" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--accent-hi)" stopOpacity=".28" />
          <stop offset="1" stopColor="var(--accent-hi)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 25, 50, 75, 100].map((g) => (
        <g key={g}>
          <line x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} stroke="rgba(245,245,242,.07)" />
          <text x={pad.l - 8} y={y(g) + 4} textAnchor="end" className="chart__t">{g}</text>
        </g>
      ))}
      {area && <path d={area} fill="url(#hist)" />}
      <path d={d} fill="none" stroke="var(--accent-hi)" strokeWidth="2" />
      {pts.map((p, i) => (
        <g key={p.month}>
          <circle cx={x(i)} cy={y(p.score)} r="3.5" fill="var(--accent-hi)" />
          {(pts.length <= 7 || i % 2 === 0 || i === pts.length - 1) && (
            <text x={x(i)} y={H - 8} textAnchor="middle" className="chart__t">{monthLabel(createdAt, p.month, true).split(' ')[0]}</text>
          )}
        </g>
      ))}
    </svg>
  )
}

export function Trust() {
  const { data } = useUser()
  const score = trustScore(data)
  const band = scoreBand(score)
  const fs = factors(data)
  const r = repaymentStats(data)
  return (
    <div>
      <PageHead eyebrow="Behavioural" title="Trust Score" lede="A transparent 0–100 score built from how you behave with money, not from a credit file." />
      <div className="detail-grid">
        <Card className="trust-hero">
          <ScoreRing value={score} size={220} />
          <div>
            <h2 className="h3--lg">{band.label}</h2>
            <p className="muted">{r.resolved ? `${r.onTime} of ${r.resolved} instalments paid on time.` : 'No repayment history yet.'} Updated every time you act or a month passes.</p>
            <div className="mt"><SimulateMonthButton /></div>
          </div>
        </Card>
        <Card>
          <CardHead title="Breakdown" eyebrow="Where your points come from" />
          <ul className="factors" data-testid="factors">
            {fs.map((f) => (
              <li key={f.key}>
                <div className="factors__row">
                  <strong>{f.label}</strong>
                  <span className="tnum">{f.points.toFixed(1)} / {f.max}</span>
                </div>
                <div className="factor-bar"><i style={{ width: `${(f.points / f.max) * 100}%` }} /></div>
                <p className="muted small">{f.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHead title="History" eyebrow="Last 12 simulated months" />
          {data.scoreHistory.length < 2 ? (
            <div className="empty"><p>Advance a month to start building a history chart.</p></div>
          ) : (
            <HistoryChart points={data.scoreHistory} createdAt={data.createdAt} />
          )}
        </Card>
        <Card>
          <CardHead title="Tips to improve" />
          <ul className="tips">
            {tips(data).map((t) => (
              <li key={t}><i className="tile-ic tile-ic--sm"><Icon name="sparkle" size={14} /></i>{t}</li>
            ))}
          </ul>
          <div className="btn-row mt">
            <Link to="/wallet?tab=deposit" className="btn btn--light btn--sm">Add test money</Link>
            <Link to="/credit" className="btn btn--ghost btn--sm">Credit line</Link>
          </div>
        </Card>
      </div>
      <p className="fine fine--dark">The Trust Score is a prototype model for demonstration. It is not a credit-reference agency score and is not shared with anyone.</p>
    </div>
  )
}
