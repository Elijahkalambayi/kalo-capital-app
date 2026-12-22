import { WORK_CONNECTOR_LABEL, type WorkConnector } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Checkbox, Chip, Glass, Notice, Screen } from '@/components/ui'
import { errorMessage } from '@/lib/api'
import { useKaloMutation } from '@/lib/queries'
import { S } from '@/theme/tokens'

const CONNECTORS: WorkConnector[] = ['adp', 'workday', 'gusto', 'sage', 'open_banking']

export default function LinkWork() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Link Work" close />
      <WithState>{() => <Form />}</WithState>
    </View>
  )
}

function Form() {
  const toast = useToast()
  const [connector, setConnector] = useState<WorkConnector | null>(null)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const m = useKaloMutation<{ connector: WorkConnector; consent: true }>('POST', '/v1/me/work/link')

  const submit = () => {
    if (!connector) return setError('Choose a demo payroll connector or Open Banking.')
    if (!consent) return setError('Please confirm this simulated connection.')
    setError(null)
    m.run(
      { connector, consent: true },
      {
        onSuccess: (r) => {
          toast(r.message)
          router.back()
        },
        onError: (e) => setError(errorMessage(e)),
      },
    )
  }

  return (
    <Screen testID="link-work-screen" padTop={false}>
      <T v="title">Connect work or your paycheck</T>
      <T v="muted">
        This is a simulated demo connection. Kalo does not collect payroll passwords or bank logins. Verified hours stay with Kalo; lenders never see your
        employer.
      </T>
      <View style={{ gap: S.sm }} accessibilityRole="radiogroup">
        {CONNECTORS.map((c) => (
          <Chip
            key={c}
            testID={`work-connector-${c}`}
            label={WORK_CONNECTOR_LABEL[c]}
            sub={c === 'open_banking' ? 'Demo paycheck / Open Banking link' : 'Demo payroll connector'}
            selected={connector === c}
            onPress={() => (setConnector(c), setError(null))}
          />
        ))}
      </View>
      <Glass>
        <T v="small">
          After linking, this prototype records simulated shifts. Pay unlocks only after you punch in and out. Tips and bonuses that are not in punch data
          arrive in the next regular paycheck.
        </T>
      </Glass>
      <Glass testID="link-work-employer">
        <T v="h3">An employer perk</T>
        <T v="small">
          Workplaces can offer Kalo as a staff perk. Earned wages unlock after a punch-verified shift. Repayment comes off the final paycheck. The employer may
          pay a perk fee.
        </T>
      </Glass>
      <Checkbox testID="work-consent" label="I understand this is a simulated work connection for the prototype." value={consent} onChange={setConsent} />
      {error ? (
        <Notice testID="work-error" tone="bad">
          {error}
        </Notice>
      ) : null}
      <Button testID="work-submit" label="Link work" icon="arrowRight" loading={m.isPending} onPress={submit} />
    </Screen>
  )
}
