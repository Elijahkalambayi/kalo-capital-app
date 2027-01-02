import type { PaymentDTO, StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { WithState } from './AppBits'
import { AmountInput, checkAmount } from './AmountInput'
import { useToast } from './chrome'
import { Header } from './Header'
import { Icon } from './Icon'
import { T } from './Text'
import { Button, Glass, KV, Notice, Row, Screen } from './ui'
import { ApiError } from '@/lib/api'
import { gbp } from '@/lib/format'
import { useAppState, useKaloMutation } from '@/lib/queries'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

type Kind = 'deposit' | 'withdraw'

export function MoneyMovementScreen({ kind }: { kind: Kind }) {
  return (
    <View style={{ flex: 1 }}>
      <Header title={kind === 'deposit' ? 'Add test money' : 'Withdraw'} close />
      <WithState>{(s) => <Form kind={kind} s={s} />}</WithState>
    </View>
  )
}

function Form({ kind, s }: { kind: Kind; s: StateDTO }) {
  const toast = useToast()
  const C = useColors()
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState<{ msg: string; retryable: boolean } | null>(null)
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [success, setSuccess] = useState<{ amount: number } | null>(null)
  const path = kind === 'deposit' ? '/v1/me/wallet/deposits' : '/v1/me/wallet/withdrawals'
  const m = useKaloMutation<{ amount: number; currency: 'GBP' }, { payment: PaymentDTO }>('POST', path)
  const L = s.limits
  const max = kind === 'deposit' ? Math.min(L.maxDeposit, L.maxWallet - s.balances.wallet) : s.balances.wallet
  const maxReason =
    kind === 'deposit'
      ? L.maxWallet - s.balances.wallet <= 0
        ? 'Your wallet is at the £10,000 prototype cap.'
        : 'That’s over the limit'
      : 'That’s more than your wallet balance'
  const min = kind === 'deposit' ? L.minDeposit : 1
  const parsed = checkAmount(raw, min, max, maxReason)

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, min, max, maxReason)
    if (!v.ok) return setError(v.error)
    setError(undefined)
    if (kind === 'withdraw' && !confirming) {
      setConfirming(true)
      return
    }
    m.run(
      { amount: v.amount, currency: 'GBP' },
      {
        onSuccess: (r) => {
          const p = r.result.payment
          if (p.status === 'settled') {
            if (kind === 'withdraw') setSuccess({ amount: p.amount })
            else {
              toast(`${gbp(p.amount)} added to your wallet.`)
              router.back()
            }
          } else if (p.status === 'failed') {
            setConfirming(false)
            setForm({ msg: p.failureReason ?? 'The payment was declined.', retryable: false })
          } else setPaymentId(p.id)
        },
        onError: (e) => {
          if (e instanceof ApiError && e.code === 'validation_failed' && e.fields.amount) setError(e.fields.amount)
          else setForm({ msg: e instanceof ApiError ? e.message : 'Something went wrong.', retryable: e instanceof ApiError && e.retryable })
        },
      },
    )
  }

  if (paymentId) return <Tracking id={paymentId} kind={kind} />

  if (success) {
    return (
      <Screen testID="withdraw-success" padTop={false}>
        <Glass>
          <View style={{ alignItems: 'center', gap: S.md, paddingVertical: S.lg }}>
            <Icon name="check" size={32} color={C.accentHi} />
            <T v="h2" style={{ textAlign: 'center' }}>
              Withdrawal sent
            </T>
            <T v="muted" style={{ textAlign: 'center' }}>
              {gbp(success.amount)} of test money left your wallet. This prototype does not move real money.
            </T>
          </View>
          <KV k="Amount" v={gbp(success.amount)} strong />
          <KV k="Fee" v={gbp(0)} />
          <KV k="Wallet now" v={gbp(s.balances.wallet)} />
          <T v="small">You can check this movement in Wallet activity. Test money only.</T>
        </Glass>
        <Button testID="withdraw-success-done" label="Done" onPress={() => router.back()} />
      </Screen>
    )
  }

  if (kind === 'withdraw' && confirming && parsed.ok) {
    return (
      <Screen testID="withdraw-confirm" padTop={false}>
        <Glass>
          <T v="eyebrow">Check this withdrawal</T>
          <T v="h2">Send {gbp(parsed.amount)}?</T>
          <T v="muted">This moves simulated test money only. No bank details are needed.</T>
          <KV k="Amount" v={gbp(parsed.amount)} strong />
          <KV k="Fee" v={`${gbp(0)} · no fee`} testID="withdraw-fee" />
          <KV k="You receive" v={gbp(parsed.amount)} />
          <KV k="Wallet after" v={gbp(s.balances.wallet - parsed.amount)} />
        </Glass>
        {form ? (
          <Notice testID="withdraw-error" tone="bad" title={form.retryable ? 'Temporarily unavailable' : 'Couldn’t complete that'}>
            {form.msg}
          </Notice>
        ) : null}
        <Button testID="withdraw-confirm-submit" label="Confirm withdrawal" icon="arrowRight" loading={m.isPending} onPress={submit} />
        <Button variant="ghost" label="Change amount" onPress={() => setConfirming(false)} />
      </Screen>
    )
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen testID={`${kind}-screen`} padTop={false}>
        <View style={{ gap: 4 }}>
          <T v="title">{kind === 'deposit' ? 'Add test money' : 'Withdraw test money'}</T>
          <T v="muted">
            {kind === 'deposit'
              ? 'Top up your demo wallet. This is simulated money, not a real bank payment.'
              : 'Move test money out of your wallet. Enter an amount, check the fee, then confirm.'}
          </T>
        </View>
        <Glass>
          <KV k="Wallet balance" v={gbp(s.balances.wallet)} testID={`${kind}-wallet`} />
          {kind === 'withdraw' && s.balances.pendingWithdrawals > 0 ? <KV k="Withdrawals in progress" v={gbp(s.balances.pendingWithdrawals)} /> : null}
          {kind === 'withdraw' ? <KV k="Fee" v="No fee" testID="withdraw-fee" /> : null}
        </Glass>
        <AmountInput
          testID={`${kind}-amount`}
          value={raw}
          onChange={(t) => (setRaw(t), setError(undefined), setConfirming(false))}
          error={error}
          quick={
            kind === 'deposit'
              ? [500, 1000, 2500, 5000]
              : [100, 500, 1000, Math.max(100, s.balances.wallet)].filter((v, i, a) => v <= Math.max(s.balances.wallet, 100) && a.indexOf(v) === i)
          }
          hint={
            kind === 'deposit'
              ? `${gbp(L.minDeposit)} to ${gbp(L.maxDeposit)} per deposit.`
              : 'Withdrawals return test money to your simulated bank. There is no fee.'
          }
        />
        {form ? (
          <Notice testID={`${kind}-error`} tone="bad" title={form.retryable ? 'Temporarily unavailable' : 'Couldn’t complete that'}>
            {form.msg}
          </Notice>
        ) : null}
        <Button
          testID={`${kind}-submit`}
          label={kind === 'deposit' ? 'Add money' : 'Review withdrawal'}
          icon="arrowRight"
          loading={m.isPending}
          onPress={submit}
        />
        <Glass>
          <Row style={{ alignItems: 'flex-start' }}>
            <Icon name="info" size={18} color={C.onDark2} />
            <View style={{ flex: 1, gap: 4 }}>
              <T v="h3" style={{ fontSize: 15 }}>
                Sandbox tips
              </T>
              <T v="small">This moves simulated money only — no bank or card details are needed or accepted.</T>
              <T v="small">
                £13.13 is always declined. £66.66 hits a one-off provider outage: it stays processing and the server retries it automatically (about a minute) —
                the money is never lost or moved twice.
              </T>
            </View>
          </Row>
        </Glass>
      </Screen>
    </KeyboardAvoidingView>
  )
}

/** Shown when the provider settles asynchronously (webhook mode). State polling updates it. */
function Tracking({ id, kind }: { id: string; kind: Kind }) {
  const { data } = useAppState()
  const C = useColors()
  const pending = data?.pendingPayments.find((p) => p.id === id)
  const done = data && !pending
  const recent = useMemo(() => data?.recentActivity[0], [data])
  return (
    <Screen testID={`${kind}-tracking`} padTop={false}>
      <Glass>
        <View style={{ alignItems: 'center', gap: S.md, paddingVertical: S.lg }}>
          <Icon name={done ? 'check' : 'clock'} size={32} color={done ? C.accentHi : C.warn} />
          <T v="h2" style={{ textAlign: 'center' }}>
            {done ? 'Payment complete' : 'Payment processing'}
          </T>
          <T v="muted" style={{ textAlign: 'center' }}>
            {done
              ? (recent?.title ?? 'Your wallet has been updated.')
              : `The simulated provider is ${pending?.status ?? 'processing'} this ${kind}. We’ll update your balance as soon as it confirms — you can safely close this screen.`}
          </T>
        </View>
      </Glass>
      <Button testID="tracking-done" label={done ? 'Done' : 'Close'} onPress={() => router.back()} />
    </Screen>
  )
}
