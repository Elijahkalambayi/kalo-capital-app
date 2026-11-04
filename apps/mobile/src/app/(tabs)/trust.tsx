import type { StateDTO } from '@kalo/shared'
import { View } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg'
import { AdvanceMonth, WithState } from '@/components/AppBits'
import { ScoreRing } from '@/components/Brand'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Glass, Progress, Row, Screen, SectionTitle, Tag } from '@/components/ui'
import { C, S } from '@/theme/tokens'

export default function Trust() {
  return (
    <WithState>
      {(s, refetch, refreshing) => (
        <Screen testID="trust" onRefresh={refetch} refreshing={refreshing}>
          <View style={{ gap: 4 }}>
            <T v="eyebrow">Behavioural Trust Score</T>
            <T v="title">Built on what you do</T>
          </View>
          <Glass>
            <View style={{ alignItems: 'center', gap: S.md, paddingVertical: S.sm }}>
              <ScoreRing value={s.trust.score} />
              <Tag tone={s.trust.band.tone === 'great' || s.trust.band.tone === 'good' ? 'good' : s.trust.band.tone === 'low' ? 'warn' : 'neutral'}>
                {s.trust.band.label}
              </Tag>
              <T v="small" style={{ textAlign: 'center' }}>
                Recalculated by Kalo every month from your repayments, saving habit, account age and identity check.
              </T>
            </View>
          </Glass>

          <Glass testID="trust-factors">
            <SectionTitle title="What makes up your score" />
            {s.trust.factors.map((f) => (
              <View key={f.key} style={{ gap: 6 }} testID={`factor-${f.key}`}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="h3" style={{ fontSize: 15.5 }}>
                    {f.label}
                  </T>
                  <T v="num" style={{ fontSize: 15 }}>
                    {f.points}/{f.max}
                  </T>
                </Row>
                <Progress value={f.points / f.max} />
                <T v="small">{f.detail}</T>
              </View>
            ))}
          </Glass>

          <History s={s} />

          <Glass testID="trust-tips">
            <SectionTitle title="How to improve" />
            {s.trust.tips.length === 0 ? (
              <T v="muted">You’re doing everything right. Keep it up.</T>
            ) : (
              s.trust.tips.map((t) => (
                <Row key={t} style={{ alignItems: 'flex-start' }}>
                  <Icon name="sparkle" size={16} color={C.accentHi} />
                  <T v="muted" style={{ flex: 1, fontSize: 14.5 }}>
                    {t}
                  </T>
                </Row>
              ))
            )}
          </Glass>
          <AdvanceMonth s={s} />
        </Screen>
      )}
    </WithState>
  )
}

function History({ s }: { s: StateDTO }) {
  const h = s.trust.history.slice(-12)
  const W = 320
  const H = 120
  const pts = h.map((p, i) => ({ x: h.length === 1 ? W / 2 : 8 + (i * (W - 16)) / (h.length - 1), y: H - 10 - (p.score / 100) * (H - 20) }))
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const area = pts.length > 1 ? `${d} L${pts[pts.length - 1]!.x} ${H} L${pts[0]!.x} ${H} Z` : ''
  return (
    <Glass testID="trust-history">
      <SectionTitle
        title="Score history"
        right={
          <T v="small">
            {h.length} month{h.length === 1 ? '' : 's'}
          </T>
        }
      />
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} accessibilityLabel={`Score history: ${h.map((p) => `${p.label} ${p.score}`).join(', ')}`}>
        <Defs>
          <LinearGradient id="hist" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={C.accentHi} stopOpacity={0.28} />
            <Stop offset="1" stopColor={C.accentHi} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {[25, 50, 75].map((g) => (
          <Line key={g} x1={0} x2={W} y1={H - 10 - (g / 100) * (H - 20)} y2={H - 10 - (g / 100) * (H - 20)} stroke="rgba(245,245,242,0.06)" />
        ))}
        {area ? <Path d={area} fill="url(#hist)" /> : null}
        {pts.length > 1 ? <Path d={d} stroke={C.accentHi} strokeWidth={2} fill="none" strokeLinejoin="round" /> : null}
        {pts.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={i === pts.length - 1 ? 4 : 2.5} fill={i === pts.length - 1 ? C.paper : C.accentHi} />
        ))}
      </Svg>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="fine">{h[0]?.label}</T>
        <T v="fine">{h[h.length - 1]?.label}</T>
      </Row>
    </Glass>
  )
}
