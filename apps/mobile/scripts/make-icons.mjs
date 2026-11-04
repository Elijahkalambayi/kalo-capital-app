#!/usr/bin/env node
// Renders app icons / splash / favicon from the landing page mark (assets/brand-mark.svg).
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const svg = readFileSync(join(root, 'assets/brand-mark.svg'), 'utf8')
const glyph = svg.match(/<path[\s\S]*?\/>/g).join('')
const vb = '0 0 269 269'
const mk = ({ bg, fill = '#F5F5F2', rx = 0, scale = 1 }) => {
  const s = 269 * scale
  const o = (269 - s) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${bg ? `<rect width="269" height="269" rx="${rx}" fill="${bg}"/>` : ''}<g transform="translate(${o} ${o}) scale(${scale})">${glyph.replace(/fill="[^"]*"/g, `fill="${fill}"`)}</g></svg>`
}
const out = [
  ['icon.png', 1024, mk({ bg: '#0C0C0B' })],
  ['favicon.png', 48, mk({ bg: '#0C0C0B', rx: 59 })],
  ['splash-icon.png', 512, mk({ scale: 1.4 })],
  ['android-icon-foreground.png', 1024, mk({ scale: 0.72 })],
  ['android-icon-background.png', 1024, mk({ bg: '#0C0C0B', fill: 'transparent' })],
  ['android-icon-monochrome.png', 1024, mk({ scale: 0.72, fill: '#000000' })],
  // Web / PWA: solid brand background, no transparency (iOS fills transparent pixels with black).
  ['../../public/apple-touch-icon.png', 180, mk({ bg: '#0C0C0B', scale: 0.86 })],
  ['../../public/icon-192.png', 192, mk({ bg: '#0C0C0B', scale: 0.86 })],
  ['../../public/icon-512.png', 512, mk({ bg: '#0C0C0B', scale: 0.86 })],
]
const b = await chromium.launch()
for (const [name, size, s] of out) {
  const p = await b.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<html><body style="margin:0;background:transparent">${s.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
  const opaque = name.startsWith('../../public/')
  await p.screenshot({ path: join(root, 'assets/images', name), omitBackground: !opaque })
  await p.close()
  console.log('wrote', name)
}
await b.close()
