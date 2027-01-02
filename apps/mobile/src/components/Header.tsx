import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { useColors } from '@/theme/ThemeProvider'
import { S, TAP } from '@/theme/tokens'
import { tr } from '@/i18n'
import { Icon } from './Icon'
import { T } from './Text'
import { tap } from './ui'

/** Back/close header for stack and modal screens. */
export function Header({ title, close, right, onBack }: { title?: string; close?: boolean; right?: ReactNode; onBack?: () => void }) {
  const C = useColors()
  const back = () => {
    tap()
    if (onBack) return onBack()
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: S.sm, gap: S.sm, backgroundColor: C.ink }}>
      <Pressable
        testID="header-back"
        accessibilityRole="button"
        accessibilityLabel={close ? tr(tr('Close')) : tr(tr('Back'))}
        onPress={back}
        style={{ width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center', borderRadius: TAP / 2 }}
      >
        <Icon name={close ? 'close' : 'arrowLeft'} size={22} color={C.onDark} />
      </Pressable>
      <T v="h3" style={{ flex: 1 }} numberOfLines={1}>
        {title ? tr(title) : ''}
      </T>
      <View style={{ minWidth: TAP, alignItems: 'flex-end' }}>{right}</View>
    </View>
  )
}
