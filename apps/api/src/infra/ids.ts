/** Prefixed, random, URL-safe identifiers, e.g. `pay_2f0c…`. */
export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`
}
