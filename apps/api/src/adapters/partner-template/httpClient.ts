import { ProviderRejectedError, ProviderUnavailableError } from '../../domain/ports/errors'

/**
 * A small, production-shaped HTTP client for a partner REST API. It is fully
 * implemented so an integrator only has to map endpoints and payloads.
 *
 *  - Sends the operation's idempotency key on every mutating call
 *    (most BaaS/PSP APIs accept an `Idempotency-Key` header; rename if needed).
 *  - Times out (Workers have no default fetch timeout).
 *  - Maps HTTP status codes onto the port error taxonomy:
 *      408/425/429/5xx/network -> ProviderUnavailableError (outbox retries)
 *      other 4xx               -> ProviderRejectedError (no retry)
 *  - Never logs request bodies or credentials.
 */
export interface PartnerHttpConfig {
  baseUrl: string
  apiKey: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export class PartnerHttpClient {
  constructor(private readonly config: PartnerHttpConfig) {}

  async request<T>(method: 'GET' | 'POST' | 'PATCH', path: string, options: { body?: unknown; idempotencyKey?: string } = {}): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs ?? 10_000)
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.config.apiKey}`,
      accept: 'application/json',
    }
    if (options.body !== undefined) headers['content-type'] = 'application/json'
    if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey
    let res: Response
    try {
      res = await (this.config.fetchImpl ?? fetch)(new URL(path, this.config.baseUrl).toString(), {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      })
    } catch (err) {
      throw new ProviderUnavailableError(`Partner request failed: ${err instanceof Error ? err.name : 'network error'}`)
    } finally {
      clearTimeout(timer)
    }
    if (res.status === 408 || res.status === 425 || res.status === 429 || res.status >= 500)
      throw new ProviderUnavailableError(`Partner responded ${res.status}.`)
    if (!res.ok) throw new ProviderRejectedError(`Partner rejected the request (${res.status}).`, `http_${res.status}`)
    return (await res.json()) as T
  }
}
