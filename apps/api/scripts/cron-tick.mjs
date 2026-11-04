#!/usr/bin/env node
// Local stand-in for the Workers cron trigger (`* * * * *`). `wrangler dev --test-scheduled`
// exposes /__scheduled; we hit it every 15s so outbox retries and stuck-payment polling run locally.
const BASE = process.env.API_URL ?? 'http://127.0.0.1:8787'
const EVERY = Number(process.env.CRON_EVERY_MS ?? 15000)
let warned = false
setInterval(async () => {
  try {
    await fetch(`${BASE}/__scheduled?cron=*+*+*+*+*`)
    warned = false
  } catch {
    if (!warned) console.log(`[cron] waiting for API at ${BASE}…`)
    warned = true
  }
}, EVERY)
console.log(`[cron] ticking ${BASE}/__scheduled every ${EVERY / 1000}s`)
