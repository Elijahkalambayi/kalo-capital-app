import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { AmountForm, Card, CardHead, Money, Modal, PageHead, Progress } from '../components/ui'
import { SimulateMonthButton } from '../components/Layout'
import { useUser } from '../lib/store'
import { TIERS, MIN_SCORE, activeDrawdown, buildSchedule, decide, outstanding } from '../lib/credit'
import { applyForCredit, drawCredit, nextDue, repayNext, settleInFull, settlementAmount } from '../lib/engine'
import { factors, trustScore } from '../lib/trust'
import { gbp, pct } from '../lib/money'
import { monthLabel } from '../lib/dates'

const STATUS_LABEL = { upcoming: 'Upcoming', paid: 'Paid on time', 'paid-late': 'Paid late', missed: 'Missed' } as const

export function Credit() {
  const { data, run, toast } = useUser()
  const c = data.credit
  const score = trustScore(data)
  const preview = decide(data)
  const dd = activeDrawdown(data)
  const [term, setTerm] = useState<3 | 6>(3)
  const [settleOpen, setSettleOpen] = useState(false)
  const [draft, setDraft] = useState(0)
  const past = c.drawdowns.filter((x) => x.status === 'repaid')

  const apply = () => {
    const r = run(applyForCredit)
    if (!r.ok) return toast(r.error, 'error')
    const nc = r.data.credit
    toast(nc.status === 'approved' ? `Approved: ${gbp(nc.limit)} credit line` : 'Not approved this time — see why below', nc.status === 'approved' ? 'ok' : 'error')
  }

  return (
    <div>
      <PageHead eyebrow="Inclusive credit" title="Credit line" lede="Small, fixed-cost credit decided by your Trust Score. Every rule is shown, so you always know why." />
      <div className="detail-grid">
        <Card>
          <CardHead eyebrow="Decision model" title="How your limit is set" />
          <table className="tbl tiers" aria-label="Credit tiers">
            <thead><tr><th>Trust Score</th><th>Limit</th><th>Fixed APR</th></tr></thead>
            <tbody>
              {[...TIERS].reverse().map((t, i, arr) => {
                const hi = arr[i + 1] ? arr[i + 1].min - 1 : 100
                const on = score >= t.min && score <= hi
                return (
                  <tr key={t.min} className={on ? 'is-on' : ''}>
                    <td>{t.min}–{hi}{on && <span className="you">You</span>}</td>
                    <td>{gbp(t.limit)}</td>
                    <td>{pct(t.apr)}</td>
                  </tr>
                )
              })}
              <tr className={score < MIN_SCORE ? 'is-on' : ''}><td>0–{MIN_SCORE - 1}{score < MIN_SCORE && <span className="you">You</span>}</td><td colSpan={2}>Not yet eligible</td></tr>
            </tbody>
          </table>
          <p className="tile__l" style={{ marginTop: 20 }}>Your factors right now</p>
          <ul className="factor-mini">
            {factors(data).map((f) => (
              <li key={f.key}><span>{f.label}</span><strong className="tnum">{f.points.toFixed(1)}/{f.max}</strong></li>
            ))}
            <li className="is-total"><span>Trust Score</span><strong className="tnum">{score}</strong></li>
          </ul>
          <p className="fine fine--dark">Also required: simulated identity check passed and no unpaid missed instalments. Affordability is not assessed in this prototype; a real product would need it.</p>
        </Card>

        <Card data-testid="credit-panel">
          {c.status === 'none' && (
            <>
              <CardHead eyebrow="Apply" title="Check your credit line" />
              <p className="muted">Applying is instant and uses only your Trust Score. Based on today’s score of {score}, you’d be {preview.approved ? <>offered <strong>{gbp(preview.limit)}</strong> at {pct(preview.apr)} APR</> : 'not yet eligible'}.</p>
              <button className="btn btn--light btn--block btn--lg mt" onClick={apply} data-testid="apply-credit">Apply for a credit line</button>
            </>
          )}

          {c.status === 'declined' && (
            <>
              <CardHead eyebrow={`Decision · ${monthLabel(data.createdAt, c.decidedMonth, true)}`} title="Not approved yet" />
              <ul className="reasons">{decide({ ...data, month: data.month }).reasons.map((r) => <li key={r}><Icon name="info" size={14} /> {r}</li>)}</ul>
              <p className="muted">Build your score by saving or investing each month, then re-apply. <Link to="/trust" className="link link--dark">See tips</Link></p>
              <button className="btn btn--light btn--block mt" onClick={apply} data-testid="apply-credit">Re-apply (score now {score})</button>
            </>
          )}

          {c.status === 'approved' && !dd && (
            <>
              <CardHead eyebrow={`Approved at score ${c.decidedScore}`} title={<>Available: <span data-testid="credit-limit">{gbp(c.limit)}</span></>} />
              <p className="muted">Fixed {pct(c.apr)} APR, simple interest. Choose a term and draw test credit into your wallet.</p>
              <div className="seg seg--inline mt" role="radiogroup" aria-label="Term">
                {([3, 6] as const).map((t) => (
                  <button key={t} role="radio" aria-checked={term === t} className={term === t ? 'is-on' : ''} onClick={() => setTerm(t)}>{t} months</button>
                ))}
              </div>
              <AmountForm
                label="Draw amount"
                cta="Draw test credit"
                quick={[1000, 2500, 5000].filter((q) => q <= c.limit)}
                max={c.limit}
                min={500}
                testId="draw-form"
                extra={
                  <DrawPreview apr={c.apr} term={term} onPick={setDraft} draft={draft} limit={c.limit} />
                }
                onSubmit={(p) => {
                  const r = run((d) => drawCredit(d, p, term))
                  return r.ok ? null : r.error
                }}
              />
              <button className="link link--dark link--btn mt" onClick={apply}>Re-assess my limit (score now {score})</button>
            </>
          )}

          {dd && (
            <>
              <CardHead eyebrow={`Drawn ${monthLabel(data.createdAt, dd.startMonth, true)} · ${pct(dd.apr)} APR`} title={<>Owed: <Money p={outstanding(dd)} /></>} />
              <Progress value={dd.totalRepayable - outstanding(dd)} max={dd.totalRepayable} label="Repaid" />
              <p className="muted small">{gbp(dd.totalRepayable - outstanding(dd))} of {gbp(dd.totalRepayable)} repaid · borrowed {gbp(dd.principal)}</p>
              {(() => {
                const n = nextDue(dd)!
                return (
                  <div className={`notice mt ${n.status === 'missed' ? 'notice--warn' : ''}`}>
                    <Icon name={n.status === 'missed' ? 'alert' : 'calendar'} size={18} />
                    <p>
                      {n.status === 'missed' ? <strong>Instalment {n.n} was missed. </strong> : <>Instalment {n.n} of {dd.term} </>}
                      <strong>{gbp(n.amount - n.paid)}</strong> {n.status === 'missed' ? 'is overdue.' : `due by end of ${monthLabel(data.createdAt, n.dueMonth)}.`}
                      {!data.settings.autopay && n.status !== 'missed' && <> If unpaid when the month ends, it’s marked missed. <Link to="/settings" className="link link--dark">Turn on autopay</Link></>}
                    </p>
                  </div>
                )
              })()}
              <div className="btn-row mt">
                <button className="btn btn--light" onClick={() => { const r = run(repayNext); if (!r.ok) toast(r.error, 'error') }} data-testid="repay-next">Pay next instalment</button>
                <button className="btn btn--ghost" onClick={() => setSettleOpen(true)} data-testid="settle-open">Settle in full</button>
              </div>
              <h3 className="sub-h">Repayment schedule</h3>
              <table className="tbl" data-testid="schedule">
                <thead><tr><th>#</th><th>Due</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>
                  {dd.schedule.map((i) => (
                    <tr key={i.n}>
                      <td>{i.n}</td>
                      <td>{monthLabel(data.createdAt, i.dueMonth, true)}</td>
                      <td className="tnum">{gbp(i.amount)}</td>
                      <td><span className={`status status--${i.status}`}>{STATUS_LABEL[i.status]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt"><SimulateMonthButton /></div>
              <Modal open={settleOpen} title="Settle early" onClose={() => setSettleOpen(false)}>
                <p className="muted">Pay the remaining balance now. Interest on instalments not yet due is waived. No early repayment fee.</p>
                <p className="settle-amt"><Money p={settlementAmount(data, dd)} /></p>
                <p className="muted small">Wallet: {gbp(data.wallet)}</p>
                <div className="btn-row mt">
                  <button className="btn btn--light" data-testid="settle-confirm" onClick={() => { const r = run(settleInFull); if (!r.ok) toast(r.error, 'error'); setSettleOpen(false) }}>Pay {gbp(settlementAmount(data, dd))}</button>
                  <button className="btn btn--ghost" onClick={() => setSettleOpen(false)}>Cancel</button>
                </div>
              </Modal>
            </>
          )}
        </Card>
      </div>

      {past.length > 0 && (
        <Card className="mt">
          <CardHead title="Past drawdowns" />
          <ul className="pos-list">
            {[...past].reverse().map((p) => {
              const late = p.schedule.filter((i) => i.status === 'paid-late').length
              return (
                <li key={p.id} className="pos-row">
                  <div className="pos-row__main">
                    <strong>{gbp(p.principal)} over {p.term} months</strong>
                    <span className="muted">Drawn {monthLabel(data.createdAt, p.startMonth, true)} · {pct(p.apr)} APR · {late ? `${late} paid late` : 'all on time'}</span>
                  </div>
                  <span className="status status--paid">Repaid</span>
                </li>
              )
            })}
          </ul>
        </Card>
      )}
      <p className="fine fine--dark">Representative example (illustrative only): borrow £50 over 3 months at 19.9% fixed APR, simple interest, two payments of £17.49 and a final £17.51, total £52.49. Not a real credit offer.</p>
    </div>
  )
}

function DrawPreview({ apr, term, limit, draft, onPick }: { apr: number; term: number; limit: number; draft: number; onPick: (n: number) => void }) {
  const amt = draft || Math.min(limit, 5000)
  const { total, schedule } = buildSchedule(amt, apr, term, 0)
  return (
    <div className="calc">
      <div className="calc__row">
        <label htmlFor="draw-range">Preview: borrow <strong>{gbp(amt)}</strong></label>
        <input id="draw-range" type="range" min={500} max={limit} step={500} value={amt} onChange={(e) => onPick(Number(e.target.value))} />
      </div>
      <p>{term} payments of <strong>{gbp(schedule[0].amount)}</strong>, total <strong>{gbp(total)}</strong> ({gbp(total - amt)} interest).</p>
    </div>
  )
}
