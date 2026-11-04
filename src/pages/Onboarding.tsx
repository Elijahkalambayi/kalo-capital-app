import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Field, Progress } from '../components/ui'
import { useUser } from '../lib/store'
import { completeOnboarding, passIdCheck } from '../lib/engine'
import type { Goal, Risk } from '../lib/types'

export const GOALS: { id: Goal; label: string; desc: string; icon: string }[] = [
  { id: 'invest', label: 'Start investing', desc: 'Put small amounts to work in community projects.', icon: 'seed' },
  { id: 'credit', label: 'Build my credit', desc: 'Access a fair credit line and grow my Trust Score.', icon: 'gauge' },
  { id: 'save', label: 'Save regularly', desc: 'Build a habit of putting money aside each month.', icon: 'wallet' },
  { id: 'learn', label: 'Learn about money', desc: 'Explore how investing and credit work, safely.', icon: 'book' },
]
export const RISKS: { id: Risk; label: string; desc: string }[] = [
  { id: 'cautious', label: 'Cautious', desc: 'Lower-risk (band A) opportunities only are highlighted.' },
  { id: 'balanced', label: 'Balanced', desc: 'Bands A and B highlighted. A mix of steady and growing.' },
  { id: 'adventurous', label: 'Adventurous', desc: 'All bands, including higher-risk, higher-return (C).' },
]

const ID_STEPS = ['Checking name format', 'Simulating document check', 'Simulating liveness check', 'Simulated result: passed']

export function Onboarding() {
  const nav = useNavigate()
  const { data, run } = useUser()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(data.profile.name)
  const [goal, setGoal] = useState<Goal | null>(data.profile.goal)
  const [risk, setRisk] = useState<Risk | null>(data.profile.risk)
  const [err, setErr] = useState<string | null>(null)
  const [idProgress, setIdProgress] = useState(data.profile.idCheck === 'passed' ? ID_STEPS.length : -1)

  useEffect(() => {
    if (data.profile.onboarded) nav('/app', { replace: true })
  }, [data.profile.onboarded, nav])

  useEffect(() => {
    if (idProgress < 0 || idProgress >= ID_STEPS.length) return
    const t = window.setTimeout(() => {
      const next = idProgress + 1
      setIdProgress(next)
      if (next === ID_STEPS.length) run(passIdCheck, { silent: true })
    }, 550)
    return () => window.clearTimeout(t)
  }, [idProgress, run])

  const next = () => {
    setErr(null)
    if (step === 0 && name.trim().length < 2) return setErr('Please enter your first name (2+ characters).')
    if (step === 1 && !goal) return setErr('Choose a goal to continue.')
    if (step === 2 && !risk) return setErr('Choose a risk preference to continue.')
    if (step === 3) {
      if (data.profile.idCheck !== 'passed') return setErr('Run the simulated identity check first.')
      const r = run((d) => completeOnboarding(d, { name, goal: goal!, risk: risk! }))
      if (!r.ok) return setErr(r.error)
      nav('/app')
      return
    }
    setStep(step + 1)
  }

  const titles = ['What should we call you?', 'What’s your main goal?', 'How do you feel about risk?', 'Identity check (simulated)']
  return (
    <section className="onb">
      <div className="onb__card glass" data-testid="onboarding">
        <div className="onb__top">
          <span className="onb__count">Step {step + 1} of 4</span>
          {step > 0 && (
            <button className="link link--dark link--btn" onClick={() => (setStep(step - 1), setErr(null))}>
              <Icon name="arrowLeft" size={14} /> Back
            </button>
          )}
        </div>
        <Progress value={step + 1} max={4} label="Onboarding progress" />
        <h1 className="h3--lg onb__title">{titles[step]}</h1>

        {step === 0 && (
          <Field label="First name" id="onb-name" error={err}>
            <input id="onb-name" value={name} autoFocus maxLength={40} autoComplete="given-name" onChange={(e) => (setName(e.target.value), setErr(null))} onKeyDown={(e) => e.key === 'Enter' && next()} placeholder="e.g. Alex" />
          </Field>
        )}

        {step === 1 && (
          <div className="choices" role="radiogroup" aria-label="Goal">
            {GOALS.map((g) => (
              <button key={g.id} role="radio" aria-checked={goal === g.id} className={`choice ${goal === g.id ? 'is-on' : ''}`} onClick={() => (setGoal(g.id), setErr(null))}>
                <i className="tile-ic"><Icon name={g.icon} size={18} /></i>
                <span><strong>{g.label}</strong><small>{g.desc}</small></span>
              </button>
            ))}
          </div>
        )}

        {step === 2 && (
          <div className="choices" role="radiogroup" aria-label="Risk preference">
            {RISKS.map((r) => (
              <button key={r.id} role="radio" aria-checked={risk === r.id} className={`choice ${risk === r.id ? 'is-on' : ''}`} onClick={() => (setRisk(r.id), setErr(null))}>
                <span><strong>{r.label}</strong><small>{r.desc}</small></span>
              </button>
            ))}
            <p className="fine fine--dark">This only changes which opportunities are highlighted. Capital in real peer-to-peer lending is at risk.</p>
          </div>
        )}

        {step === 3 && (
          <div className="idcheck">
            <div className="notice">
              <Icon name="info" size={18} />
              <p><strong>This is a simulation.</strong> No documents, photos, bank or card details are collected. In production, a regulated identity provider would run real KYC checks.</p>
            </div>
            <ul className="idcheck__steps">
              {ID_STEPS.map((s, i) => (
                <li key={s} className={idProgress > i ? 'is-done' : idProgress === i ? 'is-busy' : ''}>
                  <i>{idProgress > i ? <Icon name="check" size={14} /> : idProgress === i ? <span className="spinner spinner--light" /> : null}</i>
                  {s}
                </li>
              ))}
            </ul>
            {data.profile.idCheck !== 'passed' && (
              <button className="btn btn--ghost btn--block" onClick={() => (setIdProgress(0), setErr(null))} disabled={idProgress >= 0} data-testid="run-id-check">
                <Icon name="shield" size={16} /> {idProgress >= 0 ? 'Checking…' : 'Run simulated identity check'}
              </button>
            )}
            {err && <p className="field__error" role="alert"><Icon name="alert" size={14} /> {err}</p>}
          </div>
        )}

        {step !== 0 && step !== 3 && err && <p className="field__error" role="alert"><Icon name="alert" size={14} /> {err}</p>}

        <button className="btn btn--light btn--block btn--lg onb__next" onClick={next} data-testid="onb-next" disabled={step === 3 && data.profile.idCheck !== 'passed'}>
          {step === 3 ? 'Finish and get £100 test money' : 'Continue'} <Icon name="arrowRight" size={18} />
        </button>
      </div>
    </section>
  )
}
