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
import { TermsReminder } from '@/components/TermsBits'
import { Button, Chip, Glass, KV, Notice, Row, Screen } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { gbp, maskable } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

const MIXES: { key: PotMix; sub: string }[] = [
  { key: 'earned_core', sub: 'Mostly verified shift pay' },
  { key: 'balanced', sub: 'A broader spread of verified shifts' },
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
          <T v="h3">Your money is in</T>
          <T v="body" testID="pot-spread">
            {spread}
          </T>
          <T v="small">
            It went into Kalo’s private community pot. Aim to earn a small share of draw fees over 1–2 months. While it stays in, Anytime Pay is 1% (max £1).
            Illustrative, not guaranteed. Capital at risk. Nobody sees names or employers.
          </T>
        </Glass>
        <TermsReminder testID="pot-terms">
          Capital at risk. The 70% lender / 30% Kalo fee split is illustrative only and never guaranteed. Test money only.
        </TermsReminder>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    )
  }

  return (
    <Screen testID="put-in" padTop={false}>
      <View style={{ gap: 4 }}>
        <T v="title">Put in from £1</T>
        <T v="muted">
          Put money in from £1 and aim to earn a small share of draw fees over 1–2 months, as workers’ paychecks settle. While your money is in the pot, Anytime
          Pay fees drop to 1% (max £1). Illustrative, not guaranteed. Capital at risk.
        </T>
      </View>
      <Glass testID="pot-live">
        <T v="eyebrow">Your money in the pot</T>
        <T v="display" style={{ fontSize: 34 }} testID="pot-mine">
          {maskable(s.pot.myContribution, hide)}
        </T>
        <T v="small">This is the test money you have put in so far. You only see your own amount.</T>
        <KV k="Wallet" v={maskable(s.balances.wallet, hide)} />
        <KV k="Your mix" v={POT_MIX_LABEL[s.pot.myMix]} />
        <KV k="Illustrative yearly target" v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)}`} />
        <T v="fine">
          Aim to earn a small share of draw fees over {s.pot.returnWindow}. Illustrative {s.pot.lenderFeeSharePercent}% lender share. Kalo keeps{' '}
          {s.pot.kaloFeeSharePercent}%. While your money is in, Anytime Pay is 1% (max £1). Not guaranteed. Capital at risk.
        </T>
      </Glass>
      <Glass testID="how-private-pot">
        <T v="h3">Private pot — nobody sees names or employers</T>
        <T v="muted" style={{ fontSize: 14 }}>
          Your money joins one shared pot and is spread across verified shifts. You never see who is paid.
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
        <Button testID="pot-submit" label="Put in" icon="arrowRight" loading={m.isPending} onPress={submit} />
      </Glass>
      <Row style={{ alignItems: 'flex-start' }}>
        <Icon name="alert" size={18} color={C.warn} />
        <T v="small" style={{ flex: 1 }}>
          Capital at risk. Any target is only an example, not a promise. Kalo Capital is not authorised by the FCA. Prototype, test money only.
        </T>
      </Row>
      <TermsReminder testID="put-in-terms">Capital at risk. Read the Terms before you Put In.</TermsReminder>
    </Screen>
  )
}
