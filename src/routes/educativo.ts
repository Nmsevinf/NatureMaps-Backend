import { Router } from 'express'
import { studentAnswerCheck, studentPlantAdd, studentPlantsGet, studentResultGet, studentRouteGet, studentRouteReset, studentStopValidate, studentTestGet, studentTestSubmit } from '../controllers/educationController.js'
import { requireAuth, requireStudent } from '../middlewares/auth.js'

export const educativoRouter = Router()

educativoRouter.use(requireAuth, requireStudent)
educativoRouter.get('/test', studentTestGet)
educativoRouter.post('/test/check', studentAnswerCheck)
educativoRouter.post('/test/submit', studentTestSubmit)
educativoRouter.get('/test/result', studentResultGet)
educativoRouter.get('/ruta', studentRouteGet)
educativoRouter.delete('/ruta', studentRouteReset)
educativoRouter.post('/ruta/paradas/:position/validar', studentStopValidate)
educativoRouter.get('/plantas', studentPlantsGet)
educativoRouter.post('/plantas', studentPlantAdd)
