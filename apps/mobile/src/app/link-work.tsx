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
      <Header title="Link work" close />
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
    if (!connector) return setError('Choose a demo payroll or paycheck link.')
    if (!consent) return setError('Please confirm this demo connection.')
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
      <T v="title">Link your work</T>
      <T v="muted">This is a demo link. Kalo does not ask for payroll passwords or bank logins. Hours stay with Kalo. Lenders never see your employer.</T>
      <View style={{ gap: S.sm }} accessibilityRole="radiogroup">
        {CONNECTORS.map((c) => (
          <Chip
            key={c}
            testID={`work-connector-${c}`}
            label={WORK_CONNECTOR_LABEL[c]}
            sub={c === 'open_banking' ? 'Demo paycheck link' : 'Demo payroll link'}
            selected={connector === c}
            onPress={() => (setConnector(c), setError(null))}
          />
        ))}
      </View>
      <Glass>
        <T v="small">
          After linking, this demo records pretend shifts. Pay unlocks only after you finish a shift. Tips and bonuses that are not on the clock arrive in the
          next regular paycheck.
        </T>
      </Glass>
      <Glass testID="link-work-employer">
        <T v="h3">A workplace perk</T>
        <T v="small">
          Workplaces can offer Anytime Pay as a perk. Pay unlocks after a finished shift. What you take comes off payday. The employer may pay a perk fee.
        </T>
      </Glass>
      <Checkbox testID="work-consent" label="I understand this is a demo work link." value={consent} onChange={setConsent} />
      {error ? (
        <Notice testID="work-error" tone="bad">
          {error}
        </Notice>
      ) : null}
      <Button testID="work-submit" label="Link work" icon="arrowRight" loading={m.isPending} onPress={submit} />
    </Screen>
  )
}
