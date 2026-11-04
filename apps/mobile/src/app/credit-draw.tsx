import { buildRepaymentSchedule, CREDIT_TERMS, parseAmount, simulatedMonthLabel, type StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { Schedule } from '@/components/Schedule'
import { T } from '@/components/Text'
import { Button, Checkbox, Empty, Glass, KV, Notice, Screen, SectionTitle, Segmented } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { gbp, pct } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { S } from '@/theme/tokens'

type Term = (typeof CREDIT_TERMS)[number]

export default function CreditDraw() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Borrow" close />
      <WithState>
        {(s) =>
          s.credit.status === 'approved' && !s.credit.activeDrawdown ? (
            <DrawForm s={s} />
          ) : (
            <Screen>
              <Empty
                icon="credit"
                title="Not available right now"
                body={s.credit.activeDrawdown ? 'Repay your current credit before borrowing again.' : 'Check your eligibility on the Credit tab first.'}
                action={<Button small label="Back" onPress={() => router.back()} />}
              />
            </Screen>
          )
        }
      </WithState>
    </View>
  )
}

function DrawForm({ s }: { s: StateDTO }) {
  const toast = useToast()
  const [raw, setRaw] = useState('')
  const [term, setTerm] = useState<Term>(3)
  const [ack, setAck] = useState(false)
  const [errors, setErrors] = useState<{ amount?: string; ack?: string; form?: string }>({})
  const m = useKaloMutation<{ amount: number; term: Term }, { totalRepayable: number }>('POST', '/v1/me/credit/draw')
  const { limit, aprBps } = s.credit
  const p = parseAmount(raw)
  const preview = p.ok && p.amount >= s.limits.minDrawdown && p.amount <= limit ? buildRepaymentSchedule(p.amount, aprBps, term, s.sim.month) : null

  const submit = () => {
    const v = checkAmount(raw, s.limits.minDrawdown, limit, 'That’s over your limit')
    const next: typeof errors = {}
    if (!v.ok) next.amount = v.error
    if (!ack) next.ack = 'Please confirm you’ve read the repayment schedule.'
    setErrors(next)
    if (!v.ok || !ack) return
    m.run(
      { amount: v.amount, term },
      {
        onSuccess: (r) => {
          toast(`${gbp(v.amount)} added to your wallet. You’ll repay ${gbp(r.result.totalRepayable)}.`)
          router.back()
        },
        onError: (e) =>
          setErrors(
            e instanceof ApiError && e.fields.amount ? { amount: e.fields.amount } : { form: e instanceof ApiError ? e.message : 'Something went wrong.' },
          ),
      },
    )
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen testID="credit-draw" padTop={false}>
        <Glass>
          <KV k="Your limit" v={gbp(limit)} strong />
          <KV k="APR (fixed)" v={pct(aprBps)} />
        </Glass>
        <AmountInput
          testID="draw-amount"
          value={raw}
          onChange={(t) => (setRaw(t), setErrors({}))}
          error={errors.amount}
          quick={[500, 2500, 5000, limit].filter((v, i, a) => v <= limit && a.indexOf(v) === i)}
          hint={`${gbp(s.limits.minDrawdown)} to ${gbp(limit)}.`}
        />
        <View style={{ gap: S.sm }}>
          <T v="label">Repay over</T>
          <Segmented
            testID="draw-term"
            value={String(term) as '3' | '6'}
            onChange={(k) => setTerm(Number(k) as Term)}
            options={CREDIT_TERMS.map((t) => ({ key: String(t) as '3' | '6', label: `${t} months` }))}
          />
        </View>
        {preview ? (
          <Glass testID="draw-preview">
            <SectionTitle title="Your schedule" />
            <KV k="Interest" v={gbp(preview.interest)} />
            <KV k="Total to repay" v={gbp(preview.total)} strong testID="draw-total" />
            <Schedule rows={preview.instalments.map((i) => ({ ...i, dueLabel: simulatedMonthLabel(s.sim.epoch, i.dueMonth) }))} />
            <T v="fine">Instalments are due at the end of each month. Missing one lowers your Trust Score.</T>
          </Glass>
        ) : null}
        <Checkbox
          testID="draw-ack"
          label="I’ve read the schedule and understand this is simulated credit with test money."
          value={ack}
          onChange={(v) => (setAck(v), setErrors({ ...errors, ack: undefined }))}
          error={errors.ack}
        />
        {errors.form ? (
          <Notice testID="draw-error" tone="bad">
            {errors.form}
          </Notice>
        ) : null}
        <Button testID="draw-submit" label="Confirm and borrow" icon="arrowRight" loading={m.isPending} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  )
}
