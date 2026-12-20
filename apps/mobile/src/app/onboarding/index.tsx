import { type goalSchema, identityCheckBody, nameSchema, onboardingCompleteBody, type riskSchema } from '@kalo/shared'
import { useEffect, useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { z } from 'zod'
import { Logo } from '@/components/Brand'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Button, Checkbox, Chip, Field, Glass, Notice, Progress, Row, Screen } from '@/components/ui'
import { useToast } from '@/components/chrome'
import { serverErrors, validate } from '@/lib/forms'
import { useAppState, useKaloMutation } from '@/lib/queries'
import { useSession } from '@/lib/session'
import { C, S } from '@/theme/tokens'

type Goal = z.infer<typeof goalSchema>
type Risk = z.infer<typeof riskSchema>

const GOALS: { key: Goal; label: string; sub: string }[] = [
  { key: 'invest', label: 'Put in to the pot', sub: 'Fund Anytime Pay without seeing who is paid' },
  { key: 'credit', label: 'Take out earned pay', sub: 'Draw privately before payday' },
  { key: 'save', label: 'Build a saving habit', sub: 'Little and often' },
  { key: 'learn', label: 'Learn how money works', sub: 'Explore at my own pace' },
]
const RISKS: { key: Risk; label: string; sub: string }[] = [
  { key: 'cautious', label: 'Earned-Wage Core', sub: 'Prefer verified earned-wage draws' },
  { key: 'balanced', label: 'Balanced', sub: 'A wider mix of verified worker draws' },
  { key: 'adventurous', label: 'Balanced plus', sub: 'Same pot, comfortable with a wider mix' },
]
const STEPS = ['Your name', 'Your goal', 'Risk comfort', 'Identity check'] as const

export default function Onboarding() {
  const { data } = useAppState()
  const { logout } = useSession()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [goal, setGoal] = useState<Goal | null>(null)
  const [risk, setRisk] = useState<Risk | null>(null)
  const [legalName, setLegalName] = useState('')
  const [consent, setConsent] = useState(false)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [form, setForm] = useState<string | null>(null)
  const idCheck = useKaloMutation<z.infer<typeof identityCheckBody>, { status: string; reasons: string[] }>('POST', '/v1/me/onboarding/identity-check')
  const complete = useKaloMutation<z.infer<typeof onboardingCompleteBody>>('POST', '/v1/me/onboarding/complete')

  // Resume where the person left off.
  useEffect(() => {
    if (!data) return
    const u = data.user
    if (u.name) setName((n) => n || u.name)
    if (u.goal) setGoal((g) => g ?? u.goal)
    if (u.risk) setRisk((r) => r ?? u.risk)
  }, [data])

  const idStatus = data?.user.identityStatus ?? 'none'

  const next = () => {
    setForm(null)
    if (step === 0) {
      const v = validate(z.object({ name: nameSchema }), { name })
      if (!v.ok) return setFields(v.fields)
      if (!legalName) setLegalName(v.data.name)
    }
    if (step === 1 && !goal) return setFields({ goal: 'Choose the goal that fits best.' })
    if (step === 2 && !risk) return setFields({ risk: 'Choose how much risk you’re comfortable with.' })
    setFields({})
    setStep((s) => s + 1)
  }

  const finish = () => {
    const v = validate(onboardingCompleteBody, { name, goal, risk })
    if (!v.ok) return setForm(Object.values(v.fields)[0] ?? 'Please complete every step.')
    complete.run(v.data, {
      onSuccess: () => toast('Welcome to Kalo — £100 of test money is in your wallet.'),
      onError: (e) => setForm(serverErrors(e).form),
    })
  }

  const runCheck = () => {
    setForm(null)
    const v = validate(identityCheckBody, { legalName, consent })
    if (!v.ok) return setFields(v.fields)
    setFields({})
    idCheck.run(v.data, {
      onSuccess: (r) => {
        if (r.result.status === 'passed') finish()
      },
      onError: (e) => {
        const s = serverErrors(e)
        setFields(s.fields)
        setForm(s.form)
      },
    })
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen testID={`onboarding-step-${step}`}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Logo height={24} />
          <Button small variant="ghost" label="Log out" onPress={() => void logout()} />
        </Row>
        <View style={{ gap: S.sm }}>
          <T v="eyebrow">
            Step {step + 1} of {STEPS.length} · {STEPS[step]}
          </T>
          <Progress value={(step + 1) / STEPS.length} />
        </View>

        {step === 0 ? (
          <>
            <T v="title">What should we call you?</T>
            <Field
              testID="onb-name"
              label="First name"
              value={name}
              onChangeText={setName}
              error={fields.name}
              autoComplete="given-name"
              textContentType="givenName"
              returnKeyType="next"
              onSubmitEditing={next}
              autoFocus
            />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <T v="title">What brings you to Kalo, {name.trim()}?</T>
            <View style={{ gap: S.sm }} accessibilityRole="radiogroup">
              {GOALS.map((g) => (
                <Chip
                  key={g.key}
                  testID={`onb-goal-${g.key}`}
                  label={g.label}
                  sub={g.sub}
                  selected={goal === g.key}
                  onPress={() => (setGoal(g.key), setFields({}))}
                />
              ))}
            </View>
            {fields.goal ? <Notice tone="bad">{fields.goal}</Notice> : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <T v="title">How do you feel about risk?</T>
            <T v="muted">This sets how the Kalo Pot auto-matches your money. You can change it at any time.</T>
            <View style={{ gap: S.sm }} accessibilityRole="radiogroup">
              {RISKS.map((r) => (
                <Chip
                  key={r.key}
                  testID={`onb-risk-${r.key}`}
                  label={r.label}
                  sub={r.sub}
                  selected={risk === r.key}
                  onPress={() => (setRisk(r.key), setFields({}))}
                />
              ))}
            </View>
            {fields.risk ? <Notice tone="bad">{fields.risk}</Notice> : null}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <T v="title">Quick identity check</T>
            <Glass>
              <Row style={{ alignItems: 'flex-start' }}>
                <Icon name="passport" size={22} color={C.accentHi} />
                <T v="muted" style={{ flex: 1, fontSize: 14 }}>
                  This check is simulated. No documents, bank details or card numbers are needed — just type the name you’d use on an ID. Passing it adds 15
                  points to your Trust Score.
                </T>
              </Row>
            </Glass>
            {idStatus === 'rejected' ? (
              <Notice testID="id-rejected" tone="bad" title="We couldn’t verify that name">
                In this sandbox, names containing “reject” always fail. Check the spelling and try again.
              </Notice>
            ) : null}
            {idStatus === 'review' ? (
              <Notice testID="id-review" tone="warn" title="Your check needs a manual review">
                The simulated screening flagged this name (names containing “sanction test” do this on purpose). Try a different legal name to continue.
              </Notice>
            ) : null}
            {idStatus === 'passed' ? (
              <Notice testID="id-passed" tone="good" title="Identity verified">
                You’re all set. Finish to open your dashboard.
              </Notice>
            ) : (
              <>
                <Field
                  testID="onb-legal-name"
                  label="Legal name"
                  value={legalName}
                  onChangeText={setLegalName}
                  error={fields.legalName}
                  autoComplete="name"
                  textContentType="name"
                />
                <Checkbox
                  testID="onb-consent"
                  label="I agree to a simulated identity check for this prototype."
                  value={consent}
                  onChange={setConsent}
                  error={fields.consent}
                />
              </>
            )}
          </>
        ) : null}

        {form ? (
          <Notice testID="onboarding-error" tone="bad">
            {form}
          </Notice>
        ) : null}

        <View style={{ gap: S.md }}>
          {step < 3 ? (
            <Button testID="onb-next" label="Continue" icon="arrowRight" onPress={next} />
          ) : idStatus === 'passed' ? (
            <Button testID="onb-finish" label="Open my dashboard" icon="arrowRight" loading={complete.isPending} onPress={finish} />
          ) : (
            <Button testID="onb-verify" label="Verify and finish" icon="shield" loading={idCheck.isPending || complete.isPending} onPress={runCheck} />
          )}
          {step > 0 ? <Button variant="ghost" label="Back" onPress={() => (setStep((s) => s - 1), setFields({}), setForm(null))} /> : null}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  )
}
