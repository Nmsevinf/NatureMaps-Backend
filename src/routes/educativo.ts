import { Router } from 'express'
import { studentAnswerCheck, studentResultGet, studentTestGet, studentTestSubmit } from '../controllers/educationController.js'
import { requireAuth, requireStudent } from '../middlewares/auth.js'

export const educativoRouter = Router()

educativoRouter.use(requireAuth, requireStudent)
educativoRouter.get('/test', studentTestGet)
educativoRouter.post('/test/check', studentAnswerCheck)
educativoRouter.post('/test/submit', studentTestSubmit)
educativoRouter.get('/test/result', studentResultGet)
