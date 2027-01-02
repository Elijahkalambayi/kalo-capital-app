import { deleteAccountBody, profilePatchBody, resetBody, ROLE_LABEL, USER_ROLES, type StateDTO, type UserRole } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { Platform, Share, View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { TermsRow } from '@/components/TermsBits'
import { Button, Chip, Divider, Field, Glass, KV, Notice, Row, Screen, SectionTitle, Tag, Toggle } from '@/components/ui'
import { api, errorMessage, session } from '@/lib/api'
import { API_URL, APP_VERSION } from '@/lib/config'
import { serverErrors, validate } from '@/lib/forms'
import { useHealth, useKaloMutation } from '@/lib/queries'
import { useSession } from '@/lib/session'
import { useColors, useTheme } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

const RISKS = [
  ['cautious', 'Shifts first'],
  ['balanced', 'Balanced mix'],
  ['adventurous', 'Wider mix'],
] as const

export default function Account() {
  return (
    <WithState>
      {(s, refetch, refreshing) => (
        <Screen testID="account" onRefresh={refetch} refreshing={refreshing}>
          <View style={{ gap: 4 }}>
            <T v="eyebrow">Profile</T>
            <T v="title">{s.user.name}</T>
            <T v="small">{s.user.email}</T>
            <T v="muted">Your demo account, settings and data. Test money only.</T>
          </View>
          <Profile s={s} />
          <JobAndEmployers s={s} />
          <Glass testID="account-marketplace">
            <SectionTitle title="Grow & Protect" />
            <T v="small">Browse demo investment and insurance listings, or open a partner desk to edit a listing.</T>
            <Button testID="account-marketplace-open" variant="ghost" label="Open marketplace" onPress={() => router.push('/marketplace')} />
            <Button testID="account-mine" variant="ghost" label="My investments and cover" onPress={() => router.push('/marketplace/mine')} />
            <Button testID="account-partner" variant="ghost" label="Partner listings" onPress={() => router.push('/partner-listings')} />
          </Glass>
          <Settings s={s} />
          <Legal s={s} />
          <Data />
          <Status s={s} />
          <Danger />
        </Screen>
      )}
    </WithState>
  )
}

function Profile({ s }: { s: StateDTO }) {
  const toast = useToast()
  const [name, setName] = useState(s.user.name)
  const [roles, setRoles] = useState<UserRole[]>(s.user.roles?.length ? s.user.roles : ['borrower'])
  const [risk, setRisk] = useState(s.user.risk ?? 'balanced')
  const [err, setErr] = useState<Record<string, string>>({})
  const m = useKaloMutation<{ name?: string; roles?: UserRole[]; risk?: string }>('PATCH', '/v1/me/profile')
  const dirty = name.trim() !== s.user.name || roles.join() !== (s.user.roles ?? []).join() || risk !== s.user.risk
  const toggleRole = (role: UserRole) => setRoles((current) => (current.includes(role) ? current.filter((r) => r !== role) : [...current, role]))
  const save = () => {
    const v = validate(profilePatchBody, { name, roles, risk })
    if (!v.ok) return setErr(v.fields)
    setErr({})
    m.run(v.data, { onSuccess: () => toast('Profile saved.'), onError: (e) => setErr(serverErrors(e).fields) })
  }
  return (
    <Glass testID="profile">
      <SectionTitle title="Profile" />
      <Field testID="profile-name" label="First name" value={name} onChangeText={setName} error={err.name} />
      <T v="label">How you use Kalo</T>
      <Row gap={S.sm} style={{ flexWrap: 'wrap' }}>
        {USER_ROLES.map((role) => (
          <Chip key={role} testID={`profile-role-${role}`} label={ROLE_LABEL[role]} selected={roles.includes(role)} multi onPress={() => toggleRole(role)} />
        ))}
      </Row>
      <T v="label">How to spread money</T>
      <Row gap={S.sm} style={{ flexWrap: 'wrap' }}>
        {RISKS.map(([k, l]) => (
          <Chip key={k} testID={`profile-risk-${k}`} label={l} selected={risk === k} onPress={() => setRisk(k)} />
        ))}
      </Row>
      <Button testID="profile-save" label="Save profile" small disabled={!dirty} loading={m.isPending} onPress={save} />
    </Glass>
  )
}

function JobAndEmployers({ s }: { s: StateDTO }) {
  return (
    <Glass testID="account-job">
      <SectionTitle title="Work" />
      <T v="small">
        {s.earnedPay.connectedJob
          ? `Connected to ${s.earnedPay.connectedJob.employerName}. Payday is settled through payroll.`
          : 'Connect your job with an employer invite code, or open the pilot portal to demo it for a workplace.'}
      </T>
      <Button
        testID="account-connect-job"
        variant="ghost"
        label={s.earnedPay.connectedJob ? 'Connected Job' : 'Connect Your Job'}
        onPress={() => router.push('/connect-job')}
      />
      <Button testID="account-employer-portal" variant="ghost" label="Employer Pilot Portal" onPress={() => router.push('/employer-portal')} />
      <Button testID="account-family" variant="ghost" label="Family Pot" onPress={() => router.push('/family')} />
    </Glass>
  )
}

function Settings({ s }: { s: StateDTO }) {
  const toast = useToast()
  const { mode, setMode } = useTheme()
  const m = useKaloMutation<{ autopay?: boolean; hideBalances?: boolean }>('PATCH', '/v1/me/settings')
  const set = (body: { autopay?: boolean; hideBalances?: boolean }) => m.run(body, { onError: (e) => toast(errorMessage(e), 'bad') })
  const pending = m.isPending ? m.variables?.body : undefined
  return (
    <Glass testID="settings">
      <SectionTitle title="Settings" />
      <Toggle
        testID="toggle-dark"
        label="Dark mode"
        detail="Turn this on for the darker look. Your choice is saved on this device."
        value={mode === 'dark'}
        onChange={(v) => setMode(v ? 'dark' : 'light')}
      />
      <Divider />
      <Toggle
        testID="toggle-autopay"
        label="Pay instalments automatically"
        detail="Pay credit instalments from your wallet at month end, without tapping."
        value={pending?.autopay ?? s.settings.autopay}
        onChange={(v) => set({ autopay: v })}
      />
      <Divider />
      <Toggle
        testID="toggle-hide"
        label="Hide balances"
        detail="Hide amounts on the home screen — handy in public."
        value={pending?.hideBalances ?? s.settings.hideBalances}
        onChange={(v) => set({ hideBalances: v })}
      />
    </Glass>
  )
}

function Legal({ s }: { s: StateDTO }) {
  return (
    <Glass testID="legal">
      <SectionTitle title="Legal" />
      <T v="small">Read how the prototype works, including Anytime Pay, the Kalo Pot, and Capital at risk.</T>
      <TermsRow acceptedAt={s.user.termsAcceptedAt} version={s.user.termsVersion} />
    </Glass>
  )
}

function Data() {
  const toast = useToast()
  const [busy, setBusy] = useState<'export' | 'ledger' | null>(null)
  const [ledger, setLedger] = useState<{ ok: boolean; accounts?: number } | null>(null)
  const doExport = async () => {
    setBusy('export')
    try {
      const data = await api<unknown>('GET', '/v1/me/account/export')
      const json = JSON.stringify(data, null, 2)
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
        const a = document.createElement('a')
        a.href = url
        a.download = 'kalo-demo-export.json'
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } else await Share.share({ title: 'Kalo demo export', message: json })
      toast('Export ready.')
    } catch (e) {
      toast(errorMessage(e), 'bad')
    } finally {
      setBusy(null)
    }
  }
  const check = async () => {
    setBusy('ledger')
    try {
      setLedger(await api<{ ok: boolean; accounts?: number }>('GET', '/v1/me/ledger/check'))
    } catch (e) {
      toast(errorMessage(e), 'bad')
    } finally {
      setBusy(null)
    }
  }
  return (
    <Glass>
      <SectionTitle title="Your data" />
      <T v="small">Download everything Kalo holds about this demo account, or check that your balances add up.</T>
      <Button testID="export" small variant="ghost" icon="download" label="Export my data (JSON)" loading={busy === 'export'} onPress={() => void doExport()} />
      <Button testID="ledger-check" small variant="ghost" icon="shield" label="Check my balances" loading={busy === 'ledger'} onPress={() => void check()} />
      {ledger ? (
        <Notice testID="ledger-result" tone={ledger.ok ? 'good' : 'bad'} title={ledger.ok ? 'Balances add up' : 'Balances don’t match'}>
          {ledger.ok ? 'Every entry balances, and your shown balances match the records.' : 'Something doesn’t add up. This has been logged.'}
        </Notice>
      ) : null}
    </Glass>
  )
}

function Status({ s }: { s: StateDTO }) {
  const h = useHealth()
  const C = useColors()
  return (
    <Glass testID="status">
      <SectionTitle title="Demo status" />
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="muted">Money provider</T>
        <Tag tone="neutral">{s.provider.label}</Tag>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="muted">API</T>
        <Tag tone={h.isSuccess ? 'good' : h.isError ? 'bad' : 'neutral'}>{h.isSuccess ? 'Online' : h.isError ? 'Unreachable' : 'Checking…'}</Tag>
      </Row>
      <KV k="Endpoint" v={API_URL.replace(/^https?:\/\//, '')} />
      <KV k="App version" v={APP_VERSION} />
      <Divider />
      <Row style={{ alignItems: 'flex-start' }}>
        <Icon name="info" size={16} color={C.onDark2} />
        <T v="small" style={{ flex: 1 }}>
          Demo tips: £13.13 deposits are declined. £66.66 hits a one-off outage: the payment shows as processing and retries automatically within about a
          minute. A legal name containing “reject” fails the ID check, and “sanction test” sends it to review.
        </T>
      </Row>
    </Glass>
  )
}

function Danger() {
  const toast = useToast()
  const { logout } = useSession()
  const [mode, setMode] = useState<'reset' | 'delete' | null>(null)
  const [confirm, setConfirm] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const reset = useKaloMutation<{ confirm: 'RESET' }>('POST', '/v1/me/account/reset')
  const close = () => (setMode(null), setConfirm(''), setPassword(''), setErr({}))

  const doReset = () => {
    const v = validate(resetBody, { confirm })
    if (!v.ok) return setErr(v.fields)
    reset.run(v.data, {
      onSuccess: () => (toast('Demo reset. You have a fresh £100.'), close()),
      onError: (e) => setErr({ confirm: errorMessage(e) }),
    })
  }
  const doDelete = async () => {
    const v = validate(deleteAccountBody, { password, confirm })
    if (!v.ok) return setErr(v.fields)
    setBusy(true)
    try {
      await api('POST', '/v1/me/account/delete', { body: v.data })
      await session.clear()
    } catch (e) {
      const s = serverErrors(e)
      setErr(Object.keys(s.fields).length ? s.fields : { password: s.form ?? 'Couldn’t delete the account.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Glass testID="danger">
      <SectionTitle title="Account actions" />
      <Button testID="logout" variant="ghost" icon="logout" label="Log out" onPress={() => void logout()} />
      {mode === null ? (
        <>
          <Button testID="reset-open" variant="ghost" icon="repeat" label="Reset demo" onPress={() => setMode('reset')} />
          <Button testID="delete-open" variant="danger" icon="trash" label="Delete account" onPress={() => setMode('delete')} />
        </>
      ) : (
        <View style={{ gap: S.md }}>
          <Notice tone={mode === 'reset' ? 'warn' : 'bad'} title={mode === 'reset' ? 'Reset your demo?' : 'Delete your account?'}>
            {mode === 'reset'
              ? 'Your wallet goes back to £100 and all pot money, credit and history are cleared. Your login stays the same.'
              : 'This permanently removes your demo account and signs you out on every device. It can’t be undone.'}
          </Notice>
          {mode === 'delete' ? (
            <Field
              testID="delete-password"
              label="Password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              error={err.password}
              autoComplete="current-password"
            />
          ) : null}
          <Field
            testID="confirm-word"
            label={`Type ${mode === 'reset' ? 'RESET' : 'DELETE'} to confirm`}
            value={confirm}
            onChangeText={setConfirm}
            autoCapitalize="characters"
            autoCorrect={false}
            error={err.confirm}
          />
          <Button
            testID={mode === 'reset' ? 'reset-confirm' : 'delete-confirm'}
            variant="danger"
            label={mode === 'reset' ? 'Reset demo' : 'Delete permanently'}
            loading={reset.isPending || busy}
            onPress={() => (mode === 'reset' ? doReset() : void doDelete())}
          />
          <Button variant="ghost" label="Cancel" onPress={close} />
        </View>
      )}
    </Glass>
  )
}
