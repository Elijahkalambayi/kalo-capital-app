import { hmacSha256Hex, timingSafeEqual } from '../../infra/crypto'
import { WebhookVerificationError } from '../../domain/ports/errors'

/**
 * Sandbox webhook signing scheme (modelled on common PSP schemes):
 *   header  x-sandbox-signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, `${t}.${rawBody}`)>
 * Requests older or newer than the tolerance are rejected to stop replays.
 */
export const SANDBOX_SIGNATURE_HEADER = 'x-sandbox-signature'
export const SIGNATURE_TOLERANCE_SECONDS = 300

export async function signSandboxPayload(secret: string, rawBody: string, timestampSeconds: number): Promise<string> {
  const v1 = await hmacSha256Hex(secret, `${timestampSeconds}.${rawBody}`)
  return `t=${timestampSeconds},v1=${v1}`
}

export async function verifySandboxSignature(secret: string | undefined, header: string | null, rawBody: string, nowMs: number): Promise<void> {
  if (!secret) throw new WebhookVerificationError('Webhook secret is not configured.')
  if (!header) throw new WebhookVerificationError('Missing signature header.')
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const i = kv.indexOf('=')
      return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()]
    }),
  )
  const t = Number.parseInt(parts.t ?? '', 10)
  if (!Number.isFinite(t)) throw new WebhookVerificationError('Malformed signature header.')
  if (Math.abs(nowMs / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS) throw new WebhookVerificationError('Signature timestamp outside tolerance.')
  const expected = await hmacSha256Hex(secret, `${t}.${rawBody}`)
  if (!parts.v1 || !timingSafeEqual(expected, parts.v1)) throw new WebhookVerificationError('Signature mismatch.')
}
