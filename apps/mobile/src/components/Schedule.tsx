import type { InstalmentStatus } from '@kalo/shared'
import { View } from 'react-native'
import { gbp } from '@/lib/format'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'
import { T } from './Text'
import { Divider, Row, Tag } from './ui'
import { tr, txMonth } from '@/i18n'

const TONE: Record<InstalmentStatus, { label: string; tone: 'neutral' | 'good' | 'warn' | 'bad' }> = {
  upcoming: { label: 'Upcoming', tone: 'neutral' },
  paid: { label: 'Paid', tone: 'good' },
  paid_late: { label: 'Paid late', tone: 'warn' },
  missed: { label: 'Missed', tone: 'bad' },
}

export function Schedule({
  rows,
  testID,
}: {
  rows: { n: number; dueLabel: string; amount: number; paid?: number; status?: InstalmentStatus }[]
  testID?: string
}) {
  const C = useColors()
  return (
    <View testID={testID} style={{ gap: S.sm }}>
      {rows.map((r, i) => (
        <View key={r.n} style={{ gap: S.sm }}>
          {i > 0 ? <Divider /> : null}
          <Row style={{ minHeight: 40 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.overlay }}>
              <T v="fine" style={{ color: C.onDark2 }}>
                {r.n}
              </T>
            </View>
            <T v="body" style={{ flex: 1, fontSize: 15 }}>
              {txMonth(r.dueLabel)}
            </T>
            {r.status ? <Tag tone={TONE[r.status].tone}>{tr(TONE[r.status].label)}</Tag> : null}
            <T v="num" style={{ fontSize: 15, minWidth: 74, textAlign: 'right' }}>
              {gbp(r.amount)}
            </T>
          </Row>
        </View>
      ))}
    </View>
  )
}
