import type { OpportunityDTO, StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { AdvanceMonth, WithState } from '@/components/AppBits'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Button, Empty, ErrorState, Glass, KV, Progress, Row, Screen, Segmented, Skeleton, Tag } from '@/components/ui'
import { gbp, maskable, pct } from '@/lib/format'
import { useOpportunities } from '@/lib/queries'
import { C, S } from '@/theme/tokens'

const bandTone = (b: string) => (b === 'A' ? 'good' : b === 'B' ? 'neutral' : 'warn') as 'good' | 'neutral' | 'warn'

export default function Invest() {
  const [tab, setTab] = useState<'opps' | 'portfolio'>('opps')
  return (
    <WithState>
      {(s, refetch, refreshing) => (
        <Screen testID="invest" onRefresh={refetch} refreshing={refreshing}>
          <View style={{ gap: 4 }}>
            <T v="eyebrow">P2P investing</T>
            <T v="title">Back real small businesses</T>
          </View>
          <Segmented
            testID="invest-tabs"
            value={tab}
            onChange={setTab}
            options={[
              { key: 'opps', label: 'Opportunities' },
              { key: 'portfolio', label: 'Portfolio' },
            ]}
          />
          {tab === 'opps' ? <Opportunities s={s} /> : <Portfolio s={s} onBrowse={() => setTab('opps')} />}
        </Screen>
      )}
    </WithState>
  )
}

function Opportunities({ s }: { s: StateDTO }) {
  const q = useOpportunities()
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />
  if (!q.data)
    return (
      <View style={{ gap: S.md }}>
        {[0, 1, 2].map((i) => (
          <Glass key={i}>
            <Skeleton width="60%" />
            <Skeleton height={12} />
            <Skeleton height={6} />
          </Glass>
        ))}
      </View>
    )
  const open = q.data.filter((o) => o.status === 'open')
  return (
    <View style={{ gap: S.md }}>
      <T v="small">
        Wallet {maskable(s.balances.wallet, s.settings.hideBalances)} · from {gbp(s.limits.minInvestment)} per business. Showing opportunities for your{' '}
        {s.user.risk ?? 'balanced'} risk setting.
      </T>
      {open.length === 0 ? <Empty icon="seed" title="All funded" body="Every opportunity is fully funded. Advance a month to see new rounds." /> : null}
      {q.data.map((o) => (
        <OppCard key={o.id} o={o} />
      ))}
      <Glass>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="alert" size={18} color={C.warn} />
          <T v="small" style={{ flex: 1 }}>
            In real P2P lending your capital is at risk and returns aren’t guaranteed. Here, repayments and late months are simulated.
          </T>
        </Row>
      </Glass>
    </View>
  )
}

function OppCard({ o }: { o: OpportunityDTO }) {
  return (
    <Pressable
      testID={`opp-${o.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${o.title}, ${pct(o.rateBps)} a year`}
      onPress={() => router.push({ pathname: '/opportunity/[id]', params: { id: o.id } })}
    >
      {({ pressed }) => (
        <Glass style={pressed ? { opacity: 0.85 } : undefined}>
          <Row style={{ alignItems: 'flex-start' }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(245,245,242,0.05)',
                borderWidth: 1,
                borderColor: C.line,
              }}
            >
              <T style={{ fontSize: 22 }}>{o.emoji}</T>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h3">{o.title}</T>
              <T v="small">
                {o.category} · {o.location}
              </T>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <T v="num" style={{ color: C.accentHi, fontSize: 17 }}>
                {pct(o.rateBps)}
              </T>
              <T v="fine">a year</T>
            </View>
          </Row>
          <T v="muted" style={{ fontSize: 14 }} numberOfLines={2}>
            {o.summary}
          </T>
          <Progress value={o.raised / o.target} />
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small">
              {gbp(o.raised)} of {gbp(o.target)}
            </T>
            <Row gap={6}>
              {o.myInvested > 0 ? <Tag tone="good">{`You: ${gbp(o.myInvested)}`}</Tag> : null}
              <Tag tone={o.status === 'funded' ? 'neutral' : bandTone(o.band)}>{o.status === 'funded' ? 'Funded' : `${o.bandLabel} · ${o.term} mo`}</Tag>
            </Row>
          </Row>
        </Glass>
      )}
    </Pressable>
  )
}

function Portfolio({ s, onBrowse }: { s: StateDTO; onBrowse: () => void }) {
  const p = s.portfolio
  const hide = s.settings.hideBalances
  return (
    <View style={{ gap: S.md }}>
      <Glass testID="portfolio-summary">
        <T v="eyebrow">Portfolio</T>
        <T v="display" style={{ fontSize: 34, lineHeight: 40 }} testID="portfolio-outstanding">
          {maskable(p.principalOutstanding, hide)}
        </T>
        <KV k="Interest earned" v={maskable(p.interestEarned, hide)} testID="portfolio-earned" />
        <KV k="Projected interest (to term)" v={maskable(p.projectedInterest, hide)} testID="portfolio-projected" />
        <KV k="Active investments" v={String(p.investments.filter((i) => i.status === 'active').length)} />
      </Glass>
      <AdvanceMonth s={s} />
      {p.investments.length === 0 ? (
        <Glass>
          <Empty
            icon="seed"
            title="No investments yet"
            body="Start with as little as £1 in a business you believe in."
            action={<Button small label="Browse opportunities" onPress={onBrowse} />}
          />
        </Glass>
      ) : (
        p.investments.map((i) => (
          <Glass key={i.id} testID={`inv-${i.id}`}>
            <Row>
              <T style={{ fontSize: 20 }}>{i.emoji}</T>
              <View style={{ flex: 1 }}>
                <T v="h3">{i.title}</T>
                <T v="small">
                  {pct(i.rateBps)} · {i.monthsPaid}/{i.term} months repaid{i.lateMonths ? ` · ${i.lateMonths} late` : ''}
                </T>
              </View>
              <Tag tone={i.status === 'completed' ? 'good' : i.lateMonths ? 'warn' : 'neutral'}>{i.status === 'completed' ? 'Completed' : 'Active'}</Tag>
            </Row>
            <Progress value={i.monthsPaid / i.term} />
            <KV k="Invested" v={maskable(i.principal, hide)} />
            <KV k="Returned so far" v={maskable(i.principalReturned + i.interestEarned, hide)} />
            <KV k="Projected interest" v={maskable(i.projectedInterest, hide)} />
          </Glass>
        ))
      )}
    </View>
  )
}
