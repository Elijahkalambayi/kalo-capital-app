import { MARKETPLACE_CATEGORIES, MARKETPLACE_CATEGORY_LABEL, MARKETPLACE_DEMO_NOTICE, type MarketplaceCategory } from '@kalo/shared'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'
import { PartnerLogo } from '@/components/PartnerLogo'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Empty, ErrorState, Glass, LoadingScreen, Notice, Row, Screen, Tag } from '@/components/ui'
import { useMarketplace } from '@/lib/queries'
import { useColors } from '@/theme/ThemeProvider'
import { S, TAP } from '@/theme/tokens'
import { tr, tx, useLanguage } from '@/i18n'

export default function MarketplaceList() {
  useLanguage()
  const q = useMarketplace()
  const [category, setCategory] = useState<MarketplaceCategory | 'all'>('all')
  const products = useMemo(() => {
    const all = q.data?.products ?? []
    return category === 'all' ? all : all.filter((p) => p.category === category)
  }, [q.data, category])

  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Grow & Protect')} close />
      {q.isPending && !q.data ? (
        <LoadingScreen label={tr('Loading listings…')} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Screen testID="marketplace" padTop={false} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
          <T v="muted">{tr('Pay test money from your Kalo wallet into a partner listing.')}</T>
          <Notice testID="marketplace-demo">{tx(MARKETPLACE_DEMO_NOTICE)}</Notice>
          <Row gap={S.sm} style={{ flexWrap: 'wrap' }}>
            <ChipFilter testID="marketplace-cat-all" label={tr('All')} selected={category === 'all'} onPress={() => setCategory('all')} />
            {MARKETPLACE_CATEGORIES.map((key) => (
              <ChipFilter
                key={key}
                testID={`marketplace-cat-${key}`}
                label={tx(MARKETPLACE_CATEGORY_LABEL[key])}
                selected={category === key}
                onPress={() => setCategory(key)}
              />
            ))}
          </Row>
          {products.length === 0 ? (
            <Empty icon="search" title={tr('No listings yet')} body={tr('Try another category, or check back later.')} />
          ) : (
            products.map((p) => (
              <Pressable
                key={p.id}
                testID={`marketplace-item-${p.id}`}
                accessibilityRole="button"
                accessibilityLabel={tr('{{1}} from {{2}}', { '1': p.name, '2': p.partnerName })}
                onPress={() => router.push(`/marketplace/${p.id}`)}
                style={{ minHeight: TAP }}
              >
                <Glass>
                  <Row style={{ alignItems: 'flex-start' }}>
                    <PartnerLogo initials={p.logoInitials} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <T v="h3" style={{ flex: 1 }}>
                          {p.name}
                        </T>
                        <Tag tone={p.badge === 'Sponsored' ? 'warn' : 'neutral'}>{p.badge}</Tag>
                      </Row>
                      <T v="small">
                        {p.partnerName} · {tx(p.categoryLabel)}
                      </T>
                      <T v="muted" style={{ fontSize: 14 }}>
                        {p.description}
                      </T>
                      <T v="small">{tx(p.costLabel)}</T>
                      <T v="fine">{p.disclaimers.map(tx).join(' ')}</T>
                    </View>
                  </Row>
                </Glass>
              </Pressable>
            ))
          )}
          <Button testID="marketplace-mine" variant="ghost" label={tr('My investments and cover')} onPress={() => router.push('/marketplace/mine')} />
        </Screen>
      )}
    </View>
  )
}

function ChipFilter({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID: string }) {
  const C = useColors()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: TAP,
        paddingHorizontal: 14,
        borderRadius: 999,
        justifyContent: 'center',
        backgroundColor: selected ? C.paper : C.ghost,
        borderWidth: 1,
        borderColor: selected ? C.paper : C.line2,
      }}
    >
      <T style={{ color: selected ? C.ink : C.onDark, fontSize: 14 }}>{label}</T>
    </Pressable>
  )
}
