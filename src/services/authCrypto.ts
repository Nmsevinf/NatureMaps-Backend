import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

// Criptografía de la autenticación sin dependencias nuevas: scrypt de node:crypto para
// las contraseñas y un token firmado con HMAC-SHA256 (mismo formato que un JWT HS256)
// para la sesión, que viaja en una cookie httpOnly.

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>
const KEY_LENGTH = 64

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scryptAsync(password, salt, KEY_LENGTH)
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  // Sin hash guardado se calcula igualmente uno de relleno: la respuesta tarda lo mismo
  // exista o no el correo, para no delatar qué cuentas hay.
  const [scheme, saltText, hashText] = (stored ?? 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$').split('$')
  if (scheme !== 'scrypt' || saltText === undefined || hashText === undefined) return false
  const expected = Buffer.from(hashText, 'base64')
  const actual = await scryptAsync(password, Buffer.from(saltText, 'base64'), KEY_LENGTH)
  return stored !== null && expected.length === actual.length && timingSafeEqual(expected, actual)
}

// Alfabeto del código de clase: sin caracteres que se confunden al dictarlos (0/O, 1/I/L).
const CLASS_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function generateClassCode(length = 6): string {
  let code = ''
  for (let i = 0; i < length; i++) code += CLASS_CODE_ALPHABET[randomInt(CLASS_CODE_ALPHABET.length)]
  return code
}

export type SessionPayload =
  | { kind: 'user'; id: number; exp: number }
  | { kind: 'student'; id: number; exp: number }

export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

let devSecret: string | undefined

function secret(): string {
  const configured = process.env.AUTH_SECRET
  if (configured && configured.length >= 32) return configured
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Falta AUTH_SECRET (mínimo 32 caracteres) en el entorno de producción')
  }
  // En desarrollo basta un secreto por proceso: al reiniciar se cierran las sesiones,
  // igual que se vacía la base en memoria de `npm run dev:local`.
  if (!devSecret) {
    devSecret = randomBytes(32).toString('base64url')
    console.warn('AUTH_SECRET no está definido: se usa uno temporal y las sesiones caducan al reiniciar')
  }
  return devSecret
}

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url')
}

function sign(data: string): Buffer {
  return createHmac('sha256', secret()).update(data).digest()
}

export function createSessionToken(session: { kind: 'user' | 'student'; id: number }, now = Date.now()): string {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = base64url(JSON.stringify({ ...session, exp: Math.floor(now / 1000) + SESSION_MAX_AGE_SECONDS }))
  return `${header}.${payload}.${sign(`${header}.${payload}`).toString('base64url')}`
}

export function readSessionToken(token: string, now = Date.now()): SessionPayload | null {
  const [header, payload, signature] = token.split('.')
  if (!header || !payload || !signature) return null
  const expected = sign(`${header}.${payload}`)
  const actual = Buffer.from(signature, 'base64url')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<SessionPayload>
    if ((data.kind !== 'user' && data.kind !== 'student') || !Number.isSafeInteger(data.id) || typeof data.exp !== 'number') return null
    if (data.exp * 1000 <= now) return null
    return data as SessionPayload
  } catch {
    return null
  }
}
