import { signupBody } from '@kalo/shared'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { TermsLink } from '@/components/TermsBits'
import { Button, Checkbox, Field, Notice, Screen, type InputRef } from '@/components/ui'
import { serverErrors, validate } from '@/lib/forms'
import { useSession } from '@/lib/session'
import { S } from '@/theme/tokens'
import { tr, useLanguage } from '@/i18n'

export default function Signup() {
  useLanguage()
  const { signup } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [accept, setAccept] = useState(false)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [form, setForm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pw = useRef<InputRef>(null)

  const submit = async () => {
    setForm(null)
    const v = validate(signupBody, { email, password, acceptPrototypeTerms: accept, acceptTerms })
    if (!v.ok) return setFields(v.fields)
    setFields({})
    setBusy(true)
    try {
      await signup(v.data)
    } catch (e) {
      const s = serverErrors(e)
      setFields(s.fields)
      setForm(s.form)
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={tr('Create account')} />
      <Screen testID="signup" padTop={false}>
        <View style={{ gap: S.sm }}>
          <T v="title">{tr('Start with £100 of test money')}</T>
          <T v="muted">{tr('Takes under a minute. Use any email — nothing is sent to it. This is a demo.')}</T>
        </View>
        <Field
          testID="signup-email"
          label={tr('Email')}
          value={email}
          onChangeText={(t) => (setEmail(t), fields.email && setFields({ ...fields, email: '' }))}
          error={fields.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => pw.current?.focus()}
          placeholder={tr('you@example.com')}
        />
        <Field
          ref={pw}
          testID="signup-password"
          label={tr('Password')}
          value={password}
          onChangeText={(t) => (setPassword(t), fields.password && setFields({ ...fields, password: '' }))}
          error={fields.password}
          hint={tr('At least 10 characters. A short phrase works well.')}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Checkbox
          testID="signup-accept"
          label={tr('I understand this is a demo using test money only. Kalo Capital is not authorised by the FCA and no real money or credit is offered.')}
          value={accept}
          onChange={(v) => (setAccept(v), setFields({ ...fields, acceptPrototypeTerms: '' }))}
          error={fields.acceptPrototypeTerms}
        />
        <Checkbox
          testID="signup-accept-terms"
          label={tr("I've read and agree to Kalo Capital's Terms & Conditions")}
          value={acceptTerms}
          onChange={(v) => (setAcceptTerms(v), setFields({ ...fields, acceptTerms: '' }))}
          error={fields.acceptTerms}
        />
        <TermsLink testID="signup-terms-link" />
        {form ? (
          <Notice testID="signup-error" tone="bad">
            {form}
          </Notice>
        ) : null}
        <Button testID="signup-submit" label={tr('Create demo account')} icon="arrowRight" loading={busy} onPress={submit} />
        <Button label={tr('I already have an account')} variant="ghost" onPress={() => router.replace('/login')} />
      </Screen>
    </KeyboardAvoidingView>
  )
}
