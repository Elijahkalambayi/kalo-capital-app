import { TERMS_EFFECTIVE_LABEL, TERMS_OPERATOR_LABEL, TERMS_SECTIONS, TERMS_SUMMARY, TERMS_VERSION } from '@kalo/shared'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { Header } from '@/components/Header'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Divider, Glass, Row, Screen, Tag, tap } from '@/components/ui'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'
import { tr, tx, txMonth } from '@/i18n'

export function TermsScreen({ onClose }: { onClose: () => void }) {
  const C = useColors()
  const [open, setOpen] = useState<Record<string, boolean>>({ prototype: true, 'anytime-pay': true, operator: true })

  return (
    <View style={{ flex: 1, backgroundColor: C.ink }}>
      <Header title={tr('Terms & Conditions')} close onBack={onClose} />
      <Screen testID="terms" padTop={false}>
        <View style={{ gap: S.sm }}>
          <T v="eyebrow">{tr('Kalō Capital')}</T>
          <T v="title">{tr('Terms & Conditions')}</T>
          <Row gap={S.sm} style={{ flexWrap: 'wrap' }}>
            <Tag>{tr('Version {{1}}', { '1': TERMS_VERSION })}</Tag>
            <Tag>{tr('Effective {{1}}', { '1': txMonth(TERMS_EFFECTIVE_LABEL) })}</Tag>
          </Row>
          <T v="muted">{tr('Plain everyday English. Tap a section to open or close it.')}</T>
          <T v="small" testID="terms-operator">
            {' '}
            {tr('Run by')} {TERMS_OPERATOR_LABEL}.
          </T>
        </View>

        <Glass testID="terms-summary">
          <T v="eyebrow">{tr('The short version')}</T>
          <T v="h3">{tr('Plain-English Summary')}</T>
          {TERMS_SUMMARY.map((line) => (
            <Row key={line} gap={S.sm} style={{ alignItems: 'flex-start' }}>
              <Icon name="check" size={16} color={C.accentHi} />
              <T v="muted" style={{ flex: 1, fontSize: 14 }}>
                {tx(line)}
              </T>
            </Row>
          ))}
        </Glass>

        {TERMS_SECTIONS.map((section) => {
          const expanded = !!open[section.id]
          return (
            <Glass key={section.id} testID={`terms-section-${section.id}`} pad={S.lg}>
              <Pressable
                testID={`terms-toggle-${section.id}`}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                accessibilityLabel={tx(section.title)}
                onPress={() => {
                  tap()
                  setOpen((current) => ({ ...current, [section.id]: !current[section.id] }))
                }}
                style={{ minHeight: 48, justifyContent: 'center' }}
              >
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="h3" style={{ flex: 1, paddingRight: S.sm }}>
                    {tx(section.title)}
                  </T>
                  <Icon name={expanded ? 'minus' : 'plus'} size={18} color={C.onDark2} />
                </Row>
              </Pressable>
              {expanded ? (
                <View style={{ gap: S.md }}>
                  <Divider />
                  {section.paragraphs.map((p) => (
                    <T key={p} v="muted" style={{ fontSize: 14 }}>
                      {tx(p)}
                    </T>
                  ))}
                </View>
              ) : null}
            </Glass>
          )
        })}
      </Screen>
    </View>
  )
}
