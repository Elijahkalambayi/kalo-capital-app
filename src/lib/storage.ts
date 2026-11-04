import type { Account, UserData } from './types'
import { freshData } from './engine'

/**
 * Demo persistence: everything lives in this browser's localStorage.
 * Passwords are salted + SHA-256 hashed so they are not stored in plain text,
 * but this is NOT production authentication (see README → Production).
 */
const K_ACCOUNTS = 'kalo.demo.accounts.v1'
const K_SESSION = 'kalo.demo.session.v1'
const kData = (id: string) => `kalo.demo.user.${id}.v1`

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function write(key: string, v: unknown) {
  localStorage.setItem(key, JSON.stringify(v))
}

export function listAccounts(): Account[] {
  return read<Account[]>(K_ACCOUNTS, [])
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}
function randomHex(n = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function validatePassword(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.'
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'Include at least one letter and one number.'
  return null
}

export async function signUp(emailRaw: string, password: string): Promise<{ ok: true; account: Account } | { ok: false; error: string; field?: string }> {
  const email = emailRaw.trim().toLowerCase()
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Enter a valid email address.', field: 'email' }
  const pwErr = validatePassword(password)
  if (pwErr) return { ok: false, error: pwErr, field: 'password' }
  const accounts = listAccounts()
  if (accounts.some((a) => a.email === email)) return { ok: false, error: 'An account with this email already exists on this device. Log in instead.', field: 'email' }
  const salt = randomHex()
  const account: Account = { id: randomHex(8), email, salt, hash: await sha256(salt + password), createdAt: Date.now() }
  write(K_ACCOUNTS, [...accounts, account])
  write(kData(account.id), freshData())
  write(K_SESSION, account.id)
  return { ok: true, account }
}

export async function logIn(emailRaw: string, password: string): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const email = emailRaw.trim().toLowerCase()
  const acc = listAccounts().find((a) => a.email === email)
  if (!acc || (await sha256(acc.salt + password)) !== acc.hash) return { ok: false, error: 'Email or password is incorrect.' }
  write(K_SESSION, acc.id)
  return { ok: true, account: acc }
}

export function logOut() {
  localStorage.removeItem(K_SESSION)
}

export function currentAccount(): Account | null {
  const id = read<string | null>(K_SESSION, null)
  return (id && listAccounts().find((a) => a.id === id)) || null
}

export function loadData(id: string): UserData {
  const d = read<UserData | null>(kData(id), null)
  if (!d || d.version !== 1) return freshData()
  return { ...freshData(), ...d, settings: { ...freshData().settings, ...(d.settings || {}) } }
}

export function saveData(id: string, d: UserData) {
  write(kData(id), d)
}

export function resetAccountData(id: string): UserData {
  const d = freshData()
  saveData(id, d)
  return d
}

export function deleteAccount(id: string) {
  write(K_ACCOUNTS, listAccounts().filter((a) => a.id !== id))
  localStorage.removeItem(kData(id))
  logOut()
}

export function wipeAllDemoData() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith('kalo.demo.'))
    .forEach((k) => localStorage.removeItem(k))
}
