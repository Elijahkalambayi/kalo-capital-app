#!/usr/bin/env node
// Post-process `expo export -p web`: ensure SPA fallback + headers are present and the
// prototype banner shipped in the bundle. Fails the build if anything is missing.
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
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

// Home-screen / PWA tags. `web.output: "single"` ignores +html.tsx, so inject into the exported index.html.
for (const f of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'])
  if (!existsSync(join(dist, f))) copyFileSync(join(root, 'public', f), join(dist, f))
const headTags = [
  '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
  '<link rel="manifest" href="/manifest.webmanifest" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-title" content="Kalo" />',
  '<meta name="application-name" content="Kalo" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black" />',
]
const indexPath = join(dist, 'index.html')
let html = readFileSync(indexPath, 'utf8')
const missing = headTags.filter((t) => !html.includes(t))
if (missing.length) {
  html = html.replace('</head>', `${missing.join('')}</head>`)
  writeFileSync(indexPath, html)
}
for (const t of headTags) if (!readFileSync(indexPath, 'utf8').includes(t)) throw new Error(`index.html is missing ${t}`)
console.log(`postexport ok: ${dist} has _redirects, _headers, home-screen icons + manifest tags and the prototype banner`)
