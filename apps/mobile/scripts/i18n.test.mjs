import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import i18next from 'i18next'
import { LANGUAGES, matchLanguage, searchLanguages } from '../src/i18n/languages.ts'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/i18n/locales')
const load = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'))
const en = load('en.json')
const placeholders = (s) => (s.match(/\{\{[^}]+\}\}/g) ?? []).sort().join(',')

describe('locale files', () => {
  it('includes Lingala and the requested languages', () => {
    const codes = LANGUAGES.map((l) => l.code)
    for (const code of ['en', 'fr', 'zh-Hans', 'zh-Hant', 'es', 'pt-BR', 'ln', 'lua', 'sw', 'yo', 'ig']) {
      assert.ok(codes.includes(code), code)
    }
    assert.equal(new Set(codes).size, codes.length)
  })

  it('has the same keys in every language', () => {
    const keys = Object.keys(en).sort()
    assert.ok(keys.length > 500)
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'))
    assert.equal(files.length, LANGUAGES.length)
    for (const file of files) {
      const dict = load(file)
      assert.deepEqual(Object.keys(dict).sort(), keys, file)
    }
  })

  it('keeps English values equal to their keys and preserves placeholders', () => {
    for (const [key, value] of Object.entries(en)) assert.equal(value, key)
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      const dict = load(file)
      for (const [key, value] of Object.entries(dict)) {
        assert.ok(String(value).length > 0, `${file} ${key}`)
        assert.equal(placeholders(String(value)), placeholders(key), `${file}: ${key}`)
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
  it('maps device languages, including Traditional Chinese', () => {
    assert.equal(matchLanguage('fr-CA'), 'fr')
    assert.equal(matchLanguage('zh-CN'), 'zh-Hans')
    assert.equal(matchLanguage('zh-Hans'), 'zh-Hans')
    assert.equal(matchLanguage('zh-TW'), 'zh-Hant')
    assert.equal(matchLanguage('de-DE'), 'de')
    assert.equal(matchLanguage('ln-CD'), 'ln')
    assert.equal(matchLanguage('lua-CD'), 'lua')
  })

  it('finds Lingala when searching Congo', () => {
    const hits = searchLanguages('Congo')
    assert.ok(hits.includes('ln'))
    assert.ok(hits.includes('fr'))
    assert.ok(searchLanguages('DRC').includes('ln'))
    assert.ok(searchLanguages('Nigeria').includes('yo'))
    assert.ok(searchLanguages('Nigeria').includes('ig'))
    assert.ok(searchLanguages('Yoruba').includes('yo'))
    assert.ok(searchLanguages('Igbo').includes('ig'))
    for (const q of ['Congo', 'DRC', 'Kasai', 'Tshiluba', 'Ciluba', 'Luba']) {
      assert.ok(searchLanguages(q).includes('lua'), q)
    }
    assert.ok(searchLanguages('Lingála').includes('ln'))
    assert.ok(searchLanguages('français').includes('fr'))
  })

  it('switches language immediately', async () => {
    const fr = load('fr.json')
    const zh = load('zh-Hans.json')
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
