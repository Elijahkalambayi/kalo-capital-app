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
import { tr } from '@/i18n'

type Kind = 'deposit' | 'withdraw'

export function MoneyMovementScreen({ kind }: { kind: Kind }) {
  return (
    <View style={{ flex: 1 }}>
      <Header title={kind === 'deposit' ? tr('Add test money') : tr('Withdraw')} close />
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
        ? tr('Your wallet is at the £10,000 demo limit.')
        : tr('That’s over the limit')
      : tr('That’s more than your wallet balance')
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
              toast(tr('{{1}} added to your wallet.', { '1': gbp(p.amount) }))
              router.back()
            }
          } else if (p.status === 'failed') {
            setConfirming(false)
            setForm({ msg: p.failureReason ?? tr('The payment was declined.'), retryable: false })
          } else setPaymentId(p.id)
        },
        onError: (e) => {
          if (e instanceof ApiError && e.code === 'validation_failed' && e.fields.amount) setError(e.fields.amount)
          else setForm({ msg: e instanceof ApiError ? e.message : tr('Something went wrong.'), retryable: e instanceof ApiError && e.retryable })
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
              {' '}
              {tr('Withdrawal sent')}{' '}
            </T>
            <T v="muted" style={{ textAlign: 'center' }}>
              {tr('{{1}} of test money left your wallet. This prototype does not move real money.', { '1': gbp(success.amount) })}{' '}
            </T>
          </View>
          <KV k={tr('Amount')} v={gbp(success.amount)} strong />
          <KV k={tr('Fee')} v={gbp(0)} />
          <KV k={tr('Wallet now')} v={gbp(s.balances.wallet)} />
          <T v="small">{tr('You can check this movement in Wallet activity. Test money only.')}</T>
        </Glass>
        <Button testID="withdraw-success-done" label={tr('Done')} onPress={() => router.back()} />
      </Screen>
    )
  }

  if (kind === 'withdraw' && confirming && parsed.ok) {
    return (
      <Screen testID="withdraw-confirm" padTop={false}>
        <Glass>
          <T v="eyebrow">{tr('Check this withdrawal')}</T>
          <T v="h2">
            {tr('Send')} {gbp(parsed.amount)}?
          </T>
          <T v="muted">{tr('This moves simulated test money only. No bank details are needed.')}</T>
          <KV k={tr('Amount')} v={gbp(parsed.amount)} strong />
          <KV k={tr('Fee')} v={tr('{{1}} · no fee', { '1': gbp(0) })} testID="withdraw-fee" />
          <KV k={tr('You receive')} v={gbp(parsed.amount)} />
          <KV k={tr('Wallet after')} v={gbp(s.balances.wallet - parsed.amount)} />
        </Glass>
        {form ? (
          <Notice testID="withdraw-error" tone="bad" title={form.retryable ? tr('Temporarily unavailable') : tr('Couldn’t complete that')}>
            {form.msg}
          </Notice>
        ) : null}
        <Button testID="withdraw-confirm-submit" label={tr('Confirm withdrawal')} icon="arrowRight" loading={m.isPending} onPress={submit} />
        <Button variant="ghost" label={tr('Change amount')} onPress={() => setConfirming(false)} />
      </Screen>
    )
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen testID={`${kind}-screen`} padTop={false}>
        <View style={{ gap: 4 }}>
          <T v="title">{kind === 'deposit' ? tr('Add test money') : tr('Withdraw test money')}</T>
          <T v="muted">
            {kind === 'deposit'
              ? tr('Top up your demo wallet. This is simulated money, not a real bank payment.')
              : tr('Move test money out of your wallet. Enter an amount, check the fee, then confirm.')}
          </T>
        </View>
        <Glass>
          <KV k={tr('Wallet balance')} v={gbp(s.balances.wallet)} testID={`${kind}-wallet`} />
          {kind === 'withdraw' && s.balances.pendingWithdrawals > 0 ? <KV k={tr('Withdrawals in progress')} v={gbp(s.balances.pendingWithdrawals)} /> : null}
          {kind === 'withdraw' ? <KV k={tr('Fee')} v={tr('No fee')} testID="withdraw-fee" /> : null}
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
              ? tr('{{1}} to {{2}} each time.', { '1': gbp(L.minDeposit), '2': gbp(L.maxDeposit) })
              : tr('This sends test money back to your pretend bank. There is no fee.')
          }
        />
        {form ? (
          <Notice testID={`${kind}-error`} tone="bad" title={form.retryable ? tr('Temporarily unavailable') : tr('Couldn’t complete that')}>
            {form.msg}
          </Notice>
        ) : null}
        <Button
          testID={`${kind}-submit`}
          label={kind === 'deposit' ? tr('Add money') : tr('Review withdrawal')}
          icon="arrowRight"
          loading={m.isPending}
          onPress={submit}
        />
        <Glass>
          <Row style={{ alignItems: 'flex-start' }}>
            <Icon name="info" size={18} color={C.onDark2} />
            <View style={{ flex: 1, gap: 4 }}>
              <T v="h3" style={{ fontSize: 15 }}>
                {' '}
                {tr('Demo tips')}{' '}
              </T>
              <T v="small">{tr('This moves test money only — no bank or card details are needed or accepted.')}</T>
              <T v="small">
                {' '}
                {tr(
                  '£13.13 is always declined. £66.66 hits a one-off outage: it stays processing and retries automatically (about a minute) — the money is never lost or moved twice.',
                )}{' '}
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
            {done ? tr('Payment complete') : tr('Payment processing')}
          </T>
          <T v="muted" style={{ textAlign: 'center' }}>
            {done
              ? (recent?.title ?? tr('Your wallet has been updated.'))
              : tr('The pretend money service is {{1}} this {{2}}. We’ll update your balance as soon as it confirms — you can safely close this screen.', {
                  '1': pending?.status ?? 'processing',
                  '2': kind,
                })}
          </T>
        </View>
      </Glass>
      <Button testID="tracking-done" label={done ? tr('Done') : tr('Close')} onPress={() => router.back()} />
    </Screen>
  )
}
