import type { PotMix, StateDTO } from '@kalo/shared'
import { POT_MIX_LABEL, formatBps, lessonById, spreadWorkerDraws } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Button, Chip, Glass, KV, Notice, Row, Screen } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { gbp, maskable } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

const MIXES: { key: PotMix; sub: string }[] = [
  { key: 'earned_core', sub: 'Verified earned-wage draws only' },
  { key: 'balanced', sub: 'A wider mix of verified worker draws' },
]

export default function PutIn() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Put in the Kalo Pot" close />
      <WithState>{(s) => <Form s={s} />}</WithState>
    </View>
  )
}

function Form({ s }: { s: StateDTO }) {
  const toast = useToast()
  const C = useColors()
  const [raw, setRaw] = useState('')
  const [mix, setMix] = useState<PotMix>(s.pot.myMix)
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState<string | null>(null)
  const [spread, setSpread] = useState<string | null>(null)
  const m = useKaloMutation<{ amount: number; currency: 'GBP'; mix: PotMix }, { spread: { label: string } }>('POST', '/v1/me/pot/top-up')
  const parsed = checkAmount(raw, s.limits.minInvestment, s.balances.wallet, 'That’s more than your wallet balance')
  const preview = parsed.ok ? spreadWorkerDraws(parsed.amount) : null
  const hide = s.settings.hideBalances

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, s.limits.minInvestment, s.balances.wallet, 'That’s more than your wallet balance')
    if (!v.ok) return setError(v.error)
    m.run(
      { amount: v.amount, currency: 'GBP', mix },
      {
        onSuccess: (r) => {
          setSpread(r.result.spread.label)
          toast(r.message)
        },
        onError: (e) =>
          e instanceof ApiError && e.fields.amount ? setError(e.fields.amount) : setForm(e instanceof ApiError ? e.message : 'Something went wrong.'),
      },
    )
  }

  if (spread) {
    return (
      <Screen testID="put-in-done" padTop={false}>
        <Glass testID="pot-allocation">
          <T v="h3">In the pot</T>
          <T v="body" testID="pot-spread">
            {spread}
          </T>
          <T v="small">No worker names or employers are shown.</T>
        </Glass>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    )
  }

  return (
    <Screen testID="put-in" padTop={false}>
      <View style={{ gap: 4 }}>
        <T v="title">Put in from £1</T>
        <T v="muted">Move test money from your wallet into the shared Kalo Pot. You only see your own amount.</T>
      </View>
      <Glass testID="pot-live">
        <T v="eyebrow">Your Kalo Pot</T>
        <T v="display" style={{ fontSize: 34 }} testID="pot-available">
          {maskable(s.pot.myContribution, hide)}
        </T>
        <T v="small">This is the test money you have put in so far.</T>
        <KV k="Wallet" v={maskable(s.balances.wallet, hide)} />
        <KV k="Your mix" v={POT_MIX_LABEL[s.pot.myMix]} />
        <KV k="Target return" v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)} a year`} />
        <T v="fine">
          Illustrative {s.pot.lenderFeeSharePercent}% lender share over {s.pot.returnWindow}. Kalo keeps {s.pot.kaloFeeSharePercent}%. Not guaranteed.
        </T>
      </Glass>
      <Glass testID="how-blindfolded">
        <T v="h3">Blindfolded by design</T>
        <T v="muted" style={{ fontSize: 14 }}>
          Your money joins one shared pot and is spread across verified anonymous worker draws. You never see who is paid.
        </T>
      </Glass>
      <Glass testID="put-in-learn">
        <T v="eyebrow">Learn</T>
        <T v="h3">{lessonById('split').title}</T>
        <T v="small">{lessonById('split').body}</T>
        <T v="small">{lessonById('pot').body}</T>
      </Glass>
      <Glass testID="pot-topup">
        <T v="h3">Choose a mix and amount</T>
        <T v="small">Pick how your money is spread, then enter at least {gbp(s.limits.minInvestment)}.</T>
        <View style={{ gap: S.sm }}>
          {MIXES.map((item) => (
            <Chip
              key={item.key}
              testID={`pot-mix-${item.key}`}
              label={POT_MIX_LABEL[item.key]}
              sub={item.sub}
              selected={mix === item.key}
              onPress={() => setMix(item.key)}
            />
          ))}
        </View>
        <AmountInput
          testID="pot-amount"
          value={raw}
          onChange={(t) => (setRaw(t), setError(undefined))}
          error={error}
          quick={[100, 500, 1000, 2500]}
          hint={`From ${gbp(s.limits.minInvestment)}. Wallet ${gbp(s.balances.wallet)}.`}
        />
        {preview ? (
          <T v="small" testID="pot-preview">
            {preview.label}
          </T>
        ) : null}
        {form ? <Notice tone="bad">{form}</Notice> : null}
        <Button testID="pot-submit" label="Put In" icon="arrowRight" loading={m.isPending} onPress={submit} />
      </Glass>
      <Row style={{ alignItems: 'flex-start' }}>
        <Icon name="alert" size={18} color={C.warn} />
        <T v="small" style={{ flex: 1 }}>
          Capital at risk. Target returns are estimates, not guaranteed. Kalo Capital is not authorised by the FCA. Prototype, test money only.
        </T>
      </Row>
    </Screen>
  )
}
