import type { Request, Response } from 'express'
import type { StudentView } from '../services/auth.js'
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
