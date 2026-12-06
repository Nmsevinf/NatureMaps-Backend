import type { Request, Response } from 'express'
import * as auth from '../services/auth.js'
import * as education from '../services/education.js'
import * as educationTest from '../services/educationTest.js'
import { CatalogError } from '../services/catalogError.js'
import { handle, sendError } from './params.js'

// Gestión de clases del profesor: panel, clases, alumnos y resultados del test final.

function teacherId(res: Response): number {
  return (res.locals.user as auth.AccountView).id
}

function param(value: unknown): string {
  return typeof value === 'string' ? value : ''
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

/** GET /classes/dashboard — KPIs y nota media por clase. */
export const classesDashboard = handle(async (_req: Request, res: Response) => {
  try { res.json(await education.dashboard(teacherId(res))) } catch (error) { sendError(res, error) }
})

/** PATCH /classes/:code — { name?, course?, routeId?, code?, regenerateCode? } */
export const classUpdate = handle(async (req: Request, res: Response) => {
  try { res.json(await education.updateClass(teacherId(res), param(req.params.code), body(req))) } catch (error) { sendError(res, error) }
})

/** GET /classes/:code/results — resultados agregados del test final de la clase. */
export const classResultsGet = handle(async (req: Request, res: Response) => {
  try { res.json(await education.classResults(teacherId(res), param(req.params.code))) } catch (error) { sendError(res, error) }
})

/** GET /classes/:code/students — alumnos con su resultado (solo lo ve el profesor). */
export const classStudentsList = handle(async (req: Request, res: Response) => {
  try { res.json(await education.listStudentsWithResults(teacherId(res), param(req.params.code))) } catch (error) { sendError(res, error) }
})

/** POST /classes/:code/students/bulk — { text } con un alumno por línea. */
export const classStudentsBulk = handle(async (req: Request, res: Response) => {
  try { res.status(201).json(await education.addStudentsFromText(teacherId(res), param(req.params.code), body(req))) } catch (error) { sendError(res, error) }
})

/** DELETE /classes/:code/students/:id */
export const classStudentRemove = handle(async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id < 1) throw new CatalogError(400, 'El identificador del alumno no es válido')
    await education.removeStudent(teacherId(res), param(req.params.code), id)
    res.status(204).end()
  } catch (error) { sendError(res, error) }
})

/** POST /classes/:code/students — { firstName, lastName, email } */
export const classStudentAdd = handle(async (req: Request, res: Response) => {
  try {
    res.status(201).json(await auth.addStudent(teacherId(res), req.params.code, body(req)))
  } catch (error) { sendError(res, error) }
})

/** GET /classes/:code/test — preguntas candidatas del nivel de la clase, con las elegidas marcadas. */
export const classTestGet = handle(async (req: Request, res: Response) => {
  try { res.json(await educationTest.getTestConfig(teacherId(res), param(req.params.code), educationTest.levelParam(req.query.level))) } catch (error) { sendError(res, error) }
})

/** PUT /classes/:code/test — { questionIds, publish? }: guarda el orden y publica o despublica. */
export const classTestSave = handle(async (req: Request, res: Response) => {
  try { res.json(await educationTest.saveTest(teacherId(res), param(req.params.code), body(req))) } catch (error) { sendError(res, error) }
})

/** POST /classes/:code/questions — pregunta propia (verdadero/falso u opción múltiple). */
export const classQuestionCreate = handle(async (req: Request, res: Response) => {
  try { res.status(201).json(await educationTest.createOwnQuestion(teacherId(res), param(req.params.code), body(req))) } catch (error) { sendError(res, error) }
})
