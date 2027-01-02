import { router } from 'expo-router'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Empty, Glass, KV, Screen } from '@/components/ui'
import { gbp } from '@/lib/format'

export default function MarketplaceMine() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="My investments and cover" close />
      <WithState>
        {(s) => (
          <Screen testID="marketplace-mine-screen" padTop={false}>
            <T v="muted">What you have paid into with test money.</T>
            {s.marketplace.holdings.length === 0 ? (
              <Empty icon="chart" title="Nothing yet" body="When you pay into a listing, it will show up here." />
            ) : (
              <>
                <Glass>
                  <KV k="Total paid in" v={gbp(s.marketplace.paidIn)} testID="marketplace-paid-in" />
                </Glass>
                {s.marketplace.holdings.map((h) => (
                  <Glass key={h.productId} testID={`marketplace-holding-${h.productId}`}>
                    <T v="h3">{h.productName}</T>
                    <T v="small">
                      {h.partnerName} · {h.categoryLabel}
                    </T>
                    <KV k="Paid in" v={gbp(h.amountPaid)} />
                    <KV k="Fees" v={h.feesPaid ? gbp(h.feesPaid) : 'No fee'} />
                    <Button small variant="ghost" label="Open listing" onPress={() => router.push(`/marketplace/${h.productId}`)} />
                  </Glass>
                ))}
              </>
            )}
            <Button variant="ghost" label="Browse listings" onPress={() => router.push('/marketplace')} />
          </Screen>
        )}
      </WithState>
    </View>
  )
}
