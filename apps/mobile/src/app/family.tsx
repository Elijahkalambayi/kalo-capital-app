import type { FamilyDTO, FamilyMemberDTO } from '@kalo/shared'
import { familyShareAmount } from '@kalo/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { Header } from '@/components/Header'
import { LearnSlider } from '@/components/LearnSlider'
import { T } from '@/components/Text'
import { useToast } from '@/components/chrome'
import { Button, Chip, Divider, Empty, ErrorState, Field, Glass, KV, LoadingScreen, Notice, Row, Screen, SectionTitle, Tag } from '@/components/ui'
import { api, errorMessage, newIdempotencyKey } from '@/lib/api'
import { gbp } from '@/lib/format'
import { qk } from '@/lib/queries'
import { useSession } from '@/lib/session'
import { S } from '@/theme/tokens'
import { FAMILY_STRINGS as L } from '@/family/strings'

const FAMILY_KEY = ['family'] as const

function useFamily() {
  const { status } = useSession()
  return useQuery({
    queryKey: FAMILY_KEY,
    queryFn: () => api<FamilyDTO>('GET', '/v1/me/family'),
    enabled: status === 'signedIn',
    refetchInterval: 4000,
  })
}

function useFamilyAction(path: string | ((vars: { id?: string }) => string), money = false) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { body?: unknown; id?: string }) =>
      api<{ result: { code?: string }; message: string }>('POST', typeof path === 'function' ? path(vars) : path, {
        body: vars.body ?? {},
        idempotencyKey: money ? newIdempotencyKey() : undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: FAMILY_KEY })
      void qc.invalidateQueries({ queryKey: qk.state })
    },
  })
}

export default function FamilyScreen() {
  const q = useFamily()
  return (
    <View style={{ flex: 1 }}>
      <Header title={L.title} />
      {q.isPending && !q.data ? (
        <LoadingScreen label="Loading Family Pot…" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data ? (
        <Screen testID="family" padTop={false} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
          <Notices f={q.data} />
          {q.data.status === 'none' ? <StartView f={q.data} /> : q.data.status === 'earner' ? <EarnerView f={q.data} /> : <MemberView f={q.data} />}
        </Screen>
      ) : null}
    </View>
  )
}

function Notices({ f }: { f: FamilyDTO }) {
  const qc = useQueryClient()
  if (f.notices.length === 0) return null
  const n = f.notices[0]!
  return (
    <Notice testID="family-ready-banner" tone="good" title={n.message}>
      {L.testMoney}
      <Button
        small
        variant="ghost"
        testID="family-notice-dismiss"
        label={L.dismiss}
        onPress={() => {
          void api('POST', '/v1/me/family/notices/seen', { body: {} }).then(() => qc.invalidateQueries({ queryKey: FAMILY_KEY }))
        }}
      />
    </Notice>
  )
}

function StartView({ f }: { f: Extract<FamilyDTO, { status: 'none' }> }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [code, setCode] = useState(f.pendingInvites[0]?.code ?? '')
  const create = useFamilyAction('/v1/me/family')
  const accept = useFamilyAction('/v1/me/family/invites/accept')
  return (
    <>
      <View style={{ gap: 4 }}>
        <T v="title">{L.introTitle}</T>
        <T v="muted">{L.introBody}</T>
      </View>
      {f.pendingInvites.map((p) => (
        <Notice key={p.code} testID="family-pending-invite" tone="info" title={L.invitedBy(p.invitedBy, p.potName)}>
          {L.inviteCodeIs}: {p.code}
        </Notice>
      ))}
      <Glass testID="family-create-card">
        <Field testID="family-name" label={L.nameLabel} value={name} onChangeText={setName} placeholder={L.namePlaceholder} maxLength={40} />
        <Button
          testID="family-create"
          label={L.create}
          loading={create.isPending}
          disabled={name.trim().length === 0}
          onPress={() => create.mutate({ body: { name } }, { onSuccess: (r) => toast(r.message), onError: (e) => toast(errorMessage(e), 'bad') })}
        />
      </Glass>
      <Glass testID="family-accept-card">
        <T v="h3">{L.haveCode}</T>
        <Field testID="family-code" label={L.codeLabel} value={code} onChangeText={setCode} placeholder={L.codePlaceholder} autoCapitalize="characters" />
        <Button
          testID="family-accept"
          variant="ghost"
          label={L.accept}
          loading={accept.isPending}
          disabled={code.trim().length < 4}
          onPress={() => accept.mutate({ body: { code } }, { onSuccess: (r) => toast(r.message), onError: (e) => toast(errorMessage(e), 'bad') })}
        />
      </Glass>
      <T v="fine">{L.adultsOnly}</T>
    </>
  )
}

function EarnerView({ f }: { f: Extract<FamilyDTO, { status: 'earner' }> }) {
  const toast = useToast()
  const [share, setShare] = useState(f.you.sharePercent)
  const shareM = useFamilyAction('/v1/me/family/share')
  const sim = useFamilyAction('/v1/me/family/simulate-shift')
  const leave = useFamilyAction('/v1/me/family/leave')
  const ok = (r: { message: string }) => toast(r.message)
  const bad = (e: unknown) => toast(errorMessage(e), 'bad')
  const estimate = f.nextShift ? familyShareAmount(f.nextShift.estimatedPay, share) : 0
  return (
    <>
      <Glass testID="family-pot-card">
        <T v="eyebrow">{f.pot.name}</T>
        <T v="small">{L.balance} · test money</T>
        <T v="display" testID="family-balance" style={{ fontSize: 40, lineHeight: 46 }}>
          {gbp(f.pot.balance, f.currency)}
        </T>
        <KV k={L.contributedByYou} v={gbp(f.pot.contributedByYou, f.currency)} />
      </Glass>

      <Glass testID="family-share-card">
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="h3">{L.yourShare}</T>
          {f.you.sharePaused ? <Tag tone="warn">{L.paused}</Tag> : null}
        </Row>
        <T v="display" testID="family-share-value" style={{ fontSize: 32, lineHeight: 38 }}>
          {share}%
        </T>
        <LearnSlider testID="family-share-slider" label={L.shareHint} value={share} min={1} max={50} onChange={setShare} />
        <Row gap={S.sm} style={{ flexWrap: 'wrap' }}>
          {[1, 2, 5, 10, 25, 50].map((p) => (
            <Chip key={p} testID={'family-share-' + p} label={p + '%'} selected={share === p} onPress={() => setShare(p)} />
          ))}
        </Row>
        {f.nextShift ? (
          <T v="small" testID="family-share-estimate">
            {share}% of {f.nextShift.label} ({gbp(f.nextShift.estimatedPay, f.currency)}) is about {gbp(estimate, f.currency)} for your family.
          </T>
        ) : null}
        <Row gap={S.sm}>
          <Button
            small
            testID="family-share-save"
            label={L.shareSave}
            loading={shareM.isPending}
            onPress={() => shareM.mutate({ body: { sharePercent: share, paused: f.you.sharePaused } }, { onSuccess: ok, onError: bad })}
          />
          <Button
            small
            variant="ghost"
            testID="family-share-pause"
            label={f.you.sharePaused ? L.resume : L.pause}
            onPress={() => shareM.mutate({ body: { sharePercent: share, paused: !f.you.sharePaused } }, { onSuccess: ok, onError: bad })}
          />
        </Row>
      </Glass>

      <Glass testID="family-simulate-card">
        <T v="h3">Try it with a demo shift</T>
        <T v="small">{f.you.workLinked ? L.simulateHint : L.notLinked}</T>
        <Button testID="family-simulate-shift" label={L.simulate} loading={sim.isPending} onPress={() => sim.mutate({}, { onSuccess: ok, onError: bad })} />
      </Glass>

      <InviteCard />

      <Glass testID="family-members">
        <SectionTitle title={L.members} eyebrow="Limits, freeze and remove" />
        {f.members.map((m, i) => (
          <View key={m.id} style={{ gap: S.md }}>
            {i > 0 ? <Divider /> : null}
            <MemberRow m={m} currency={f.currency} />
          </View>
        ))}
      </Glass>

      <Glass testID="family-activity">
        <SectionTitle title={L.activity} eyebrow="Every share and spend" />
        {f.activity.length === 0 ? (
          <Empty icon="clock" title="Nothing yet" body={L.noActivity} />
        ) : (
          f.activity.map((a, i) => (
            <View key={a.id} style={{ gap: S.sm }} testID={'family-event-' + a.kind}>
              {i > 0 ? <Divider /> : null}
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="body" style={{ flex: 1 }}>
                  {a.title}
                </T>
                {a.amount !== null ? <T v="num">{gbp(a.amount, f.currency)}</T> : null}
              </Row>
              {a.detail ? <T v="small">{a.detail}</T> : null}
            </View>
          ))
        )}
      </Glass>
      <Button testID="family-leave" variant="ghost" label={L.leave} onPress={() => leave.mutate({}, { onSuccess: ok, onError: bad })} />
      <T v="fine">{L.adultsOnly}</T>
    </>
  )
}

function MemberRow({ m, currency }: { m: FamilyMemberDTO; currency: 'GBP' | 'USD' }) {
  const toast = useToast()
  const [limit, setLimit] = useState(m.weeklyLimit ? (m.weeklyLimit / 100).toFixed(2).replace('.00', '') : '')
  const limitM = useFamilyAction((v: { id?: string }) => '/v1/me/family/members/' + v.id + '/limit')
  const freezeM = useFamilyAction((v: { id?: string }) => '/v1/me/family/members/' + v.id + '/freeze')
  const removeM = useFamilyAction((v: { id?: string }) => '/v1/me/family/members/' + v.id + '/remove')
  const ok = (r: { message: string }) => toast(r.message)
  const bad = (e: unknown) => toast(errorMessage(e), 'bad')
  const frozen = m.status === 'frozen'
  return (
    <View style={{ gap: S.sm }} testID={'family-member-' + m.id}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">
          {m.name}
          {m.isYou ? ' (' + L.you + ')' : ''}
        </T>
        <Tag tone={frozen ? 'warn' : 'neutral'}>{frozen ? L.frozen : m.role === 'earner' ? L.earner : L.member}</Tag>
      </Row>
      {m.role === 'earner' ? (
        <T v="small">
          Shares {m.sharePercent}% of each shift{m.sharePaused ? ' (paused)' : ''}.
        </T>
      ) : null}
      {!m.isYou ? (
        <>
          <KV k={L.weeklyLimit} v={gbp(m.weeklyLimit, currency)} testID={'family-limit-' + m.id} />
          <KV k={L.spentThisWeek} v={gbp(m.spentThisWeek, currency)} />
          <KV k={L.canUse} v={gbp(m.available, currency)} />
          <AmountInput testID={'family-limit-input-' + m.id} label={L.weeklyLimit} value={limit} onChange={setLimit} quick={[1000, 2000, 5000]} />
          <Row gap={S.sm} style={{ flexWrap: 'wrap' }}>
            <Button
              small
              testID={'family-limit-save-' + m.id}
              label={L.setLimit}
              onPress={() => {
                const parsed =
                  limit.trim() === '' || limit.trim() === '0' ? { ok: true as const, amount: 0 } : checkAmount(limit, 1, 50000, 'Up to £500 a week')
                if (!parsed.ok) return toast(parsed.error, 'bad')
                limitM.mutate({ id: m.id, body: { weeklyLimit: parsed.amount } }, { onSuccess: ok, onError: bad })
              }}
            />
            <Button
              small
              variant="ghost"
              testID={'family-freeze-' + m.id}
              label={frozen ? L.unfreeze : L.freeze}
              onPress={() => freezeM.mutate({ id: m.id, body: { frozen: !frozen } }, { onSuccess: ok, onError: bad })}
            />
            <Button
              small
              variant="ghost"
              testID={'family-remove-' + m.id}
              label={L.remove}
              onPress={() => removeM.mutate({ id: m.id }, { onSuccess: ok, onError: bad })}
            />
          </Row>
        </>
      ) : null}
    </View>
  )
}

function InviteCard() {
  const toast = useToast()
  const q = useFamily()
  const [contact, setContact] = useState('')
  const [role, setRole] = useState<'member' | 'earner'>('member')
  const [lastCode, setLastCode] = useState<string | null>(null)
  const invite = useFamilyAction('/v1/me/family/invites')
  const cancel = useFamilyAction((v: { id?: string }) => '/v1/me/family/invites/' + v.id + '/cancel')
  const f = q.data
  const invites = f && f.status === 'earner' ? f.invites : []
  return (
    <Glass testID="family-invite-card">
      <SectionTitle title={L.invite} eyebrow="By email or phone" />
      <Field
        testID="family-invite-contact"
        label={L.inviteLabel}
        value={contact}
        onChangeText={setContact}
        placeholder={L.invitePlaceholder}
        autoCapitalize="none"
      />
      <Row gap={S.sm}>
        <Chip testID="family-invite-role-member" label="Family member" selected={role === 'member'} onPress={() => setRole('member')} />
        <Chip testID="family-invite-role-earner" label="Earner (e.g. partner)" selected={role === 'earner'} onPress={() => setRole('earner')} />
      </Row>
      <Button
        testID="family-invite-send"
        label={L.inviteSend}
        disabled={contact.trim().length < 3}
        loading={invite.isPending}
        onPress={() =>
          invite.mutate(
            { body: { contact, role } },
            {
              onSuccess: (r) => {
                setLastCode(r.result.code ?? null)
                setContact('')
                toast(r.message)
              },
              onError: (e) => toast(errorMessage(e), 'bad'),
            },
          )
        }
      />
      {lastCode ? (
        <Notice testID="family-invite-code" tone="good" title={L.inviteCodeIs + ': ' + lastCode}>
          {L.inviteShare}
        </Notice>
      ) : null}
      {invites.length > 0 ? <T v="eyebrow">{L.pendingInvites}</T> : null}
      {invites.map((i) => (
        <Row key={i.id} style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T v="body">{i.contact}</T>
            <T v="small">
              {L.inviteCodeIs}: {i.code} · {i.role === 'earner' ? L.earner : L.member}
            </T>
          </View>
          <Button small variant="ghost" label={L.cancelInvite} onPress={() => cancel.mutate({ id: i.id }, { onError: (e) => toast(errorMessage(e), 'bad') })} />
        </Row>
      ))}
    </Glass>
  )
}

function MemberView({ f }: { f: Extract<FamilyDTO, { status: 'member' }> }) {
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [merchant, setMerchant] = useState('')
  const [error, setError] = useState<string | undefined>()
  const spend = useFamilyAction('/v1/me/family/spend', true)
  const leave = useFamilyAction('/v1/me/family/leave')
  return (
    <>
      <View style={{ gap: 4 }}>
        <T v="eyebrow">{f.potName}</T>
        <T v="title">Hi {f.memberName}</T>
      </View>
      <Glass testID="family-card" style={{ backgroundColor: '#111111' }}>
        <T v="eyebrow" style={{ color: '#FFFFFF' }}>
          {L.cardTitle}
        </T>
        <T v="small" style={{ color: '#DDDDDD' }}>
          {L.availableToYou}
        </T>
        <T v="display" testID="family-card-available" style={{ fontSize: 42, lineHeight: 48, color: '#FFFFFF' }}>
          {gbp(f.availableToYou, f.currency)}
        </T>
        <T v="small" style={{ color: '#DDDDDD' }}>
          {L.yourWeeklyLimit}: {gbp(f.yourWeeklyLimit, f.currency)} · {L.spentThisWeek}: {gbp(f.spentThisWeek, f.currency)}
        </T>
        <T v="fine" style={{ color: '#BBBBBB' }}>
          {L.testMoney}
        </T>
      </Glass>
      {f.frozen ? (
        <Notice testID="family-frozen-note" tone="warn" title={L.frozen}>
          {L.frozenNote}
        </Notice>
      ) : null}
      <Glass testID="family-spend-card">
        <T v="h3">{L.spend}</T>
        <AmountInput testID="family-spend-amount" label={L.spendAmount} value={amount} onChange={setAmount} quick={[100, 200, 500]} error={error} />
        <Field
          testID="family-spend-merchant"
          label={L.spendMerchant}
          value={merchant}
          onChangeText={setMerchant}
          placeholder="e.g. Corner shop"
          maxLength={40}
        />
        <Button
          testID="family-spend"
          label={L.spendButton}
          disabled={f.frozen}
          loading={spend.isPending}
          onPress={() => {
            const parsed = checkAmount(amount, 1, 50000, 'Amount is too large')
            if (!parsed.ok) return setError(parsed.error)
            setError(undefined)
            spend.mutate(
              { body: { amount: parsed.amount, merchant: merchant.trim() || 'Card payment' } },
              {
                onSuccess: (r) => {
                  toast(r.message)
                  setAmount('')
                },
                onError: (e) => toast(errorMessage(e), 'bad'),
              },
            )
          }}
        />
      </Glass>
      <Glass testID="family-spends">
        <SectionTitle title={L.spends} />
        {f.cardSpends.length === 0 ? (
          <T v="small">{L.noSpends}</T>
        ) : (
          f.cardSpends.map((s) => (
            <Row key={s.id} style={{ justifyContent: 'space-between' }}>
              <T v="body">{s.merchant}</T>
              <T v="num">{gbp(s.amount, f.currency)}</T>
            </Row>
          ))
        )}
      </Glass>
      <Button
        testID="family-leave"
        variant="ghost"
        label={L.leave}
        onPress={() => leave.mutate({}, { onSuccess: (r) => toast(r.message), onError: (e) => toast(errorMessage(e), 'bad') })}
      />
    </>
  )
}
