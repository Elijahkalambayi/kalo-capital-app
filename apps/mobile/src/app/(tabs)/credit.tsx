import type { StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { AdvanceMonth, WithState } from '@/components/AppBits'
import { MiniRing } from '@/components/Brand'
import { useToast } from '@/components/chrome'
import { Icon } from '@/components/Icon'
import { Schedule } from '@/components/Schedule'
import { T } from '@/components/Text'
import { Button, Glass, KV, Notice, Progress, Row, Screen, SectionTitle, Tag } from '@/components/ui'
import { errorMessage } from '@/lib/api'
import { gbp, pct } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { C, S } from '@/theme/tokens'

export default function Credit() {
  return (
    <WithState>
      {(s, refetch, refreshing) => (
        <Screen testID="credit" onRefresh={refetch} refreshing={refreshing}>
          <View style={{ gap: 4 }}>
            <T v="eyebrow">Inclusive credit</T>
            <T v="title">Fair credit, built on trust</T>
            <T v="muted">Limits are based on your Trust Score — how you save and repay — not just a credit file.</T>
          </View>
          {s.credit.activeDrawdown ? <Active s={s} /> : <Eligibility s={s} />}
          <Tiers s={s} />
          {s.credit.pastDrawdowns.length > 0 ? (
            <Glass>
              <SectionTitle title="Repaid" />
              {s.credit.pastDrawdowns.map((d) => (
                <KV key={d.id} k={`${gbp(d.principal)} over ${d.term} months`} v={`${gbp(d.totalRepayable)} repaid`} />
              ))}
            </Glass>
          ) : null}
          <T v="fine" style={{ textAlign: 'center' }}>
            Simulated credit only. No real lending decision, credit search or agreement takes place.
          </T>
        </Screen>
      )}
    </WithState>
  )
}

function Eligibility({ s }: { s: StateDTO }) {
  const toast = useToast()
  const apply = useKaloMutation<Record<string, never>, { approved: boolean; limit: number; aprBps: number }>('POST', '/v1/me/credit/apply')
  const c = s.credit
  const check = () =>
    apply.run(
      {},
      {
        onSuccess: (r) =>
          toast(
            r.result.approved ? `Approved for up to ${gbp(r.result.limit)} at ${pct(r.result.aprBps)} APR.` : 'Not approved this time — see what would help.',
            r.result.approved ? 'good' : 'info',
          ),
        onError: (e) => toast(errorMessage(e), 'bad'),
      },
    )
  return (
    <Glass testID="credit-eligibility">
      <Row>
        <MiniRing value={s.trust.score} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="eyebrow">Your Trust Score</T>
          <T v="h3">
            {s.trust.score} · {s.trust.band.label}
          </T>
        </View>
        {c.status === 'approved' ? <Tag tone="good">Approved</Tag> : c.status === 'declined' ? <Tag tone="warn">Not yet</Tag> : null}
      </Row>
      {c.status === 'approved' ? (
        <>
          <KV k="Credit limit" v={gbp(c.limit)} strong testID="credit-limit" />
          <KV k="Representative APR" v={pct(c.aprBps)} testID="credit-apr" />
          {c.reasons.length ? <Reasons reasons={c.reasons} /> : null}
          <Button testID="credit-borrow" label="Borrow" icon="arrowRight" onPress={() => router.push('/credit-draw')} />
          <Button variant="ghost" label="Recheck my limit" loading={apply.isPending} onPress={check} />
        </>
      ) : (
        <>
          {c.status === 'declined' ? (
            <Notice testID="credit-declined" tone="warn" title="Not approved yet">
              <Reasons reasons={c.reasons} />
            </Notice>
          ) : (
            <T v="muted" style={{ fontSize: 14 }}>
              Checking is instant and doesn’t affect your score. You need a score of {c.minScore} or more.
            </T>
          )}
          {s.trust.score < c.minScore ? <Progress value={s.trust.score / c.minScore} /> : null}
          <Button
            testID="credit-apply"
            label={c.status === 'declined' ? 'Check again' : 'Check my eligibility'}
            icon="gauge"
            loading={apply.isPending}
            onPress={check}
          />
        </>
      )}
    </Glass>
  )
}

function Reasons({ reasons }: { reasons: string[] }) {
  return (
    <View style={{ gap: 6 }} testID="credit-reasons">
      {reasons.map((r) => (
        <Row key={r} gap={8} style={{ alignItems: 'flex-start' }}>
          <Icon name="info" size={15} color={C.onDark3} />
          <T v="small" style={{ flex: 1, color: C.onDark2 }}>
            {r}
          </T>
        </Row>
      ))}
    </View>
  )
}

function Active({ s }: { s: StateDTO }) {
  const toast = useToast()
  const d = s.credit.activeDrawdown!
  const repay = useKaloMutation<Record<string, never>, { amount: number; drawdownRepaid: boolean }>('POST', '/v1/me/credit/repay')
  const settle = useKaloMutation<Record<string, never>, { paid: number; rebate: number }>('POST', '/v1/me/credit/settle')
  const nextDue = d.next ? d.next.amount - d.next.paid : 0
  const short = s.balances.wallet < nextDue
  const paidCount = d.instalments.filter((i) => i.status === 'paid' || i.status === 'paid_late').length
  return (
    <>
      <Glass testID="credit-active">
        <T v="eyebrow">Active credit</T>
        <T v="display" style={{ fontSize: 34, lineHeight: 40 }} testID="credit-outstanding">
          {gbp(d.outstanding)}
        </T>
        <T v="small">
          Borrowed {gbp(d.principal)} at {pct(d.aprBps)} APR · {paidCount}/{d.term} paid
        </T>
        <Progress value={paidCount / d.term} />
        {d.next ? (
          <>
            <KV k={`Next instalment · ${d.next.dueLabel}`} v={gbp(nextDue)} strong testID="credit-next" />
            {short ? (
              <Notice tone="warn">{`Your wallet has ${gbp(s.balances.wallet)}. Add money before the month ends to avoid a missed payment.`}</Notice>
            ) : null}
            <Button
              testID="credit-repay"
              label={`Pay ${gbp(nextDue)} now`}
              loading={repay.isPending}
              disabled={short}
              onPress={() =>
                repay.run(
                  {},
                  {
                    onSuccess: (r) => toast(r.result.drawdownRepaid ? 'Credit fully repaid. Nice work.' : `Paid ${gbp(r.result.amount)}.`),
                    onError: (e) => toast(errorMessage(e), 'bad'),
                  },
                )
              }
            />
          </>
        ) : null}
        <Button
          testID="credit-settle"
          variant="ghost"
          label={`Settle early · ${gbp(d.settlement.payNow)}`}
          loading={settle.isPending}
          disabled={s.balances.wallet < d.settlement.payNow}
          onPress={() =>
            settle.run(
              {},
              { onSuccess: (r) => toast(`Settled. You saved ${gbp(r.result.rebate)} in interest.`), onError: (e) => toast(errorMessage(e), 'bad') },
            )
          }
        />
        {d.settlement.rebate > 0 ? <T v="fine">Settling now saves {gbp(d.settlement.rebate)} of future interest.</T> : null}
        <Row gap={S.sm}>
          <Icon name="repeat" size={15} color={s.settings.autopay ? C.accentHi : C.onDark3} />
          <T v="small">
            {s.settings.autopay
              ? 'Autopay is on: instalments are paid from your wallet at month end.'
              : 'Autopay is off. Turn it on in Account to never miss a payment.'}
          </T>
        </Row>
      </Glass>
      <Glass>
        <SectionTitle title="Repayment schedule" />
        <Schedule testID="credit-schedule" rows={d.instalments} />
      </Glass>
      <AdvanceMonth s={s} />
    </>
  )
}

function Tiers({ s }: { s: StateDTO }) {
  return (
    <Glass testID="credit-tiers">
      <SectionTitle eyebrow="How limits work" title="Score → limit" />
      {[...s.credit.tiers].map((t) => {
        const on = s.trust.score >= t.minScore
        return (
          <Row key={t.minScore} style={{ minHeight: 36 }}>
            <Icon name={on ? 'check' : 'clock'} size={16} color={on ? C.accentHi : C.onDark3} />
            <T v="body" style={{ flex: 1, fontSize: 15, color: on ? C.onDark : C.onDark2 }}>
              Score {t.minScore}+
            </T>
            <T v="num" style={{ fontSize: 15 }}>
              {gbp(t.limit)}
            </T>
            <T v="small" style={{ minWidth: 70, textAlign: 'right' }}>
              {pct(t.aprBps)} APR
            </T>
          </Row>
        )
      })}
    </Glass>
  )
}
