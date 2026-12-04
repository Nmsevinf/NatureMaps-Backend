import type { Request, Response } from 'express'
import { clearSessionCookie, setSessionCookie } from '../middlewares/auth.js'
import * as auth from '../services/auth.js'
import { handle, sendError } from './params.js'

function body(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null ? req.body as Record<string, unknown> : {}
}

/** POST /auth/registro — cuenta nueva (con la casilla «Soy profesor» opcional). Deja la sesión iniciada. */
export const registerAccount = handle(async (req: Request, res: Response) => {
  try {
    const user = await auth.register(body(req))
    setSessionCookie(res, user)
    res.status(201).json({ user })
  } catch (error) { sendError(res, error) }
})

/** POST /auth/login — correo + contraseña. */
export const loginAccount = handle(async (req: Request, res: Response) => {
  try {
    const user = await auth.login(body(req))
    setSessionCookie(res, user)
    res.json({ user })
  } catch (error) { sendError(res, error) }
})

/** POST /auth/alumno — código de clase + correo dado de alta por el profesor. */
export const loginStudent = handle(async (req: Request, res: Response) => {
  try {
    const user = await auth.studentLogin(body(req))
    setSessionCookie(res, user)
    res.json({ user })
  } catch (error) { sendError(res, error) }
})

/** GET /auth/me — usuario de la sesión actual (lo deja requireAuth). */
export function currentUser(_req: Request, res: Response) {
  res.json({ user: res.locals.user as auth.SessionUser })
}

/** PATCH /auth/me — guarda el modo elegido en la cuenta (los alumnos no tienen modo propio). */
export const updateCurrentUser = handle(async (req: Request, res: Response) => {
  try {
    const session = res.locals.user as auth.SessionUser
    if (session.kind !== 'user') {
      res.status(403).json({ error: 'Los alumnos no pueden cambiar de modo' })
      return
    }
    res.json({ user: await auth.updateMode(session.id, body(req)) })
  } catch (error) { sendError(res, error) }
})

/** POST /auth/logout — borra la cookie de sesión. */
export function logout(_req: Request, res: Response) {
  clearSessionCookie(res)
  res.status(204).end()
}
