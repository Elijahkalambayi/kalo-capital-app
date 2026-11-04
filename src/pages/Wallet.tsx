import { useSearchParams } from 'react-router-dom'
import { ActivityList, AmountForm, BigMoney, Card, CardHead, PageHead } from '../components/ui'
import { useUser } from '../lib/store'
import { deposit, withdraw, MAX_DEPOSIT } from '../lib/engine'
import { Icon } from '../components/Icon'

export function Wallet() {
  const { data, run } = useUser()
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') === 'withdraw' ? 'withdraw' : 'deposit'
  const walletActs = data.activity.filter((a) => a.amount !== undefined)
  return (
    <div>
      <PageHead eyebrow="Test wallet" title="Wallet" lede="Add or remove fake funds instantly. Nothing here touches a real bank account." />
      <div className="detail-grid">
        <Card>
          <span className="bal__label">Available test money</span>
          <BigMoney p={data.wallet} />
          <div className="seg seg--inline mt" role="tablist" aria-label="Wallet action">
            <button role="tab" aria-selected={tab === 'deposit'} className={tab === 'deposit' ? 'is-on' : ''} onClick={() => setSp({ tab: 'deposit' }, { replace: true })} data-testid="tab-deposit">Add money</button>
            <button role="tab" aria-selected={tab === 'withdraw'} className={tab === 'withdraw' ? 'is-on' : ''} onClick={() => setSp({ tab: 'withdraw' }, { replace: true })} data-testid="tab-withdraw">Withdraw</button>
          </div>
          {tab === 'deposit' ? (
            <AmountForm
              key="dep"
              label="Add test money"
              cta="Add test money"
              quick={[500, 1000, 2500, 5000]}
              testId="deposit-form"
              onSubmit={(p) => {
                if (p > MAX_DEPOSIT) return 'The most you can add in one go is £1,000.00 of test money.'
                const r = run((d) => deposit(d, p))
                return r.ok ? null : r.error
              }}
            />
          ) : (
            <AmountForm
              key="wd"
              label="Withdraw test money"
              cta="Withdraw test money"
              quick={[500, 1000, 2500].filter((q) => q <= data.wallet)}
              max={data.wallet}
              testId="withdraw-form"
              ctaTone="light"
              onSubmit={(p) => {
                const r = run((d) => withdraw(d, p))
                return r.ok ? null : r.error
              }}
            />
          )}
          <div className="notice mt">
            <Icon name="shield" size={18} />
            <p>Kalo will never ask for card or bank details in this prototype. Depositing also counts as a saving month for your Trust Score.</p>
          </div>
        </Card>
        <Card>
          <CardHead title="Wallet history" />
          <ActivityList items={walletActs.slice(0, 15)} createdAt={data.createdAt} empty="No wallet movements yet." />
        </Card>
      </div>
    </div>
  )
}
