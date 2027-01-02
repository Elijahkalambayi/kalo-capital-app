import { parseAmount } from '@kalo/shared'
import { View } from 'react-native'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'
import { Chip, Field } from './ui'
import { gbp } from '@/lib/format'
import { tr } from '@/i18n'

/** £ amount field with quick-pick chips. Parses with string arithmetic into integer pence. */
export function AmountInput({
  value,
  onChange,
  error,
  quick = [500, 1000, 2500, 5000],
  label = tr('Amount'),
  hint,
  testID = 'amount',
}: {
  value: string
  onChange: (v: string) => void
  error?: string
  quick?: number[]
  label?: string
  hint?: string
  testID?: string
}) {
  const current = parseAmount(value)
  const C = useColors()
  return (
    <View style={{ gap: S.md }}>
      <Field
        testID={testID}
        label={label}
        prefix="£"
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^\d.]/g, '').slice(0, 10))}
        keyboardType="decimal-pad"
        inputMode="decimal"
        placeholder="0.00"
        error={error}
        hint={hint}
        style={{ fontSize: 24, color: C.onDark }}
        returnKeyType="done"
      />
      <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }} accessibilityRole="radiogroup">
        {quick.map((p) => (
          <Chip
            key={p}
            testID={`${testID}-quick-${p}`}
            label={gbp(p).replace('.00', '')}
            selected={current.ok && current.amount === p}
            onPress={() => onChange((p / 100).toFixed(2).replace('.00', ''))}
          />
        ))}
      </View>
    </View>
  )
}

/** Validate an amount string against inclusive pence bounds. */
export function checkAmount(raw: string, min: number, max: number, maxReason: string): { ok: true; amount: number } | { ok: false; error: string } {
  const p = parseAmount(raw)
  if (!p.ok) return { ok: false, error: p.error }
  if (p.amount < min) return { ok: false, error: tr('The minimum is {{1}}.', { '1': gbp(min) }) }
  if (p.amount > max) return { ok: false, error: max <= 0 ? maxReason : tr('{{1}} (max {{2}}).', { '1': maxReason, '2': gbp(max) }) }
  return { ok: true, amount: p.amount }
}
