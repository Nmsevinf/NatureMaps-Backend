import { and, asc, eq, inArray } from 'drizzle-orm'
import { db } from '../db/index.js'
import { classes, classStudents, testAttempts } from '../db/schema.js'
import { CatalogError } from './catalogError.js'
import { addStudent, classByCode, classCode, courseOrNull, email, ownedClassId, routeIdOrNull, type ClassView, type StudentListItem } from './auth.js'
import { generateClassCode } from './authCrypto.js'

// Panel del profesor (modo educativo): editar la clase, altas masivas de alumnos y
// resultados del test final. Un profesor solo ve sus propias clases; el detalle por alumno
// es solo para él (los compañeros ven, como mucho, datos agregados).

/** Nota sobre 10 con un decimal. */
export function grade(correct: number, total: number): number {
  return Math.round((correct / total) * 100) / 10
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10
}

// --- Editar la clase -------------------------------------------------------------------

/** PATCH: cambia nombre, curso, ruta o código. `regenerateCode: true` genera uno nuevo. */
export async function updateClass(teacherId: number, code: string, body: Record<string, unknown>): Promise<ClassView> {
  const classId = await ownedClassId(teacherId, code)
  const changes: Partial<typeof classes.$inferInsert> = {}
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || body.name.trim().length === 0 || body.name.trim().length > 80) {
      throw new CatalogError(400, 'El nombre de la clase no es válido')
    }
    changes.name = body.name.trim().replace(/\s+/g, ' ')
  }
  if (body.course !== undefined) changes.course = courseOrNull(body.course)
  if (body.routeId !== undefined) changes.routeId = await routeIdOrNull(body.routeId)

  let newCode: string | null = null
  if (body.code !== undefined && body.code !== '') newCode = classCode(body.code)
  else if (body.regenerateCode === true) newCode = generateClassCode()
  if (newCode && newCode !== code) {
    const [taken] = await db.select({ id: classes.id }).from(classes).where(eq(classes.code, newCode)).limit(1)
    if (taken) throw new CatalogError(409, 'Ese código de clase ya está en uso, elige otro')
    changes.code = newCode
  }
  if (Object.keys(changes).length === 0) throw new CatalogError(400, 'No hay nada que cambiar')
  try {
    await db.update(classes).set(changes).where(eq(classes.id, classId))
  } catch {
    // Carrera con otra clase que acaba de tomar el mismo código.
    throw new CatalogError(409, 'Ese código de clase ya está en uso, elige otro')
  }
  return classByCode(teacherId, changes.code ?? code)
}

// --- Alumnos ----------------------------------------------------------------------------

export interface StudentWithResult extends StudentListItem {
  finished: boolean
  grade: number | null
  correct: number | null
  total: number | null
}

export async function listStudentsWithResults(teacherId: number, code: string): Promise<StudentWithResult[]> {
  const classId = await ownedClassId(teacherId, code)
  const rows = await db.select({
    id: classStudents.id,
    firstName: classStudents.firstName,
    lastName: classStudents.lastName,
    email: classStudents.email,
    correct: testAttempts.correct,
    total: testAttempts.total,
  }).from(classStudents)
    .leftJoin(testAttempts, eq(testAttempts.studentId, classStudents.id))
    .where(eq(classStudents.classId, classId))
    .orderBy(asc(classStudents.lastName), asc(classStudents.firstName))
  return rows.map(({ correct, total, ...student }) => ({
    ...student,
    finished: correct !== null && total !== null,
    grade: correct !== null && total !== null ? grade(correct, total) : null,
    correct,
    total,
  }))
}

export async function removeStudent(teacherId: number, code: string, studentId: number): Promise<void> {
  const classId = await ownedClassId(teacherId, code)
  const removed = await db.delete(classStudents)
    .where(and(eq(classStudents.id, studentId), eq(classStudents.classId, classId)))
    .returning({ id: classStudents.id })
  if (removed.length === 0) throw new CatalogError(404, 'No hay ningún alumno con ese identificador en la clase')
}

const MAX_BULK = 200
const EMAIL_IN_LINE = /[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/

export interface BulkResult {
  added: StudentListItem[]
  skipped: { line: string; reason: string }[]
}

/**
 * Alta de varios alumnos pegando una lista, una línea por alumno. Valen
 * «Nombre Apellidos, correo», «Apellidos, Nombre, correo» (con tres campos se toma
 * nombre, apellidos, correo) y separadores coma, punto y coma o tabulador.
 */
export async function addStudentsFromText(teacherId: number, code: string, body: Record<string, unknown>): Promise<BulkResult> {
  if (typeof body.text !== 'string' || body.text.trim().length === 0) throw new CatalogError(400, 'Falta la lista de alumnos')
  const lines = body.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length > MAX_BULK) throw new CatalogError(400, `Máximo ${MAX_BULK} alumnos de una vez`)
  await ownedClassId(teacherId, code)
  const result: BulkResult = { added: [], skipped: [] }
  for (const line of lines) {
    const match = EMAIL_IN_LINE.exec(line)
    if (!match) { result.skipped.push({ line, reason: 'No tiene correo electrónico' }); continue }
    const address = email(match[0])
    const fields = line.replace(match[0], '').split(/[,;\t]/).map((part) => part.trim()).filter(Boolean)
    let firstName: string
    let lastName: string
    if (fields.length >= 2) {
      firstName = fields[0] as string
      lastName = fields.slice(1).join(' ')
    } else {
      const words = (fields[0] ?? '').split(/\s+/).filter(Boolean)
      firstName = words[0] ?? ''
      lastName = words.slice(1).join(' ')
    }
    if (!firstName || !lastName) { result.skipped.push({ line, reason: 'Faltan el nombre o los apellidos' }); continue }
    try {
      result.added.push(await addStudent(teacherId, code, { firstName, lastName, email: address }))
    } catch (error) {
      if (error instanceof CatalogError) result.skipped.push({ line, reason: error.message })
      else throw error
    }
  }
  return result
}

// --- Resultados -------------------------------------------------------------------------

export interface DashboardClass {
  code: string
  name: string
  course: string | null
  students: number
  finished: number
  average: number | null
}

export interface Dashboard {
  classes: number
  students: number
  finished: number
  average: number | null
  perClass: DashboardClass[]
}

/** Resumen de todas las clases del profesor: KPIs y nota media por clase (el gráfico del panel). */
export async function dashboard(teacherId: number): Promise<Dashboard> {
  const owned = await db.select({ id: classes.id, code: classes.code, name: classes.name, course: classes.course })
    .from(classes).where(eq(classes.teacherId, teacherId)).orderBy(asc(classes.createdAt), asc(classes.id))
  const ids = owned.map((row) => row.id)
  const students = ids.length ? await db.select({ classId: classStudents.classId }).from(classStudents).where(inArray(classStudents.classId, ids)) : []
  const attempts = ids.length ? await db.select({ classId: testAttempts.classId, correct: testAttempts.correct, total: testAttempts.total })
    .from(testAttempts).where(inArray(testAttempts.classId, ids)) : []
  const perClass = owned.map((row) => {
    const own = attempts.filter((attempt) => attempt.classId === row.id)
    return {
      code: row.code,
      name: row.name,
      course: row.course,
      students: students.filter((student) => student.classId === row.id).length,
      finished: own.length,
      average: mean(own.map((attempt) => grade(attempt.correct, attempt.total))),
    }
  })
  return {
    classes: owned.length,
    students: students.length,
    finished: attempts.length,
    average: mean(attempts.map((attempt) => grade(attempt.correct, attempt.total))),
    perClass,
  }
}

export interface QuestionResult {
  questionId: number
  prompt: string
  /** Porcentaje de alumnos que acertó (0–100). */
  accuracy: number
  /** Menos de la mitad acertó: la pantalla lo marca como «repasar». */
  needsReview: boolean
}

export interface ClassResults {
  class: ClassView
  students: number
  finished: number
  average: number | null
  /** Porcentaje de respuestas correctas sobre el total (0–100). */
  accuracy: number | null
  averageMinutes: number | null
  /** Alumnos por nota redondeada: ≤4, 5, 6, 7, 8, 9, 10. */
  distribution: { label: string; count: number }[]
  perQuestion: QuestionResult[]
}

const BANDS = ['≤4', '5', '6', '7', '8', '9', '10']

export async function classResults(teacherId: number, code: string): Promise<ClassResults> {
  const view = await classByCode(teacherId, code)
  const classId = await ownedClassId(teacherId, code)
  const attempts = await db.select().from(testAttempts).where(eq(testAttempts.classId, classId))
  const grades = attempts.map((attempt) => grade(attempt.correct, attempt.total))
  const distribution = BANDS.map((label) => ({ label, count: 0 }))
  for (const value of grades) {
    const band = distribution[Math.min(6, Math.max(0, Math.round(value) - 4))]
    if (band) band.count += 1
  }
  const questions = new Map<number, { prompt: string; right: number; seen: number }>()
  for (const attempt of attempts) {
    for (const answer of attempt.answers) {
      const entry = questions.get(answer.questionId) ?? { prompt: answer.prompt, right: 0, seen: 0 }
      entry.seen += 1
      if (answer.correct) entry.right += 1
      questions.set(answer.questionId, entry)
    }
  }
  const sumCorrect = attempts.reduce((sum, attempt) => sum + attempt.correct, 0)
  const sumTotal = attempts.reduce((sum, attempt) => sum + attempt.total, 0)
  const durations = attempts.flatMap((attempt) => attempt.durationSeconds === null ? [] : [attempt.durationSeconds / 60])
  return {
    class: view,
    students: view.students,
    finished: attempts.length,
    average: mean(grades),
    accuracy: sumTotal ? Math.round((sumCorrect / sumTotal) * 100) : null,
    averageMinutes: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    distribution,
    perQuestion: [...questions.entries()].map(([questionId, entry]) => {
      const accuracy = Math.round((entry.right / entry.seen) * 100)
      return { questionId, prompt: entry.prompt, accuracy, needsReview: accuracy < 50 }
    }),
  }
}
