import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Card, CardHead, Field, Modal, PageHead } from '../components/ui'
import { useUser } from '../lib/store'
import { updateProfile, updateSettings } from '../lib/engine'
import * as storage from '../lib/storage'
import { GOALS, RISKS } from './Onboarding'
import type { Goal, Risk } from '../lib/types'
import { monthLabel } from '../lib/dates'

function Toggle({ checked, onChange, label, desc, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc: string; testId?: string }) {
  return (
    <label className="toggle-row">
      <span>
        <strong>{label}</strong>
        <small>{desc}</small>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <i className="toggle" aria-hidden="true" />
    </label>
  )
}

export function Settings() {
  const nav = useNavigate()
  const { data, account, run, setSession, replaceData, toast } = useUser()
  const [name, setName] = useState(data.profile.name)
  const [goal, setGoal] = useState<Goal>(data.profile.goal || 'invest')
  const [risk, setRisk] = useState<Risk>(data.profile.risk || 'balanced')
  const [err, setErr] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | 'reset' | 'delete' | 'wipe'>(null)

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const r = run((d) => updateProfile(d, { name, goal, risk }))
    setErr(r.ok ? null : r.error)
  }

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ account: { email: account.email, createdAt: account.createdAt }, data }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'kalo-demo-data.json'
    a.click()
    URL.revokeObjectURL(url)
    toast('Demo data exported.')
  }

  const doConfirm = () => {
    if (confirm === 'reset') {
      replaceData(storage.resetAccountData(account.id))
      setConfirm(null)
      toast('Demo reset. Let’s start again.')
      nav('/onboarding')
    } else if (confirm === 'delete') {
      storage.deleteAccount(account.id)
      setSession(null)
      nav('/')
    } else if (confirm === 'wipe') {
      storage.wipeAllDemoData()
      setSession(null)
      nav('/')
    }
  }

  return (
    <div>
      <PageHead eyebrow="Account" title="Settings" lede={`Signed in as ${account.email} · demo account created ${new Date(account.createdAt).toLocaleDateString('en-GB')}`} />
      <div className="detail-grid">
        <Card>
          <CardHead title="Profile" />
          <form onSubmit={save} className="form" noValidate data-testid="profile-form">
            <Field label="First name" id="set-name" error={err}>
              <input id="set-name" value={name} maxLength={40} onChange={(e) => (setName(e.target.value), setErr(null))} />
            </Field>
            <Field label="Goal" id="set-goal">
              <select id="set-goal" value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
                {GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
            </Field>
            <Field label="Risk preference" id="set-risk" hint={RISKS.find((r) => r.id === risk)?.desc}>
              <select id="set-risk" value={risk} onChange={(e) => setRisk(e.target.value as Risk)}>
                {RISKS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </Field>
            <button className="btn btn--light" type="submit">Save profile</button>
          </form>
        </Card>

        <Card>
          <CardHead title="Preferences" />
          <Toggle label="Autopay credit instalments" desc="When a month ends, pay any instalment due from your test wallet if there’s enough." checked={data.settings.autopay} onChange={(v) => run((d) => updateSettings(d, { autopay: v }), { silent: true })} testId="toggle-autopay" />
          <Toggle label="Hide balances" desc="Mask amounts on screen, handy when demoing in public." checked={data.settings.hideBalances} onChange={(v) => run((d) => updateSettings(d, { hideBalances: v }), { silent: true })} testId="toggle-hide" />
          <dl className="dl mt">
            <div><dt>Identity check</dt><dd>{data.profile.idCheck === 'passed' ? 'Simulated check passed' : 'Not done'}</dd></div>
            <div><dt>Simulated date</dt><dd>{monthLabel(data.createdAt, data.month)} (month {data.month})</dd></div>
          </dl>
        </Card>

        <Card>
          <CardHead title="Demo controls" />
          <div className="stack">
            <button className="btn btn--ghost btn--block" onClick={exportData}><Icon name="download" size={16} /> Export my demo data (JSON)</button>
            <button className="btn btn--light btn--block" onClick={() => setConfirm('reset')} data-testid="reset-demo"><Icon name="repeat" size={16} /> Reset demo</button>
            <button className="btn btn--ghost btn--block" onClick={() => { storage.logOut(); setSession(null); nav('/login') }} data-testid="logout"><Icon name="logout" size={16} /> Log out</button>
            <button className="btn btn--ghost btn--block btn--danger" onClick={() => setConfirm('delete')}><Icon name="trash" size={16} /> Delete this demo account</button>
            <button className="btn btn--ghost btn--block btn--danger" onClick={() => setConfirm('wipe')}><Icon name="trash" size={16} /> Erase all demo data on this device</button>
          </div>
        </Card>
      </div>

      <Modal open={confirm !== null} title={confirm === 'reset' ? 'Reset the demo?' : confirm === 'delete' ? 'Delete this account?' : 'Erase everything?'} onClose={() => setConfirm(null)}>
        <p className="muted">
          {confirm === 'reset' && 'Your wallet, investments, credit, activity and Trust Score will be cleared and you’ll go through onboarding again with a fresh £100 of test money. Your login stays.'}
          {confirm === 'delete' && 'This removes your demo login and all its data from this browser.'}
          {confirm === 'wipe' && 'This removes every Kalo demo account and all data stored in this browser.'}
        </p>
        <div className="btn-row mt">
          <button className="btn btn--light" onClick={doConfirm} data-testid="confirm-yes">{confirm === 'reset' ? 'Reset demo' : 'Delete'}</button>
          <button className="btn btn--ghost" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      </Modal>
    </div>
  )
}
