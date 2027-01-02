import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import i18next from 'i18next'
import { LANGUAGES, matchLanguage } from '../src/i18n/languages.ts'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/i18n/locales')
const load = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'))

const en = load('en.json')
const fr = load('fr.json')
const zh = load('zh-Hans.json')

const placeholders = (s) => (s.match(/\{\{[^}]+\}\}/g) ?? []).sort().join(',')

describe('locale files', () => {
  it('ships English, French and Simplified Chinese', () => {
    assert.deepEqual(
      LANGUAGES.map((l) => l.code),
      ['en', 'fr', 'zh-Hans'],
    )
    assert.deepEqual(
      LANGUAGES.map((l) => l.nativeName),
      ['English', 'Français', '中文'],
    )
  })

  it('has the same keys in every language', () => {
    const keys = Object.keys(en).sort()
    assert.ok(keys.length > 500)
    assert.deepEqual(Object.keys(fr).sort(), keys)
    assert.deepEqual(Object.keys(zh).sort(), keys)
  })

  it('keeps English values equal to their keys and preserves placeholders', () => {
    for (const [key, value] of Object.entries(en)) assert.equal(value, key)
    for (const dict of [fr, zh]) {
      for (const [key, value] of Object.entries(dict)) {
        assert.ok(value.length > 0)
        assert.equal(placeholders(value), placeholders(key))
      }
    }
  })

  it('keeps the prototype banner wording that the web export checks', () => {
    assert.match(
      en['Prototype — test money only. Kalo Capital is not authorised by the FCA; no real money or credit is offered.'],
      /Kalo Capital is not authorised by the FCA/,
    )
  })
})

describe('language matching and switching', () => {
  it('maps device languages and falls back for Traditional Chinese', () => {
    assert.equal(matchLanguage('fr-CA'), 'fr')
    assert.equal(matchLanguage('zh-CN'), 'zh-Hans')
    assert.equal(matchLanguage('zh-Hans'), 'zh-Hans')
    assert.equal(matchLanguage('zh-TW'), null)
    assert.equal(matchLanguage('de-DE'), null)
  })

  it('switches language immediately', async () => {
    const i18n = i18next.createInstance()
    await i18n.init({
      lng: 'en',
      fallbackLng: 'en',
      keySeparator: false,
      nsSeparator: false,
      resources: {
        en: { translation: en },
        fr: { translation: fr },
        'zh-Hans': { translation: zh },
      },
      interpolation: { escapeValue: false },
    })
    assert.equal(i18n.t('Language'), 'Language')
    await i18n.changeLanguage('fr')
    assert.equal(i18n.t('Language'), 'Langue')
    await i18n.changeLanguage('zh-Hans')
    assert.equal(i18n.t('Language'), '语言')
    await i18n.changeLanguage('en')
    assert.equal(i18n.t('Language'), 'Language')
  })
})
