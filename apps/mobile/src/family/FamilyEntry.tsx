import type { FamilyDTO } from '@kalo/shared'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Glass, Row } from '@/components/ui'
import { api } from '@/lib/api'
import { gbp } from '@/lib/format'
import { useSession } from '@/lib/session'
import { useColors } from '@/theme/ThemeProvider'
import { S, TAP } from '@/theme/tokens'
import { FAMILY_STRINGS as L } from './strings'

/** Home entry point for Family Pot, plus the member's "ready to use" banner. */
export function FamilyEntry() {
  const { status } = useSession()
  const C = useColors()
  const q = useQuery({
    queryKey: ['family'],
    queryFn: () => api<FamilyDTO>('GET', '/v1/me/family'),
    enabled: status === 'signedIn',
    refetchInterval: 5000,
  })
  const f = q.data
  const notice = f?.notices[0]
  const sub =
    !f || f.status === 'none'
      ? f && f.pendingInvites.length > 0
        ? 'You have a Family Pot invite waiting.'
        : L.entryBody
      : f.status === 'earner'
        ? f.pot.name + ' · ' + gbp(f.pot.balance, f.currency) + ' in the pot'
        : f.potName + ' · ' + gbp(f.availableToYou, f.currency) + ' available to you'
  return (
    <View style={{ gap: S.sm }}>
      {notice ? (
        <Pressable testID="home-family-ready" accessibilityRole="button" onPress={() => router.push('/family')} style={{ minHeight: TAP }}>
          <Glass style={{ borderColor: C.accent }}>
            <Row>
              <Icon name="bell" size={20} color={C.onDark} />
              <View style={{ flex: 1 }}>
                <T v="h3" testID="home-family-ready-text">
                  {notice.message}
                </T>
                <T v="small">Tap to open your family card. Test money only.</T>
              </View>
            </Row>
          </Glass>
        </Pressable>
      ) : null}
      <Pressable
        testID="home-family"
        accessibilityRole="button"
        accessibilityLabel={L.entryTitle}
        onPress={() => router.push('/family')}
        style={{ minHeight: TAP }}
      >
        <Glass>
          <Row>
            <Icon name="users" size={22} color={C.onDark} />
            <View style={{ flex: 1 }}>
              <T v="h3">{L.entryTitle}</T>
              <T v="small" testID="home-family-sub">
                {sub}
              </T>
            </View>
            <Icon name="arrowRight" size={18} color={C.onDark3} />
          </Row>
        </Glass>
      </Pressable>
    </View>
  )
}
