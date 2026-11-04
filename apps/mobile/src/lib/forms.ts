import type { ZodType } from 'zod'
import { ApiError } from './api'

/** Validate with a shared schema, returning the first message per field. */
export function validate<T>(schema: ZodType<T>, value: unknown): { ok: true; data: T } | { ok: false; fields: Record<string, string> } {
  const r = schema.safeParse(value)
  if (r.success) return { ok: true, data: r.data }
  const fields: Record<string, string> = {}
  for (const issue of r.error.issues) {
    const k = String(issue.path[0] ?? '_')
    if (!fields[k]) fields[k] = issue.message
  }
  return { ok: false, fields }
}

/** Field-level errors from a server 400, plus a form-level message for everything else. */
export function serverErrors(e: unknown): { fields: Record<string, string>; form: string | null } {
  if (e instanceof ApiError) {
    if (e.code === 'validation_failed' && Object.keys(e.fields).length) return { fields: e.fields, form: null }
    return { fields: {}, form: e.message }
  }
  return { fields: {}, form: 'Something went wrong. Please try again.' }
}
