import { projectedInterest } from '@kalo/shared'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Empty, ErrorState, Glass, KV, LoadingScreen, Notice, Progress, Row, Screen, Tag } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { parseAmount } from '@kalo/shared'
import { gbp, pct } from '@/lib/format'
import { useKaloMutation, useOpportunities } from '@/lib/queries'
import { C, S } from '@/theme/tokens'

export default function OpportunityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const q = useOpportunities()
  const o = q.data?.find((x) => x.id === id)
  return (
    <View style={{ flex: 1 }}>
      <Header title={o?.title ?? 'Opportunity'} />
      {q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <LoadingScreen label="Loading opportunity…" />
      ) : !o ? (
        <Screen>
          <Empty
            icon="search"
            title="Not available"
            body="This opportunity is no longer listed."
            action={<Button small label="Back to opportunities" onPress={() => router.back()} />}
          />
        </Screen>
      ) : (
        <WithState>{(s) => <Detail o={o} wallet={s.balances.wallet} min={s.limits.minInvestment} />}</WithState>
      )}
    </View>
  )
}

function Detail({ o, wallet, min }: { o: NonNullable<ReturnType<typeof useOpportunities>['data']>[number]; wallet: number; min: number }) {
  const toast = useToast()
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState<string | null>(null)
  const m = useKaloMutation<{ opportunityId: string; amount: number; currency: 'GBP' }>('POST', '/v1/me/investments')
  const max = Math.min(wallet, o.remaining)
  const parsed = parseAmount(raw)
  const preview = parsed.ok ? projectedInterest(parsed.amount, o.rateBps, o.term) : 0

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, min, max, wallet < o.remaining ? 'That’s more than your wallet balance' : 'That’s more than this business still needs')
    if (!v.ok) return setError(v.error)
    setError(undefined)
    m.run(
      { opportunityId: o.id, amount: v.amount, currency: 'GBP' },
      {
        onSuccess: () => {
          toast(`You invested ${gbp(v.amount)} in ${o.title}.`)
          router.back()
        },
        onError: (e) =>
          e instanceof ApiError && e.fields.amount ? setError(e.fields.amount) : setForm(e instanceof ApiError ? e.message : 'Something went wrong.'),
      },
    )
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen testID="opportunity" padTop={false}>
        <Row style={{ alignItems: 'flex-start' }}>
          <T style={{ fontSize: 40 }}>{o.emoji}</T>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="title">{o.title}</T>
            <T v="small">
              {o.borrower} · {o.category} · {o.location}
            </T>
          </View>
        </Row>
        <T v="muted">{o.summary}</T>
        <Glass>
          <Row gap={S.xl}>
            <View>
              <T v="num" style={{ color: C.accentHi }}>
                {pct(o.rateBps)}
              </T>
              <T v="fine">Target rate a year</T>
            </View>
            <View>
              <T v="num">{o.term} months</T>
              <T v="fine">Term</T>
            </View>
            <Tag tone={o.band === 'A' ? 'good' : o.band === 'C' ? 'warn' : 'neutral'}>{o.bandLabel}</Tag>
          </Row>
          <Progress value={o.raised / o.target} />
          <KV k="Raised" v={`${gbp(o.raised)} of ${gbp(o.target)}`} />
          <KV k="Still needed" v={gbp(o.remaining)} />
          {o.myInvested > 0 ? <KV k="Your investment" v={gbp(o.myInvested)} /> : null}
        </Glass>
        <Glass>
          <T v="h3">What the money is for</T>
          <T v="muted" style={{ fontSize: 14 }}>
            {o.purpose}
          </T>
          <T v="small">{o.bandDescription}</T>
        </Glass>

        {o.status !== 'open' ? (
          <Notice tone="info" title="Fully funded">
            This round is complete. Advance a month to see new opportunities.
          </Notice>
        ) : (
          <>
            <AmountInput
              testID="invest-amount"
              value={raw}
              onChange={(t) => (setRaw(t), setError(undefined))}
              error={error}
              quick={[100, 500, 1000, 2500]}
              hint={`From ${gbp(min)}. You have ${gbp(wallet)} available.`}
            />
            {preview > 0 ? (
              <Glass testID="invest-preview">
                <KV k="Monthly repayments over" v={`${o.term} months`} />
                <KV k="Projected interest" v={gbp(preview)} strong />
                <T v="fine">Simulated. Some months may be late depending on the risk band.</T>
              </Glass>
            ) : null}
            {form ? (
              <Notice testID="invest-error" tone="bad">
                {form}
              </Notice>
            ) : null}
            <Button testID="invest-submit" label="Invest" icon="arrowRight" loading={m.isPending} onPress={submit} disabled={wallet < min} />
            {wallet < min ? <Button variant="ghost" label="Add test money first" onPress={() => router.push('/deposit')} /> : null}
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  )
}
