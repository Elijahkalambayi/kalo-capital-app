import { makeDeps } from './domain/deps'
import { dispatchDue, pollStuckPayments } from './domain/outbox/dispatcher'
import { reconcile } from './domain/reconciliation/reconcile'
import type { Env } from './env'
import { moneyProviderMode } from './env'
import { createApp } from './http/app'

const app = createApp()

/** Cron (every minute): drain the outbox, resolve stuck payments; hourly: reconcile and clean up. */
export async function runScheduled(env: Env, scheduledTime: number, ctx?: ExecutionContext) {
  const deps = makeDeps(env, ctx)
  const log = (msg: string, extra: Record<string, unknown>) => console.log(JSON.stringify({ level: 'info', msg, ...extra }))
  const dispatched = await dispatchDue(deps, 100)
  const polled = await pollStuckPayments(deps)
  log('cron_outbox', { dispatched, polled })
  if (new Date(scheduledTime).getUTCMinutes() === 0) {
    const report = await reconcile(deps, moneyProviderMode(env), 'cron')
    log('cron_reconciliation', { runId: report.runId, status: report.status, discrepancies: report.discrepancies.length })
    const now = deps.now()
    await env.DB.batch([
      env.DB.prepare('DELETE FROM idempotency_keys WHERE created_at < ?').bind(now - 7 * 86_400_000),
      env.DB.prepare('DELETE FROM refresh_tokens WHERE expires_at < ?').bind(now - 86_400_000),
      env.DB.prepare("DELETE FROM outbox WHERE status = 'done' AND updated_at < ?").bind(now - 7 * 86_400_000),
    ])
  }
}

export default {
  fetch: app.fetch,
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduled(env, controller.scheduledTime, ctx))
  },
} satisfies ExportedHandler<Env>
