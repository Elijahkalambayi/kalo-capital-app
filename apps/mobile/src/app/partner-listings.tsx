import {
  MARKETPLACE_BADGES,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CATEGORY_LABEL,
  marketplaceCostLabel,
  partnerUnlockBody,
  marketplaceListingBody,
  type MarketplaceBadge,
  type MarketplaceCategory,
  type MarketplaceListingStatus,
  type MarketplacePartnerDTO,
  type MarketplaceProductDTO,
} from '@kalo/shared'
import { useState } from 'react'
import { View } from 'react-native'
import { Header } from '@/components/Header'
import { PartnerLogo } from '@/components/PartnerLogo'
import { T } from '@/components/Text'
import { Button, Chip, Field, Glass, Notice, Row, Screen, Tag } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { gbp } from '@/lib/format'
import { validate } from '@/lib/forms'
import { queryClient } from '@/lib/queryClient'
import { qk } from '@/lib/queries'
import { S } from '@/theme/tokens'

const DEMO_CODES = ['DEMO-INVEST', 'DEMO-NEST', 'DEMO-COVER', 'DEMO-SHIELD']

export default function PartnerListings() {
  const [code, setCode] = useState('DEMO-INVEST')
  const [partner, setPartner] = useState<MarketplacePartnerDTO | null>(null)
  const [products, setProducts] = useState<MarketplaceProductDTO[]>([])
  const [editing, setEditing] = useState<MarketplaceProductDTO | 'new' | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const unlock = async () => {
    const v = validate(partnerUnlockBody, { code })
    if (!v.ok) return setFormError(v.fields.code ?? 'Enter the demo partner code.')
    setBusy(true)
    setFormError(null)
    try {
      const res = await api<{ partner: MarketplacePartnerDTO; products: MarketplaceProductDTO[] }>('POST', '/v1/me/partner/unlock', { body: v.data })
      setPartner(res.partner)
      setProducts(res.products)
      setCode(res.partner.demoCodeHint)
    } catch (e) {
      setFormError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title="Partner listings" close />
      <Screen testID="partner-listings" padTop={false}>
        <Notice>Demo partner desk. Use a made-up partner code. Listings must stay in plain English, with no real brand names.</Notice>
        {!partner ? (
          <Glass>
            <T v="h3">Open a partner desk</T>
            <T v="small">Demo codes: {DEMO_CODES.join(', ')}</T>
            <Field testID="partner-code" label="Partner code" value={code} onChangeText={setCode} autoCapitalize="characters" error={formError ?? undefined} />
            <Button testID="partner-unlock" label="Open desk" loading={busy} onPress={() => void unlock()} />
          </Glass>
        ) : editing ? (
          <Editor
            partner={partner}
            code={code}
            product={editing === 'new' ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={(next) => {
              setProducts(next)
              setEditing(null)
              void queryClient.invalidateQueries({ queryKey: qk.marketplace })
            }}
          />
        ) : (
          <>
            <Glass>
              <Row>
                <PartnerLogo initials={partner.logoInitials} />
                <View style={{ flex: 1 }}>
                  <T v="h3">{partner.name}</T>
                  <T v="small">Demo partner · {partner.demoCodeHint}</T>
                </View>
              </Row>
              <Button testID="partner-new" label="Add a listing" onPress={() => setEditing('new')} />
              <Button variant="ghost" label="Use another code" onPress={() => (setPartner(null), setProducts([]))} />
            </Glass>
            {products.map((p) => (
              <Glass key={p.id} testID={`partner-listing-${p.id}`}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="h3" style={{ flex: 1 }}>
                    {p.name}
                  </T>
                  <Tag>{p.status === 'published' ? 'Live' : 'Draft'}</Tag>
                </Row>
                <T v="small">
                  {MARKETPLACE_CATEGORY_LABEL[p.category]} · {p.costLabel}
                </T>
                <Button testID={`partner-edit-${p.id}`} small variant="ghost" label="Edit listing" onPress={() => setEditing(p)} />
              </Glass>
            ))}
          </>
        )}
      </Screen>
    </View>
  )
}

function Editor({
  partner,
  code,
  product,
  onCancel,
  onSaved,
}: {
  partner: MarketplacePartnerDTO
  code: string
  product: MarketplaceProductDTO | null
  onCancel: () => void
  onSaved: (products: MarketplaceProductDTO[]) => void
}) {
  const [name, setName] = useState(product?.name ?? '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [category, setCategory] = useState<MarketplaceCategory>(product?.category ?? 'investment')
  const [minPounds, setMinPounds] = useState(product ? (product.minAmount / 100).toFixed(2) : '1.00')
  const [feeFlatPounds, setFeeFlatPounds] = useState(product ? (product.feeFlat / 100).toFixed(2) : '0.00')
  const [feeBps, setFeeBps] = useState(String(product?.feeBps ?? 0))
  const [terms, setTerms] = useState((product?.keyTerms ?? ['Demo listing only.']).join('\n'))
  const [badge, setBadge] = useState<MarketplaceBadge>(product?.badge ?? 'Partner')
  const [note, setNote] = useState(product?.illustrativeNote ?? '')
  const [status, setStatus] = useState<MarketplaceListingStatus>(product?.status ?? 'published')
  const [err, setErr] = useState<Record<string, string>>({})
  const [form, setForm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    const minAmount = Math.round(Number(minPounds) * 100)
    const feeFlat = Math.round(Number(feeFlatPounds) * 100)
    const bps = Number(feeBps)
    const keyTerms = terms
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean)
    const body = {
      name,
      description,
      category,
      minAmount,
      feeBps: bps,
      feeFlat,
      costLabel: marketplaceCostLabel(minAmount, bps, feeFlat),
      keyTerms,
      badge,
      illustrativeNote: note,
      status,
    }
    const v = validate(marketplaceListingBody, body)
    if (!v.ok) return setErr(v.fields)
    setBusy(true)
    setForm(null)
    try {
      if (product) {
        await api('PATCH', `/v1/me/partner/listings/${product.id}`, { body: v.data, headers: { 'X-Partner-Code': code } })
      } else {
        await api('POST', '/v1/me/partner/listings', { body: v.data, headers: { 'X-Partner-Code': code } })
      }
      const list = await api<{ products: MarketplaceProductDTO[] }>('GET', '/v1/me/partner/listings', { headers: { 'X-Partner-Code': code } })
      onSaved(list.products)
    } catch (e) {
      setForm(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Glass testID="partner-editor">
      <T v="h3">{product ? 'Edit listing' : 'New listing'}</T>
      <T v="small">{partner.name}</T>
      <Field testID="partner-name" label="Product name" value={name} onChangeText={setName} error={err.name} />
      <Field testID="partner-description" label="Short description" value={description} onChangeText={setDescription} error={err.description} />
      <T v="label">Category</T>
      <Row gap={S.sm} style={{ flexWrap: 'wrap' }}>
        {MARKETPLACE_CATEGORIES.map((key) => (
          <Chip key={key} testID={`partner-cat-${key}`} label={MARKETPLACE_CATEGORY_LABEL[key]} selected={category === key} onPress={() => setCategory(key)} />
        ))}
      </Row>
      <Field testID="partner-min" label="Minimum (£)" value={minPounds} onChangeText={setMinPounds} keyboardType="decimal-pad" error={err.minAmount} />
      <Field
        testID="partner-fee-flat"
        label="Flat fee (£)"
        value={feeFlatPounds}
        onChangeText={setFeeFlatPounds}
        keyboardType="decimal-pad"
        error={err.feeFlat}
      />
      <Field
        testID="partner-fee-bps"
        label="Fee (basis points)"
        value={feeBps}
        onChangeText={setFeeBps}
        keyboardType="number-pad"
        hint="50 = 0.5%"
        error={err.feeBps}
      />
      <Field testID="partner-terms" label="Key terms (one per line)" value={terms} onChangeText={setTerms} error={err.keyTerms} />
      <T v="label">Label</T>
      <Row gap={S.sm}>
        {MARKETPLACE_BADGES.map((b) => (
          <Chip key={b} testID={`partner-badge-${b}`} label={b} selected={badge === b} onPress={() => setBadge(b)} />
        ))}
      </Row>
      {category === 'investment' ? (
        <Field
          testID="partner-note"
          label="Illustrative note (optional)"
          value={note}
          onChangeText={setNote}
          hint="Must say illustrative only. Never promise a return."
        />
      ) : null}
      <Row gap={S.sm}>
        <Chip testID="partner-status-published" label="Show in marketplace" selected={status === 'published'} onPress={() => setStatus('published')} />
        <Chip testID="partner-status-draft" label="Keep as draft" selected={status === 'draft'} onPress={() => setStatus('draft')} />
      </Row>
      <T v="fine">
        Cost line will read{' '}
        {marketplaceCostLabel(Math.round(Number(minPounds || '0') * 100) || 100, Number(feeBps) || 0, Math.round(Number(feeFlatPounds || '0') * 100))}. Wallet
        amounts stay in pence on the server. Example minimum {gbp(100)}.
      </T>
      {form ? <Notice tone="bad">{form}</Notice> : null}
      <Button testID="partner-save" label="Save listing" loading={busy} onPress={() => void save()} />
      <Button variant="ghost" label="Cancel" onPress={onCancel} />
    </Glass>
  )
}
