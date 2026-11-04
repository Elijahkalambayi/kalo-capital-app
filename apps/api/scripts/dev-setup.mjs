#!/usr/bin/env node
// Creates apps/api/.dev.vars with fresh random secrets if it does not exist. Never prints secret values.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const target = join(root, '.dev.vars')
if (existsSync(target)) {
  console.log('apps/api/.dev.vars already exists; leaving it unchanged.')
  process.exit(0)
}
const rand = (n = 32) => randomBytes(n).toString('base64url')
const text = readFileSync(join(root, '.dev.vars.example'), 'utf8')
  .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${rand(48)}`)
  .replace(/^SANDBOX_WEBHOOK_SECRET=.*$/m, `SANDBOX_WEBHOOK_SECRET=${rand()}`)
  .replace(/^IP_HASH_SALT=.*$/m, `IP_HASH_SALT=${rand(16)}`)
  .replace(/^ADMIN_TOKEN=.*$/m, `ADMIN_TOKEN=${rand(32)}`)
writeFileSync(target, text, { mode: 0o600 })
console.log('Created apps/api/.dev.vars with random local secrets.')
