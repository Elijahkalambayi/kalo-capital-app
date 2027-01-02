import { loginBody } from '@kalo/shared'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { TermsLink } from '@/components/TermsBits'
import { Button, Field, Notice, Screen, type InputRef } from '@/components/ui'
import { serverErrors, validate } from '@/lib/forms'
import { useSession } from '@/lib/session'
import { S } from '@/theme/tokens'
import { tr, useLanguage } from '@/i18n'

export default function Login() {
  useLanguage()
  const { login } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [form, setForm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pw = useRef<InputRef>(null)

  const submit = async () => {
    setForm(null)
    const v = validate(loginBody, { email, password })
    if (!v.ok) return setFields(v.fields)
    setFields({})
    setBusy(true)
    try {
      await login(v.data)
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
      <Header title={tr('Log in')} />
      <Screen testID="login" padTop={false}>
        <View style={{ gap: S.sm }}>
          <T v="title">{tr('Welcome back')}</T>
          <T v="muted">{tr('Log in to your Kalo demo. Test money only.')}</T>
        </View>
        <Field
          testID="login-email"
          label={tr('Email')}
          value={email}
          onChangeText={setEmail}
          error={fields.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => pw.current?.focus()}
        />
        <Field
          ref={pw}
          testID="login-password"
          label={tr('Password')}
          value={password}
          onChangeText={setPassword}
          error={fields.password}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        {form ? (
          <Notice testID="login-error" tone="bad">
            {form}
          </Notice>
        ) : null}
        <Button testID="login-submit" label={tr('Log in')} icon="arrowRight" loading={busy} onPress={submit} />
        <Button label={tr('Try the demo')} variant="ghost" onPress={() => router.replace('/signup')} />
        <TermsLink testID="login-terms-link" />
      </Screen>
    </KeyboardAvoidingView>
  )
}
