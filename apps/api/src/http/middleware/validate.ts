import type { Context } from 'hono'
import type { z } from 'zod'
import type { AppEnv } from '../../env'
import { AppError } from '../errors'

/** Parses and validates a JSON body, returning field-level messages on failure. */
export async function parseBody<S extends z.ZodType>(c: Context<AppEnv>, schema: S): Promise<z.infer<S>> {
  const type = c.req.header('Content-Type') ?? ''
  let raw: unknown = {}
  const text = await c.req.text()
  if (text.length > 0) {
    if (!type.toLowerCase().includes('application/json')) throw new AppError('validation_failed', 'Send JSON with Content-Type: application/json.')
    try {
      raw = JSON.parse(text)
    } catch {
      throw new AppError('validation_failed', 'The request body is not valid JSON.')
    }
  }
  const parsed = schema.safeParse(raw)
  if (parsed.success) return parsed.data
  const fields: Record<string, string> = {}
  for (const issue of parsed.error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_'
    fields[key] ??= issue.message
  }
  const first = parsed.error.issues[0]?.message ?? 'Invalid request.'
  throw new AppError('validation_failed', first, { fields })
}
