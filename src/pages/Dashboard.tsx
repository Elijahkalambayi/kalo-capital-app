import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ActivityList, BigMoney, Card, CardHead, Money } from '../components/ui'
import { ScoreRing } from '../components/ScoreRing'
import { SimulateMonthButton } from '../components/Layout'
import { useUser } from '../lib/store'
import { scoreBand, trustScore } from '../lib/trust'
import { activeDrawdown, outstanding } from '../lib/credit'
import { nextDue } from '../lib/engine'
import { monthLabel } from '../lib/dates'
import { gbp } from '../lib/money'

export function Dashboard() {
  const { data } = useUser()
  const score = trustScore(data)
  const band = scoreBand(score)
  const active = data.investments.filter((i) => i.status === 'active')
  const invested = active.reduce((a, i) => a + i.principal - i.principalReturned, 0)
  const earned = data.investments.reduce((a, i) => a + i.interestEarned, 0)
  const dd = activeDrawdown(data)
  const due = dd ? nextDue(dd) : undefined
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const prev = data.scoreHistory.length > 1 ? data.scoreHistory[data.scoreHistory.length - 2].score : null

  return (
    <div className="dash">
      <header className="dash__head">
        <div>
          <p className="muted">{greet}</p>
          <h1 className="page-title">{data.profile.name}</h1>
        </div>
        <SimulateMonthButton className="btn btn--ghost btn--sm show-sm" />
      </header>

      <div className="dash__grid">
        <Card className="bal-card">
          <div className="bal__row">
            <span className="bal__label">Test wallet balance</span>
            <span className="tag tag--ill">Test money</span>
          </div>
          <BigMoney p={data.wallet} />
          <div className="qa">
            <Link to="/invest" className="qa__btn is-primary"><i><Icon name="plus" size={20} /></i>Invest</Link>
            <Link to="/credit" className="qa__btn"><i><Icon name="credit" size={20} /></i>Credit</Link>
            <Link to="/wallet?tab=deposit" className="qa__btn"><i><Icon name="arrowDown" size={20} /></i>Add</Link>
            <Link to="/wallet?tab=withdraw" className="qa__btn"><i><Icon name="arrowUpRight" size={20} /></i>Withdraw</Link>
          </div>
          <div className="tiles">
            <Link to="/invest/portfolio" className="tile">
              <span className="tile__l">Invested</span>
              <Money p={invested} className="tile__v" />
              <span className="tile__s">{active.length} active position{active.length === 1 ? '' : 's'}</span>
            </Link>
            <Link to="/invest/portfolio" className="tile">
              <span className="tile__l">Returns earned</span>
              <Money p={earned} className="tile__v" />
              <span className="tile__s">Interest received</span>
            </Link>
            <Link to="/credit" className="tile">
              <span className="tile__l">Credit owed</span>
              <Money p={dd ? outstanding(dd) : 0} className="tile__v" />
              <span className="tile__s">{data.credit.status === 'approved' ? `Limit ${gbp(data.credit.limit)}` : 'No credit line'}</span>
            </Link>
          </div>
        </Card>

        <Card className="score-card">
          <CardHead eyebrow="Trust Score" title={band.label} action={<Link to="/trust" className="link link--dark">Breakdown <Icon name="arrowRight" size={14} /></Link>} />
          <div className="score-card__ring">
            <ScoreRing value={score} size={188} />
          </div>
          <p className="score-card__delta">
            {prev === null ? 'Your first score. Advance months to build history.' : score === prev ? 'No change since last month.' : `${score > prev ? '▲' : '▼'} ${Math.abs(score - prev)} since last month`}
          </p>
        </Card>

        {due && dd && (
          <Card className={`due-card ${due.status === 'missed' ? 'is-missed' : ''}`}>
            <i className="tile-ic"><Icon name={due.status === 'missed' ? 'alert' : 'calendar'} size={18} /></i>
            <div>
              <span className="tile__l">{due.status === 'missed' ? 'Missed instalment — pay now' : 'Next credit instalment'}</span>
              <strong><Money p={due.amount - due.paid} /> · due {monthLabel(data.createdAt, due.dueMonth, true)}</strong>
            </div>
            <Link to="/credit" className="btn btn--light btn--sm">Repay</Link>
          </Card>
        )}

        <Card className="act-card">
          <CardHead title="Recent activity" action={<Link to="/activity" className="link link--dark">See all <Icon name="arrowRight" size={14} /></Link>} />
          <ActivityList items={data.activity.slice(0, 6)} createdAt={data.createdAt} />
        </Card>

        <Card className="sim-card">
          <CardHead eyebrow="Simulation" title={`It’s ${monthLabel(data.createdAt, data.month)}`} />
          <p className="muted">Move time forward to receive investment repayments, see credit instalments fall due, and watch your Trust Score respond.</p>
          <SimulateMonthButton className="btn btn--light btn--block" />
        </Card>
      </div>
    </div>
  )
}

export function ActivityPage() {
  const { data } = useUser()
  return (
    <div>
      <header className="page-head">
        <Link to="/app" className="back"><Icon name="arrowLeft" size={16} /> Home</Link>
        <h1 className="page-title">All activity</h1>
      </header>
      <Card>
        <ActivityList items={data.activity} createdAt={data.createdAt} />
      </Card>
    </div>
  )
}
