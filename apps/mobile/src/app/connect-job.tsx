import {
  PAYROLL_ROTA_CONNECTORS,
  PAYROLL_ROTA_LABEL,
  PAYDAY_SETTLEMENT_NOTE,
  PROTOTYPE_EMPLOYER_NOTICE,
  type ConnectedJobDTO,
  type StateDTO,
} from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Checkbox, Chip, Field, Glass, KV, Notice, Screen, Tag } from '@/components/ui'
import { errorMessage } from '@/lib/api'
import { gbp } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { S } from '@/theme/tokens'
import { tr, tx, useLanguage } from '@/i18n'

export default function ConnectJob() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Connect Your Job')} close />
      <WithState>{(s) => <Body s={s} />}</WithState>
    </View>
  )
}

function Body({ s }: { s: StateDTO }) {
  const job = s.earnedPay.connectedJob
  return (
    <Screen testID="connect-job-screen" padTop={false}>
      {job ? <ConnectedCard job={job} /> : <ConnectForm />}
      <ConnectorsPreview />
      <T v="fine">{tx(PROTOTYPE_EMPLOYER_NOTICE)}</T>
    </Screen>
  )
}

function ConnectedCard({ job }: { job: ConnectedJobDTO }) {
  const toast = useToast()
  const unlink = useKaloMutation<Record<string, never>>('POST', '/v1/me/work/unlink')
  const [switching, setSwitching] = useState(false)
  if (switching) return <ConnectForm onCancel={() => setSwitching(false)} />
  return (
    <Glass testID="connected-job-card">
      <T v="eyebrow">{tr('Connected Job')}</T>
      <T v="h3">{job.employerName}</T>
      <Tag tone="good">{job.verified ? tr('Verified workplace') : tr('Pending')}</Tag>
      <KV k={tr('Pay cycle')} v={tx(job.payCycleLabel)} />
      <KV k={tr('Verified hourly rate')} v={`${gbp(job.hourlyRate)}/h`} testID="connected-hourly-rate" />
      <KV k={tr('Shift sync')} v={tx(job.shiftSyncLabel)} />
      <T v="small">{tx(job.paydayNote || PAYDAY_SETTLEMENT_NOTE)}</T>
      <Button testID="switch-employer" variant="ghost" label={tr('Switch employer')} onPress={() => setSwitching(true)} />
      <Button
        testID="unlink-job"
        variant="ghost"
        label={tr('Unlink this job')}
        loading={unlink.isPending}
        onPress={() =>
          unlink.run(
            {},
            {
              onSuccess: (r) => toast(r.message),
              onError: (e) => toast(errorMessage(e), 'bad'),
            },
          )
        }
      />
    </Glass>
  )
}

function ConnectForm({ onCancel }: { onCancel?: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState<'invite' | 'email'>('invite')
  const [inviteCode, setInviteCode] = useState('')
  const [workEmail, setWorkEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const connect = useKaloMutation<{ inviteCode?: string; workEmail?: string; consent: true }>('POST', '/v1/me/work/connect')

  const submit = () => {
    if (mode === 'invite' && !inviteCode.trim()) return setError(tr('Enter the invite code from your employer.'))
    if (mode === 'email' && !workEmail.trim()) return setError(tr('Enter your work email.'))
    if (!consent) return setError(tr('Please confirm this simulated job connection.'))
    setError(null)
    connect.run(mode === 'invite' ? { inviteCode: inviteCode.trim(), consent: true } : { workEmail: workEmail.trim(), consent: true }, {
      onSuccess: (r) => {
        toast(r.message)
        onCancel?.()
      },
      onError: (e) => setError(errorMessage(e)),
    })
  }

  return (
    <Glass testID="connect-job-form">
      <T v="eyebrow">{tr('Link your workplace')}</T>
      <T v="h3">{tr('Connect Your Job')}</T>
      <T v="muted">
        {' '}
        {tr(
          'Pop in the invite code from your employer, or use your work email if they already joined the pilot. This is a simulated connection for the prototype.',
        )}{' '}
      </T>
      <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
        <Chip testID="connect-mode-invite" label={tr('Invite code')} selected={mode === 'invite'} onPress={() => (setMode('invite'), setError(null))} />
        <Chip testID="connect-mode-email" label={tr('Work email')} selected={mode === 'email'} onPress={() => (setMode('email'), setError(null))} />
      </View>
      {mode === 'invite' ? (
        <Field
          testID="invite-code"
          label={tr('Employer invite code')}
          value={inviteCode}
          onChangeText={setInviteCode}
          autoCapitalize="characters"
          autoCorrect={false}
          hint={tr('Try KALO-DEMO for Northgate Logistics Ltd, or APEX-LON for Apex Hospitality Group.')}
        />
      ) : (
        <Field
          testID="work-email"
          label={tr('Work email')}
          value={workEmail}
          onChangeText={setWorkEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          hint={tr('Try you@northgate-logistics.example or you@apex-hospitality.example.')}
        />
      )}
      <Checkbox
        testID="connect-consent"
        label={tr('I understand this is a simulated employer connection for the prototype.')}
        value={consent}
        onChange={setConsent}
      />
      {error ? (
        <Notice testID="connect-error" tone="bad">
          {error}
        </Notice>
      ) : null}
      <Button testID="connect-submit" label={tr('Connect job')} icon="arrowRight" loading={connect.isPending} onPress={submit} />
      {onCancel ? <Button variant="ghost" label={tr('Keep current job')} onPress={onCancel} /> : null}
    </Glass>
  )
}

function ConnectorsPreview() {
  return (
    <Glass testID="payroll-connectors-preview">
      <T v="eyebrow">{tr('Coming next')}</T>
      <T v="h3">{tr('Payroll & Rota Connectors')}</T>
      <T v="small">{tr('When a workplace is ready, their HR and rota tools can plug in so hours arrive without a spreadsheet.')}</T>
      <View style={{ gap: S.sm }}>
        {PAYROLL_ROTA_CONNECTORS.map((c) => (
          <Chip key={c} testID={`payroll-preview-${c}`} label={tx(PAYROLL_ROTA_LABEL[c])} sub={tr('API connector preview')} onPress={() => undefined} />
        ))}
      </View>
      <T v="small">{tr('Open Banking bank-income checks are planned later for workers whose employer has not joined yet.')}</T>
      <Button variant="ghost" label={tr('Employer Pilot Portal')} onPress={() => router.push('/employer-portal')} />
    </Glass>
  )
}
