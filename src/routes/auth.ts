import { Router } from 'express'
import { currentUser, loginAccount, loginStudent, logout, registerAccount, updateCurrentUser } from '../controllers/authController.js'
import { requireAuth } from '../middlewares/auth.js'
import { rateLimit } from '../middlewares/rateLimit.js'

export const authRouter = Router()

// Límites por IP contra pruebas masivas de contraseñas o de códigos de clase, uno por
// ruta. El de alumnos es más alto: una clase entera entra a la vez desde la misma IP
// (la red del colegio sale por una sola dirección).
authRouter.post('/registro', rateLimit({ max: 10, windowMs: 60_000 }), registerAccount)
authRouter.post('/login', rateLimit({ max: 20, windowMs: 60_000 }), loginAccount)
authRouter.post('/alumno', rateLimit({ max: 60, windowMs: 60_000 }), loginStudent)
authRouter.post('/logout', logout)
authRouter.get('/me', requireAuth, currentUser)
authRouter.patch('/me', requireAuth, rateLimit({ max: 60, windowMs: 60_000 }), updateCurrentUser)
