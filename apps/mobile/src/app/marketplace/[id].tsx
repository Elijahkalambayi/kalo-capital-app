import { marketplaceFee, marketplaceNet, type StateDTO } from '@kalo/shared'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { WithState } from '@/components/AppBits'
import { Header } from '@/components/Header'
import { PartnerLogo } from '@/components/PartnerLogo'
import { T } from '@/components/Text'
import { Button, ErrorState, Glass, KV, LoadingScreen, Notice, Row, Screen, Tag } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { gbp } from '@/lib/format'
import { useKaloMutation, useMarketplaceProduct } from '@/lib/queries'
import { S } from '@/theme/tokens'
import { tr, tx, useLanguage } from '@/i18n'

export default function MarketplaceProduct() {
  useLanguage()
  const { id } = useLocalSearchParams<{ id: string }>()
  const productId = typeof id === 'string' ? id : ''
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Listing')} close />
      <WithState>{(s) => <ProductBody s={s} productId={productId} />}</WithState>
    </View>
  )
}

function ProductBody({ s, productId }: { s: StateDTO; productId: string }) {
  const q = useMarketplaceProduct(productId)
  const [step, setStep] = useState<'detail' | 'amount' | 'confirm' | 'done'>('detail')
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState<string | null>(null)
  const [paid, setPaid] = useState<{ amount: number; fee: number; name: string } | null>(null)
  const m = useKaloMutation<{ productId: string; amount: number; currency: 'GBP' }, { amount: number; fee: number; productName: string }>(
    'POST',
    '/v1/me/marketplace/pay',
  )

  if (q.isPending && !q.data) return <LoadingScreen label={tr('Loading listing…')} />
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} title={tr('We couldn’t load this listing')} />
  const p = q.data.product
  const min = Math.max(s.limits.minMarketplace, p.minAmount)
  const parsed = checkAmount(raw, min, s.balances.wallet, tr('That’s more than your wallet balance'))
  const fee = parsed.ok ? marketplaceFee(parsed.amount, p.feeBps, p.feeFlat) : 0
  const net = parsed.ok ? marketplaceNet(parsed.amount, p.feeBps, p.feeFlat) : 0

  const goConfirm = () => {
    const v = checkAmount(raw, min, s.balances.wallet, tr('That’s more than your wallet balance'))
    if (!v.ok) return setError(v.error)
    if (marketplaceNet(v.amount, p.feeBps, p.feeFlat) <= 0) return setError(tr('That amount is too small after the fee.'))
    setError(undefined)
    setStep('confirm')
  }

  const pay = () => {
    const v = checkAmount(raw, min, s.balances.wallet, tr('That’s more than your wallet balance'))
    if (!v.ok) return setError(v.error)
    setForm(null)
    m.run(
      { productId: p.id, amount: v.amount, currency: 'GBP' },
      {
        onSuccess: (r) => {
          setPaid({ amount: r.result.amount, fee: r.result.fee, name: r.result.productName })
          setStep('done')
        },
        onError: (e) => setForm(e instanceof ApiError ? e.message : tr('Something went wrong.')),
      },
    )
  }

  if (step === 'done' && paid) {
    return (
      <Screen testID="marketplace-success" padTop={false}>
        <Glass>
          <T v="h2">{tr('Payment done')}</T>
          <T v="muted">{tr('{{1}} of test money went to {{2}}.', { '1': gbp(paid.amount), '2': paid.name })}</T>
          <KV k={tr('Fee')} v={paid.fee ? gbp(paid.fee) : tr('No fee')} />
          <KV k={tr('Wallet now')} v={gbp(s.balances.wallet)} testID="marketplace-success-wallet" />
          <T v="fine">{tr('This is demo money. It is recorded in your activity.')}</T>
        </Glass>
        <Button testID="marketplace-success-mine" label={tr('My investments and cover')} onPress={() => router.replace('/marketplace/mine')} />
        <Button variant="ghost" label={tr('Back to listings')} onPress={() => router.replace('/marketplace')} />
      </Screen>
    )
  }

  if (step === 'confirm' && parsed.ok) {
    return (
      <Screen testID="marketplace-confirm" padTop={false}>
        <Glass>
          <T v="h3">{tr('Check and pay')}</T>
          <KV k={tr('Listing')} v={p.name} />
          <KV k={tr('Partner')} v={p.partnerName} />
          <KV k={tr('You pay')} v={gbp(parsed.amount)} testID="marketplace-confirm-amount" />
          <KV k={tr('Fee')} v={fee ? gbp(fee) : tr('No fee')} testID="marketplace-confirm-fee" />
          <KV k={tr('Partner gets')} v={gbp(net)} />
          <T v="fine">{p.disclaimers.map(tx).join(' ')}</T>
        </Glass>
        {form ? <Notice tone="bad">{form}</Notice> : null}
        <Button testID="marketplace-pay-confirm" label={tr('Pay from wallet')} loading={m.isPending} onPress={pay} />
        <Button variant="ghost" label={tr('Change amount')} onPress={() => setStep('amount')} />
      </Screen>
    )
  }

  if (step === 'amount') {
    return (
      <Screen testID="marketplace-pay" padTop={false}>
        <Glass>
          <T v="h3">{tr('Pay in')}</T>
          <T v="small"> {tr('Wallet {{1}}. Minimum {{2}}.', { '1': gbp(s.balances.wallet), '2': gbp(min) })}</T>
          <AmountInput
            testID="marketplace-amount"
            value={raw}
            onChange={(t) => (setRaw(t), setError(undefined))}
            error={error}
            hint={tr('From {{1}}. Test money only.', { '1': gbp(min) })}
          />
          {parsed.ok ? (
            <View style={{ gap: S.sm }}>
              <KV k={tr('Fee')} v={fee ? gbp(fee) : tr('No fee')} testID="marketplace-fee" />
              <KV k={tr('Partner gets')} v={gbp(net)} />
            </View>
          ) : null}
        </Glass>
        <Button testID="marketplace-pay-continue" label={tr('Continue')} onPress={goConfirm} />
        <Button variant="ghost" label={tr('Back')} onPress={() => setStep('detail')} />
      </Screen>
    )
  }

  return (
    <Screen testID="marketplace-product" padTop={false}>
      <Glass>
        <Row style={{ alignItems: 'flex-start' }}>
          <PartnerLogo initials={p.logoInitials} size={52} />
          <View style={{ flex: 1, gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="h2" style={{ flex: 1 }}>
                {p.name}
              </T>
              <Tag tone={p.badge === 'Sponsored' ? 'warn' : 'neutral'}>{p.badge}</Tag>
            </Row>
            <T v="small">
              {p.partnerName} · {tx(p.categoryLabel)} {tr('· Demo')}{' '}
            </T>
          </View>
        </Row>
        <T v="muted">{p.description}</T>
        <KV k={tr('Cost')} v={tx(p.costLabel)} />
      </Glass>
      <Glass>
        <T v="h3">{tr('Key terms')}</T>
        {p.keyTerms.map((term) => (
          <T key={tx(term)} v="small">
            · {tx(term)}
          </T>
        ))}
        {p.illustrativeNote ? <T v="fine">{tx(p.illustrativeNote)}</T> : null}
      </Glass>
      <Notice testID="marketplace-disclaimers">{p.disclaimers.map(tx).join(' ')}</Notice>
      <Button testID="marketplace-pay-open" label={tr('Pay in from wallet')} onPress={() => setStep('amount')} />
    </Screen>
  )
}
