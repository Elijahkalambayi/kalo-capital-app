import { identityCheckBody, nameSchema, onboardingCompleteBody, ROLE_LABEL, ROLE_SUB, USER_ROLES, type riskSchema, type UserRole } from '@kalo/shared'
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
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'
import { tr, tx, useLanguage } from '@/i18n'

type Risk = z.infer<typeof riskSchema>

const RISKS: { key: Risk; label: string; sub: string }[] = [
  { key: 'cautious', label: 'Shifts first', sub: 'Mostly verified shift pay' },
  { key: 'balanced', label: 'Balanced mix', sub: 'A mix of verified shift pay' },
  { key: 'adventurous', label: 'Wider mix', sub: 'Happy with a broader spread of verified shifts' },
]
const STEPS = ['Your name', 'How you’ll use Kalo', 'How to spread money', 'Quick ID check'] as const

export default function Onboarding() {
  useLanguage()
  const C = useColors()
  const { data } = useAppState()
  const { logout } = useSession()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [roles, setRoles] = useState<UserRole[]>([])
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
    if (u.roles?.length) setRoles((r) => (r.length ? r : u.roles))
    if (u.risk) setRisk((r) => r ?? u.risk)
  }, [data])

  const idStatus = data?.user.identityStatus ?? 'none'

  const toggleRole = (role: UserRole) => {
    setRoles((current) => (current.includes(role) ? current.filter((r) => r !== role) : [...current, role]))
    setFields({})
  }

  const next = () => {
    setForm(null)
    if (step === 0) {
      const v = validate(z.object({ name: nameSchema }), { name })
      if (!v.ok) return setFields(v.fields)
      if (!legalName) setLegalName(v.data.name)
    }
    if (step === 1 && roles.length === 0) return setFields({ roles: tr('Pick at least one. You can choose more than one.') })
    if (step === 2 && !risk) return setFields({ risk: tr('Pick how you’d like your money spread.') })
    setFields({})
    setStep((s) => s + 1)
  }

  const finish = () => {
    const v = validate(onboardingCompleteBody, { name, roles, risk })
    if (!v.ok) return setForm(Object.values(v.fields)[0] ?? tr('Please complete every step.'))
    complete.run(v.data, {
      onSuccess: () => toast(tr('Welcome to Kalo — £100 of test money is in your wallet.')),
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
          <Button small variant="ghost" label={tr('Log out')} onPress={() => void logout()} />
        </Row>
        <View style={{ gap: S.sm }}>
          <T v="eyebrow">
            {' '}
            {tr('Step {{1}} of {{2}}', { '1': step + 1, '2': STEPS.length })} · {tr(STEPS[step])}
          </T>
          <Progress value={(step + 1) / STEPS.length} />
        </View>

        {step === 0 ? (
          <>
            <T v="title">{tr('What should we call you?')}</T>
            <Field
              testID="onb-name"
              label={tr('First name')}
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
            <T v="title">{tr('How will you use Kalo, {{1}}?', { '1': name.trim() })}</T>
            <T v="muted">
              {' '}
              {tr(
                'Workers take some earned pay after a shift. Lenders put money in from £1 and aim to earn a small share of draw fees over 1–2 months. You can pick more than one, and change this later.',
              )}{' '}
            </T>
            <View style={{ gap: S.sm }}>
              {USER_ROLES.map((role) => (
                <Chip
                  key={role}
                  testID={`onb-role-${role}`}
                  label={tx(ROLE_LABEL[role])}
                  sub={tx(ROLE_SUB[role])}
                  selected={roles.includes(role)}
                  multi
                  onPress={() => toggleRole(role)}
                />
              ))}
            </View>
            {fields.roles ? <Notice tone="bad">{fields.roles}</Notice> : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <T v="title">{tr('How should we spread your money?')}</T>
            <T v="muted">{tr('This only matters if you put money in the Kalo Pot. You can change it later. Capital at risk.')}</T>
            <View style={{ gap: S.sm }} accessibilityRole="radiogroup">
              {RISKS.map((r) => (
                <Chip
                  key={r.key}
                  testID={`onb-risk-${r.key}`}
                  label={tr(r.label)}
                  sub={tr(r.sub)}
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
            <T v="title">{tr('Quick ID check')}</T>
            <Glass>
              <Row style={{ alignItems: 'flex-start' }}>
                <Icon name="passport" size={22} color={C.accentHi} />
                <T v="muted" style={{ flex: 1, fontSize: 14 }}>
                  {' '}
                  {tr(
                    'This check is pretend. No documents, bank details or card numbers are needed — just type the name you’d use on an ID. Passing it adds 15 points to your Kalo score.',
                  )}{' '}
                </T>
              </Row>
            </Glass>
            {idStatus === 'rejected' ? (
              <Notice testID="id-rejected" tone="bad" title={tr('We couldn’t check that name')}>
                {' '}
                {tr('In this demo, names containing “reject” always fail. Check the spelling and try again.')}{' '}
              </Notice>
            ) : null}
            {idStatus === 'review' ? (
              <Notice testID="id-review" tone="warn" title={tr('This name needs a closer look')}>
                {' '}
                {tr('The pretend check flagged this name (names containing “sanction test” do this on purpose). Try a different legal name to continue.')}{' '}
              </Notice>
            ) : null}
            {idStatus === 'passed' ? (
              <Notice testID="id-passed" tone="good" title={tr('You’re in')}>
                {' '}
                {tr('You’re all set. Finish to open Kalo.')}{' '}
              </Notice>
            ) : (
              <>
                <Field
                  testID="onb-legal-name"
                  label={tr('Legal name')}
                  value={legalName}
                  onChangeText={setLegalName}
                  error={fields.legalName}
                  autoComplete="name"
                  textContentType="name"
                />
                <Checkbox
                  testID="onb-consent"
                  label={tr('I agree to a pretend ID check for this demo.')}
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
            <Button testID="onb-next" label={tr('Continue')} icon="arrowRight" onPress={next} />
          ) : idStatus === 'passed' ? (
            <Button testID="onb-finish" label={tr('Open Kalo')} icon="arrowRight" loading={complete.isPending} onPress={finish} />
          ) : (
            <Button testID="onb-verify" label={tr('Verify and finish')} icon="shield" loading={idCheck.isPending || complete.isPending} onPress={runCheck} />
          )}
          {step > 0 ? <Button variant="ghost" label={tr('Back')} onPress={() => (setStep((s) => s - 1), setFields({}), setForm(null))} /> : null}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  )
}
