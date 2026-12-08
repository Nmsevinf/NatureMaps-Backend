import type { Request, Response } from 'express'
import type { StudentView } from '../services/auth.js'
import * as educationRoute from '../services/educationRoute.js'
import * as educationTest from '../services/educationTest.js'
import { handle, sendError } from './params.js'

// Test final del alumno (modo educativo). Solo con sesión de alumno.

function student(res: Response): StudentView {
  return res.locals.user as StudentView
}

function body(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null ? req.body as Record<string, unknown> : {}
}

/** GET /educativo/test — el test de su clase (sin respuestas correctas) y su resultado si ya lo hizo. */
export const studentTestGet = handle(async (_req: Request, res: Response) => {
  try { res.json(await educationTest.getStudentTest(student(res))) } catch (error) { sendError(res, error) }
})

/** POST /educativo/test/check — { questionId, choice }: corrige una pregunta y da la explicación. */
export const studentAnswerCheck = handle(async (req: Request, res: Response) => {
  try { res.json(await educationTest.checkAnswer(student(res), body(req))) } catch (error) { sendError(res, error) }
})

/** POST /educativo/test/submit — { answers: [{ questionId, choice }], durationSeconds? } */
export const studentTestSubmit = handle(async (req: Request, res: Response) => {
  try { res.status(201).json(await educationTest.submitTest(student(res), body(req))) } catch (error) { sendError(res, error) }
})

/** GET /educativo/test/result — su último resultado (404 si aún no ha hecho el test). */
export const studentResultGet = handle(async (_req: Request, res: Response) => {
  try {
    const result = await educationTest.studentResult(student(res))
    if (!result) { res.status(404).json({ error: 'Aún no has hecho el test' }); return }
    res.json(result)
  } catch (error) { sendError(res, error) }
})

// Recorrido del alumno (ruta de su clase, paradas con pistas y plantas identificadas).
export const studentRouteGet = handle(async (_req: Request, res: Response) => {
  try { res.json(await educationRoute.getStudentRoute(student(res))) } catch (error) { sendError(res, error) }
})

/** POST /educativo/ruta/paradas/:position/validar — { method, latitude?, longitude?, scientificName?, answer?, result? } */
export const studentStopValidate = handle(async (req: Request, res: Response) => {
  try { res.json(await educationRoute.validateStop(student(res), req.params.position, body(req))) } catch (error) { sendError(res, error) }
})

/** DELETE /educativo/ruta — reinicia la ruta del alumno (para volver a probarla). */
export const studentRouteReset = handle(async (_req: Request, res: Response) => {
  try { res.json(await educationRoute.resetRoute(student(res))) } catch (error) { sendError(res, error) }
})

export const studentPlantsGet = handle(async (_req: Request, res: Response) => {
  try { res.json(await educationRoute.listPlants(student(res))) } catch (error) { sendError(res, error) }
})

/** POST /educativo/plantas — { scientificName, commonName?, method? }: planta identificada por libre. */
export const studentPlantAdd = handle(async (req: Request, res: Response) => {
  try { res.status(201).json(await educationRoute.addPlant(student(res), body(req))) } catch (error) { sendError(res, error) }
})
