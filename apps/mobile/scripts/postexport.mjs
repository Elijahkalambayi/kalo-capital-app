#!/usr/bin/env node
// Post-process `expo export -p web`: ensure SPA fallback + headers are present and the
// prototype banner shipped in the bundle. Fails the build if anything is missing.
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, process.argv[2] ?? 'dist')
for (const f of ['_redirects', '_headers']) if (!existsSync(join(dist, f))) copyFileSync(join(root, 'public', f), join(dist, f))
const redirects = readFileSync(join(dist, '_redirects'), 'utf8')
if (!redirects.includes('/* /index.html 200')) throw new Error('_redirects is missing the SPA fallback')
const js = join(dist, '_expo/static/js/web')
const banner = 'Kalo Capital is not authorised by the FCA; no real money or credit is offered.'
const found = readdirSync(js).some((f) => readFileSync(join(js, f), 'utf8').includes(banner))
if (!found) throw new Error('Prototype banner text not found in the web bundle')
console.log(`postexport ok: ${dist} has _redirects, _headers and the prototype banner`)
