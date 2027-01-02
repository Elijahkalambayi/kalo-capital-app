import type { EmployerPilotOverviewDTO, EmployerSummaryDTO, PayCycle, StateDTO } from '@kalo/shared'
import { PAY_CYCLES, PAY_CYCLE_LABEL, sampleShiftCsv } from '@kalo/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Platform, Share, View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Chip, Field, Glass, KV, Notice, Screen, Tag } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { earnedPayHours, gbp } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { S } from '@/theme/tokens'
import { tr, tx, useLanguage } from '@/i18n'

export default function EmployerPortal() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Employer Pilot Portal')} close />
      <WithState>{(s) => <Portal s={s} />}</WithState>
    </View>
  )
}

function Portal({ s }: { s: StateDTO }) {
  const [employerId, setEmployerId] = useState(s.earnedPay.connectedJob?.employerId ?? 'emp_northgate')
  const employers = useQuery({
    queryKey: ['pilot-employers'],
    queryFn: () => api<{ employers: EmployerSummaryDTO[] }>('GET', '/v1/pilot/employers'),
  })
  const overview = useQuery({
    queryKey: ['pilot-overview', employerId],
    queryFn: () => api<EmployerPilotOverviewDTO>('GET', `/v1/pilot/overview?employerId=${encodeURIComponent(employerId)}`),
  })

  if (overview.isError) {
    return (
      <Screen testID="employer-portal" padTop={false}>
        <Notice tone="bad">{errorMessage(overview.error)}</Notice>
      </Screen>
    )
  }
  if (!overview.data) {
    return (
      <Screen testID="employer-portal" padTop={false}>
        <T v="muted">{tr('Loading the pilot portal…')}</T>
      </Screen>
    )
  }
  return (
    <Body
      key={overview.data.employer.id + overview.data.employer.inviteCode}
      s={s}
      overview={overview.data}
      employers={employers.data?.employers ?? [overview.data.employer]}
      employerId={employerId}
      onEmployer={setEmployerId}
    />
  )
}

function Body({
  s,
  overview,
  employers,
  employerId,
  onEmployer,
}: {
  s: StateDTO
  overview: EmployerPilotOverviewDTO
  employers: EmployerSummaryDTO[]
  employerId: string
  onEmployer: (id: string) => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['pilot-overview'] })
    void qc.invalidateQueries({ queryKey: ['pilot-employers'] })
  }
  const sync = useKaloMutation<{ employerId: string }>('POST', '/v1/pilot/shifts/sync')
  const csv = useKaloMutation<{ employerId: string; csv: string }>('POST', '/v1/pilot/shifts/csv')
  const save = useKaloMutation<{ id?: string; name: string; inviteCode: string; workEmailDomain: string; payCycle: PayCycle; hourlyRate: number }>(
    'POST',
    '/v1/pilot/employers',
  )
  const sample = useMemo(
    () => sampleShiftCsv(s.user.email, overview.sampleCsvDate, '8', (overview.employer.hourlyRate / 100).toFixed(2)),
    [s.user.email, overview.sampleCsvDate, overview.employer.hourlyRate],
  )
  const [csvText, setCsvText] = useState(sample)
  const [name, setName] = useState(overview.employer.name)
  const [inviteCode, setInviteCode] = useState(overview.employer.inviteCode)
  const [domain, setDomain] = useState(overview.employer.workEmailDomain)
  const [payCycle, setPayCycle] = useState<PayCycle>(overview.employer.payCycle)
  const [rate, setRate] = useState((overview.employer.hourlyRate / 100).toFixed(2))
  const [formError, setFormError] = useState<string | null>(null)

  const copyCode = async () => {
    try {
      if (Platform.OS === 'web' && navigator.clipboard) await navigator.clipboard.writeText(overview.employer.inviteCode)
      else await Share.share({ message: overview.employer.inviteCode })
      toast(tr('Invite code copied.'))
    } catch {
      toast(overview.employer.inviteCode, 'info')
    }
  }

  const downloadCsv = async () => {
    const filename = overview.payday.filename
    const text = overview.payday.csv
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } else await Share.share({ title: filename, message: text })
    toast(tr('Payday deduction sheet ready.'))
  }

  return (
    <Screen testID="employer-portal" padTop={false}>
      <Glass testID="employer-overview">
        <T v="eyebrow">{tr('For employers')}</T>
        <T v="h3">{overview.employer.name}</T>
        <Tag tone="warn">{tx(overview.employer.statusBadge)}</Tag>
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {employers.map((e) => (
            <Chip key={e.id} testID={`portal-employer-${e.inviteCode}`} label={e.name} selected={e.id === employerId} onPress={() => onEmployer(e.id)} />
          ))}
        </View>
        <KV k={tr('Pay cycle')} v={tx(overview.employer.payCycleLabel)} />
        <KV k={tr('Invite code')} v={overview.employer.inviteCode} testID="portal-invite-code" />
        <Button testID="copy-invite-code" small variant="ghost" label={tr('Copy invite code')} onPress={() => void copyCode()} />
        <T v="small">{overview.notice}</T>
      </Glass>

      <Glass testID="staff-roster">
        <T v="eyebrow">{tr('Staff roster')}</T>
        <T v="h3">{tr('Linked staff')}</T>
        {overview.staff.length === 0 ? <T v="small">{tr('No staff yet. Share the invite code so people can Connect Your Job.')}</T> : null}
        {overview.staff.map((person) => (
          <View key={person.userId} style={{ gap: 4 }} testID={`staff-${person.email}`}>
            <T v="body">{person.name}</T>
            <T v="small">
              {person.email} · {person.verified ? tr('Verified') : tr('Pending')} · {gbp(person.hourlyRate)}/h
            </T>
            <KV k={tr('Synced hours this period')} v={earnedPayHours(person.hoursHundredths)} />
            <KV k={tr('Anytime Pay draws')} v={gbp(person.drawn)} />
          </View>
        ))}
      </Glass>

      <Glass testID="shift-sync">
        <T v="eyebrow">{tr('Shift hours')}</T>
        <T v="h3">{tr('Sync or upload')}</T>
        <T v="small">{tr('Tap sync to pretend Deputy or Xero just sent today’s hours, or paste a simple CSV.')}</T>
        <Button
          testID="sync-sample-shifts"
          label={tr('Sync sample shifts')}
          loading={sync.isPending}
          onPress={() =>
            sync.run(
              { employerId },
              {
                onSuccess: (r) => {
                  toast(r.message)
                  refresh()
                },
                onError: (e) => toast(errorMessage(e), 'bad'),
              },
            )
          }
        />
        <Field
          testID="shift-csv"
          label={tr('Shift CSV')}
          value={csvText}
          onChangeText={setCsvText}
          multiline
          hint="email,date,hours,hourly_rate"
          style={{ minHeight: 96, textAlignVertical: 'top' }}
        />
        <Button
          testID="upload-shift-csv"
          variant="ghost"
          label={tr('Upload shift CSV')}
          loading={csv.isPending}
          onPress={() =>
            csv.run(
              { employerId, csv: csvText },
              {
                onSuccess: (r) => {
                  toast(r.message)
                  refresh()
                },
                onError: (e) => toast(errorMessage(e), 'bad'),
              },
            )
          }
        />
      </Glass>

      <Glass testID="payday-sheet">
        <T v="eyebrow">{tr('Payday')}</T>
        <T v="h3">{tr('Deduction sheet')}</T>
        <T v="small">
          {tr('One-click CSV for payroll. Draws plus the capped fee come off on')} {overview.payday.payDate}.
        </T>
        {overview.payday.rows.length === 0 ? <T v="small">{tr('No linked staff yet.')}</T> : null}
        {overview.payday.rows.map((row) => (
          <View key={row.email} style={{ gap: 2 }} testID={`payday-row-${row.email}`}>
            <T v="body">{row.employeeName}</T>
            <KV k={tr('Draws')} v={String(row.drawsCount)} />
            <KV k={tr('Gross drawn')} v={gbp(row.grossDrawn)} />
            <KV k={tr('Fee total')} v={gbp(row.feeTotal)} />
            <KV k={tr('Payroll deduction')} v={gbp(row.totalPayrollDeduction)} />
          </View>
        ))}
        <Button testID="download-payday-csv" label={tr('Download payday CSV')} icon="download" onPress={() => void downloadCsv()} />
      </Glass>

      <Glass testID="employer-edit">
        <T v="eyebrow">{tr('Pilot setup')}</T>
        <T v="h3">{tr('Add or update an employer')}</T>
        <Field testID="employer-name" label={tr('Company name')} value={name} onChangeText={setName} />
        <Field testID="employer-invite" label={tr('Invite code')} value={inviteCode} onChangeText={setInviteCode} autoCapitalize="characters" />
        <Field testID="employer-domain" label={tr('Work email domain')} value={domain} onChangeText={setDomain} autoCapitalize="none" />
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {PAY_CYCLES.map((cycle) => (
            <Chip
              key={cycle}
              testID={`pay-cycle-${cycle}`}
              label={tx(PAY_CYCLE_LABEL[cycle])}
              selected={payCycle === cycle}
              onPress={() => setPayCycle(cycle)}
            />
          ))}
        </View>
        <Field testID="employer-rate" label={tr('Hourly rate (£)')} value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
        {formError ? <Notice tone="bad">{formError}</Notice> : null}
        <Button
          testID="save-employer"
          label={tr('Save employer')}
          loading={save.isPending}
          onPress={() => {
            const hourlyRate = Math.round(Number(rate) * 100)
            if (!Number.isSafeInteger(hourlyRate) || hourlyRate <= 0) return setFormError(tr('Enter an hourly rate like 13.50.'))
            setFormError(null)
            save.run(
              { id: overview.employer.id, name, inviteCode, workEmailDomain: domain, payCycle, hourlyRate },
              {
                onSuccess: (r) => {
                  toast(r.message)
                  refresh()
                },
                onError: (e) => setFormError(errorMessage(e)),
              },
            )
          }}
        />
        <Button
          testID="create-employer"
          variant="ghost"
          label={tr('Create as new employer')}
          loading={save.isPending}
          onPress={() => {
            const hourlyRate = Math.round(Number(rate) * 100)
            if (!Number.isSafeInteger(hourlyRate) || hourlyRate <= 0) return setFormError(tr('Enter an hourly rate like 13.50.'))
            setFormError(null)
            save.run(
              { name, inviteCode, workEmailDomain: domain, payCycle, hourlyRate },
              {
                onSuccess: (r) => {
                  toast(r.message)
                  refresh()
                  if (r.result && typeof r.result === 'object' && 'employerId' in r.result) onEmployer(String((r.result as { employerId: string }).employerId))
                },
                onError: (e) => setFormError(errorMessage(e)),
              },
            )
          }}
        />
      </Glass>
    </Screen>
  )
}
