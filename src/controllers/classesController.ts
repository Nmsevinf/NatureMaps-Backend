import type { Request, Response } from 'express'
import * as auth from '../services/auth.js'
import { handle, sendError } from './params.js'

// Gestión de clases del profesor. Aún no tiene pantalla: la usará el panel del profesor.

function teacherId(res: Response): number {
  return (res.locals.user as auth.AccountView).id
}

function body(req: Request): Record<string, unknown> {
  return typeof req.body === 'object' && req.body !== null ? req.body as Record<string, unknown> : {}
}

/** GET /classes — clases del profesor con su número de alumnos. */
export const classesList = handle(async (_req: Request, res: Response) => {
  try { res.json(await auth.listClasses(teacherId(res))) } catch (error) { sendError(res, error) }
})

/** POST /classes — { name, code? }: sin `code` se genera uno de 6 caracteres. */
export const classCreate = handle(async (req: Request, res: Response) => {
  try { res.status(201).json(await auth.createClass(teacherId(res), body(req))) } catch (error) { sendError(res, error) }
})

/** GET /classes/:code/students */
export const classStudentsList = handle(async (req: Request, res: Response) => {
  try { res.json(await auth.listStudents(teacherId(res), req.params.code)) } catch (error) { sendError(res, error) }
})

/** POST /classes/:code/students — { firstName, lastName, email } */
export const classStudentAdd = handle(async (req: Request, res: Response) => {
  try {
    res.status(201).json(await auth.addStudent(teacherId(res), req.params.code, body(req)))
  } catch (error) { sendError(res, error) }
})
