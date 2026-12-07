import type { NextFunction, Request, Response } from 'express'
import { createSessionToken, readSessionToken, SESSION_MAX_AGE_SECONDS, type SessionPayload } from '../services/authCrypto.js'
import { sessionUser, type SessionUser } from '../services/auth.js'

// Sesión en una cookie httpOnly (el JavaScript del navegador no puede leerla).
// En local el frontend (localhost:5173) y la API (localhost:3000) son el mismo «site»,
// así que basta SameSite=Lax. Desplegados en dominios distintos (Vercel + otro host)
// la cookie necesita SameSite=None; Secure: se activa con NODE_ENV=production.
export const SESSION_COOKIE = 'nm_session'

function cookieAttributes(maxAge: number): string {
  const crossSite = process.env.NODE_ENV === 'production'
  return [`Path=/`, `Max-Age=${maxAge}`, 'HttpOnly', crossSite ? 'SameSite=None; Secure' : 'SameSite=Lax'].join('; ')
}

export function setSessionCookie(res: Response, session: { kind: 'user' | 'student'; id: number }) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${createSessionToken(session)}; ${cookieAttributes(SESSION_MAX_AGE_SECONDS)}`)
}

export function clearSessionCookie(res: Response) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${cookieAttributes(0)}`)
}

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

export function sessionFromRequest(req: Request): SessionPayload | null {
  const token = readCookie(req, SESSION_COOKIE)
  return token ? readSessionToken(token) : null
}

export interface AuthenticatedLocals {
  user: SessionUser
}

/** Exige sesión válida; deja el usuario en `res.locals.user`. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const session = sessionFromRequest(req)
  if (!session) {
    res.status(401).json({ error: 'Inicia sesión para continuar' })
    return
  }
  sessionUser(session)
    .then((user) => {
      if (!user) {
        clearSessionCookie(res)
        res.status(401).json({ error: 'La sesión ya no es válida, vuelve a iniciar sesión' })
        return
      }
      res.locals.user = user
      next()
    })
    .catch(next)
}

/** Va después de requireAuth: solo cuentas con la casilla «Soy profesor». */
export function requireTeacher(_req: Request, res: Response, next: NextFunction) {
  const user = res.locals.user as SessionUser | undefined
  if (user?.role !== 'profesor') {
    res.status(403).json({ error: 'Solo un profesor puede gestionar clases' })
    return
  }
  next()
}

/** Va después de requireAuth: solo alumnos (entran con código de clase y correo). */
export function requireStudent(_req: Request, res: Response, next: NextFunction) {
  const user = res.locals.user as SessionUser | undefined
  if (user?.role !== 'alumno') {
    res.status(403).json({ error: 'Solo un alumno puede hacer el test de su clase' })
    return
  }
  next()
}
