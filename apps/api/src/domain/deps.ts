import type { Env } from '../env'

/** Everything a domain service needs. `now` is injectable so tests control time. */
export interface Deps {
  db: D1Database
  env: Env
  now: () => number
  /** Defer work past the response (ExecutionContext.waitUntil); runs inline if absent. */
  defer?: (promise: Promise<unknown>) => void
}

export function makeDeps(env: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): Deps {
  return { db: env.DB, env, now: () => Date.now(), defer: ctx ? (p) => ctx.waitUntil(p) : undefined }
}
