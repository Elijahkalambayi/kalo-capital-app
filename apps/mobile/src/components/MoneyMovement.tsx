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
import { C, S } from '@/theme/tokens'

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
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState<{ msg: string; retryable: boolean } | null>(null)
  const [paymentId, setPaymentId] = useState<string | null>(null)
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

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, kind === 'deposit' ? L.minDeposit : 1, max, maxReason)
    if (!v.ok) return setError(v.error)
    setError(undefined)
    m.run(
      { amount: v.amount, currency: 'GBP' },
      {
        onSuccess: (r) => {
          const p = r.result.payment
          if (p.status === 'settled') {
            toast(kind === 'deposit' ? `${gbp(p.amount)} added to your wallet.` : `${gbp(p.amount)} withdrawn.`)
            router.back()
          } else if (p.status === 'failed') {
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

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen testID={`${kind}-screen`} padTop={false}>
        <Glass>
          <KV k="Wallet balance" v={gbp(s.balances.wallet)} testID={`${kind}-wallet`} />
          {kind === 'withdraw' && s.balances.pendingWithdrawals > 0 ? <KV k="Withdrawals in progress" v={gbp(s.balances.pendingWithdrawals)} /> : null}
        </Glass>
        <AmountInput
          testID={`${kind}-amount`}
          value={raw}
          onChange={(t) => (setRaw(t), setError(undefined))}
          error={error}
          quick={
            kind === 'deposit'
              ? [500, 1000, 2500, 5000]
              : [100, 500, 1000, Math.max(100, s.balances.wallet)].filter((v, i, a) => v <= Math.max(s.balances.wallet, 100) && a.indexOf(v) === i)
          }
          hint={kind === 'deposit' ? `${gbp(L.minDeposit)} to ${gbp(L.maxDeposit)} per deposit.` : 'Withdrawals return test money to your simulated bank.'}
        />
        {form ? (
          <Notice testID={`${kind}-error`} tone="bad" title={form.retryable ? 'Temporarily unavailable' : 'Couldn’t complete that'}>
            {form.msg}
          </Notice>
        ) : null}
        <Button testID={`${kind}-submit`} label={kind === 'deposit' ? 'Add money' : 'Withdraw'} icon="arrowRight" loading={m.isPending} onPress={submit} />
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
