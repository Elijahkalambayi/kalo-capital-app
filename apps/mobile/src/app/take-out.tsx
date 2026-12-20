import { router } from 'expo-router'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Glass, KV, Screen } from '@/components/ui'
import { gbp, earnedPayHours } from '@/lib/format'

export default function TakeOut() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Take Out" close />
      <WithState>
        {(s) => {
          const e = s.earnedPay
          return (
            <Screen testID="take-out" padTop={false}>
              <Glass testID="borrower-privacy">
                <T v="h3">Your identity stays private</T>
                <T v="muted" style={{ fontSize: 14 }}>
                  Lenders never see your name, employer or contact details. Kalo uses them only to verify your work.
                </T>
              </Glass>
              <Glass testID="earned-pay">
                <T v="eyebrow">Anytime Pay</T>
                <T v="h3">Available to Draw Now</T>
                {e.linked ? (
                  <>
                    <T v="display" style={{ fontSize: 32 }} testID="earned-available">
                      {gbp(e.availableNow)}
                    </T>
                    <KV k="Verified hours" v={earnedPayHours(e.hoursHundredths)} />
                    <KV k="Earned this period" v={gbp(e.earned)} />
                    <KV k="Drawn so far" v={gbp(e.drawn)} testID="earned-drawn" />
                    <KV k="Flat fees so far" v={gbp(e.feesOwed)} />
                    <KV k="Expected paycheck" v={gbp(e.expectedPay)} />
                    <KV k="Payday deduction" v={gbp(e.paydayDeduction)} />
                    <KV k="Remaining payday payout" v={gbp(e.paydayRemaining)} testID="earned-payday-remaining" />
                    <T v="small">Linked via {e.connectorLabel} (simulated). Access is capped at 50% of earned pay.</T>
                    <Button
                      testID="earned-draw"
                      label="Draw Now"
                      icon="arrowRight"
                      onPress={() => router.push('/earned-draw')}
                      disabled={e.availableNow < 500}
                    />
                    <Button variant="ghost" label="Change work connection" onPress={() => router.push('/link-work')} />
                  </>
                ) : (
                  <>
                    <T v="muted" style={{ fontSize: 14 }}>
                      Link payroll or your paycheck in this demo to see verified hours and draw earned pay from the Kalo Pot.
                    </T>
                    <Button testID="link-work" label="Link Work" icon="briefcase" onPress={() => router.push('/link-work')} />
                  </>
                )}
              </Glass>
              <T v="fine">Flat access fee £2–£3 per draw, not interest. This prototype does not move real wages.</T>
            </Screen>
          )
        }}
      </WithState>
    </View>
  )
}
