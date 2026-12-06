import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm'
import { db } from '../db/index.js'
import { classes, classStudents, classTestQuestions, eduQuestions, routes, testAttempts, type AttemptAnswer } from '../db/schema.js'
import { CatalogError } from './catalogError.js'
import { classByCode, ownedClassId, type StudentView } from './auth.js'
import { ensureQuestionBank, questionColumns } from './educationBank.js'
import { grade } from './education.js'
import { LEVELS, type Level } from './educationLevels.js'

// Test final: el profesor elige preguntas (predefinidas del nivel de su curso y propias),
// lo publica y los alumnos lo hacen con sesión de alumno. La corrección se hace aquí:
// el navegador nunca recibe las respuestas correctas antes de contestar cada pregunta.

const MAX_QUESTIONS = 20
const SUGGESTED = 5
const OPTION_LIMIT = 120
const PROMPT_LIMIT = 300

export interface TestQuestion {
  id: number
  type: 'multiple' | 'true_false'
  prompt: string
  options: string[]
  correctIndex: number
  explanation: string | null
  /** Pregunta escrita por el profesor (no del banco predefinido). */
  own: boolean
  /** Compartida con todas sus clases (true) o solo con esta (false); null en las predefinidas. */
  shared: boolean | null
  selected: boolean
  position: number | null
}

export interface TestConfig {
  /** Nivel de las preguntas predefinidas que se ofrecen (el de la clase, salvo que el profesor elija otro). */
  level: Level | null
  /** Nivel que corresponde al curso de la clase. */
  suggestedLevel: Level | null
  course: string | null
  published: boolean
  /** false mientras el profesor no haya guardado nada: las `selected` son solo una sugerencia. */
  configured: boolean
  questions: TestQuestion[]
}

type QuestionRow = Awaited<ReturnType<typeof loadCandidates>>[number]

async function loadCandidates(teacherId: number, classId: number, level: Level) {
  return db.select(questionColumns).from(eduQuestions)
    .where(or(
      and(isNull(eduQuestions.teacherId), eq(eduQuestions.level, level)),
      and(eq(eduQuestions.teacherId, teacherId), or(isNull(eduQuestions.classId), eq(eduQuestions.classId, classId))),
    ))
    .orderBy(asc(eduQuestions.id))
}

function view(row: QuestionRow, position: number | null, selected: boolean): TestQuestion {
  return {
    id: row.id,
    type: row.type as TestQuestion['type'],
    prompt: row.prompt,
    options: row.options,
    correctIndex: row.correctIndex,
    explanation: row.explanation,
    own: row.teacherId !== null,
    shared: row.teacherId === null ? null : row.classId === null,
    selected,
    position,
  }
}

export function levelParam(value: unknown): Level | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !(LEVELS as readonly string[]).includes(value)) throw new CatalogError(400, 'El nivel debe ser basico, medio o avanzado')
  return value as Level
}

/**
 * Preguntas candidatas de la clase (predefinidas del nivel y propias) con las elegidas marcadas.
 * `requestedLevel` deja al profesor ver otro nivel distinto del que sugiere el curso.
 */
export async function getTestConfig(teacherId: number, code: string, requestedLevel?: Level): Promise<TestConfig> {
  const classId = await ownedClassId(teacherId, code)
  const info = await classByCode(teacherId, code)
  if (!info.level) throw new CatalogError(409, 'Elige el curso de la clase para preparar su test')
  const level = requestedLevel ?? info.level
  await ensureQuestionBank()
  const [candidates, chosen, [published]] = await Promise.all([
    loadCandidates(teacherId, classId, level),
    db.select({ questionId: classTestQuestions.questionId, position: classTestQuestions.position })
      .from(classTestQuestions).where(eq(classTestQuestions.classId, classId)),
    db.select({ at: classes.testPublishedAt }).from(classes).where(eq(classes.id, classId)).limit(1),
  ])
  const candidateIds = new Set(candidates.map((row) => row.id))
  const positions = new Map(chosen.filter((row) => candidateIds.has(row.questionId)).map((row) => [row.questionId, row.position]))
  const configured = chosen.length > 0
  // Sin ninguna elegida entre las candidatas (test nuevo o nivel distinto): se sugieren las primeras.
  const suggested = new Set(positions.size > 0 ? [] : candidates.filter((row) => row.teacherId === null).slice(0, SUGGESTED).map((row) => row.id))
  const questions = candidates.map((row) => {
    const position = positions.get(row.id) ?? null
    return view(row, position, position !== null || suggested.has(row.id))
  })
  // Elegidas primero, en su orden; después el resto del banco.
  questions.sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.id - b.id)
  return { level, suggestedLevel: info.level, course: info.course, published: published?.at != null, configured, questions }
}

/** PUT: guarda las preguntas elegidas (en orden) y publica o despublica el test. */
export async function saveTest(teacherId: number, code: string, body: Record<string, unknown>): Promise<TestConfig> {
  const classId = await ownedClassId(teacherId, code)
  const info = await classByCode(teacherId, code)
  if (!info.level) throw new CatalogError(409, 'Elige el curso de la clase para preparar su test')
  const ids = body.questionIds
  if (!Array.isArray(ids) || ids.some((id) => !Number.isInteger(id) || id < 1)) throw new CatalogError(400, 'questionIds debe ser una lista de identificadores')
  const unique = [...new Set(ids as number[])]
  if (unique.length === 0) throw new CatalogError(400, 'Elige al menos una pregunta')
  if (unique.length > MAX_QUESTIONS) throw new CatalogError(400, `Un test puede tener como máximo ${MAX_QUESTIONS} preguntas`)
  if (body.publish !== undefined && typeof body.publish !== 'boolean') throw new CatalogError(400, 'publish debe ser verdadero o falso')
  await ensureQuestionBank()
  const level = levelParam(body.level) ?? info.level
  const allowed = new Set((await loadCandidates(teacherId, classId, level)).map((row) => row.id))
  if (unique.some((id) => !allowed.has(id))) throw new CatalogError(400, 'Alguna pregunta no está disponible para esta clase')

  const [first, ...rest] = unique.map((questionId, index) => db.insert(classTestQuestions).values({ classId, questionId, position: index + 1 }))
  await db.batch([
    db.delete(classTestQuestions).where(eq(classTestQuestions.classId, classId)),
    first as NonNullable<typeof first>,
    ...rest,
    db.update(classes).set({ testPublishedAt: body.publish === true ? new Date() : null }).where(eq(classes.id, classId)),
  ])
  return getTestConfig(teacherId, code, level)
}

function cleanText(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new CatalogError(400, `Falta ${name}`)
  const text = value.trim().replace(/\s+/g, ' ')
  if (text.length > max) throw new CatalogError(400, `${name} es demasiado largo`)
  return text
}

/** POST: pregunta propia, de verdadero/falso o de opción múltiple (2–5 opciones). */
export async function createOwnQuestion(teacherId: number, code: string, body: Record<string, unknown>): Promise<TestQuestion> {
  const classId = await ownedClassId(teacherId, code)
  const info = await classByCode(teacherId, code)
  if (!info.level) throw new CatalogError(409, 'Elige el curso de la clase para preparar su test')
  if (body.type !== 'multiple' && body.type !== 'true_false') throw new CatalogError(400, 'El tipo debe ser multiple o true_false')
  const prompt = cleanText(body.prompt, 'el enunciado', PROMPT_LIMIT)
  let options: string[]
  let correctIndex: number
  if (body.type === 'true_false') {
    options = ['Verdadero', 'Falso']
    if (typeof body.correct !== 'boolean') throw new CatalogError(400, 'Indica si la afirmación es verdadera o falsa (correct)')
    correctIndex = body.correct ? 0 : 1
  } else {
    if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 5) throw new CatalogError(400, 'Pon entre 2 y 5 opciones')
    options = body.options.map((option) => cleanText(option, 'una opción', OPTION_LIMIT))
    if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) throw new CatalogError(400, 'Las opciones no pueden repetirse')
    if (typeof body.correctIndex !== 'number' || !Number.isInteger(body.correctIndex) || body.correctIndex < 0 || body.correctIndex >= options.length) {
      throw new CatalogError(400, 'Marca cuál es la opción correcta')
    }
    correctIndex = body.correctIndex
  }
  const explanation = body.explanation === undefined || body.explanation === '' || body.explanation === null
    ? null : cleanText(body.explanation, 'la explicación', 400)
  const shared = body.saveToBank === true
  const [created] = await db.insert(eduQuestions).values({
    type: body.type, level: info.level, prompt, options, correctIndex, explanation,
    teacherId, classId: shared ? null : classId,
  }).returning(questionColumns)
  if (!created) throw new CatalogError(503, 'No se pudo guardar la pregunta')
  return view(created, null, false)
}

// --- Alumno -----------------------------------------------------------------------------

export interface StudentQuestion {
  id: number
  type: 'multiple' | 'true_false'
  prompt: string
  options: string[]
}

export interface StudentReviewItem extends StudentQuestion {
  choice: number | null
  correctIndex: number
  correct: boolean
  explanation: string | null
}

export interface StudentResult {
  correct: number
  total: number
  grade: number
  durationSeconds: number | null
  finishedAt: string
  review: StudentReviewItem[]
}

export interface StudentTest {
  published: boolean
  className: string
  classCode: string
  routeName: string | null
  questions: StudentQuestion[]
  /** Resultado si ya hizo el test (se puede repetir: el nuevo intento sustituye al anterior). */
  result: StudentResult | null
}

async function studentClass(student: StudentView) {
  const [row] = await db.select({ id: classes.id, published: classes.testPublishedAt }).from(classes).where(eq(classes.code, student.classCode)).limit(1)
  if (!row) throw new CatalogError(404, 'Tu clase ya no existe')
  return row
}

async function testQuestions(classId: number) {
  return db.select({ ...questionColumns, position: classTestQuestions.position })
    .from(classTestQuestions)
    .innerJoin(eduQuestions, eq(eduQuestions.id, classTestQuestions.questionId))
    .where(eq(classTestQuestions.classId, classId))
    .orderBy(asc(classTestQuestions.position))
}

function studentQuestion(row: { id: number; type: string; prompt: string; options: string[] }): StudentQuestion {
  return { id: row.id, type: row.type as StudentQuestion['type'], prompt: row.prompt, options: row.options }
}

export async function getStudentTest(student: StudentView): Promise<StudentTest> {
  const klass = await studentClass(student)
  const info = await db.select({ routeId: classes.routeId }).from(classes).where(eq(classes.id, klass.id)).limit(1)
  const routeName = info[0]?.routeId ? await routeNameOf(info[0].routeId) : null
  const base = { className: student.className, classCode: student.classCode, routeName }
  if (!klass.published) return { ...base, published: false, questions: [], result: null }
  const questions = await testQuestions(klass.id)
  return { ...base, published: true, questions: questions.map(studentQuestion), result: await currentResult(student.id) }
}

async function routeNameOf(routeId: number): Promise<string | null> {
  const [row] = await db.select({ name: routes.name }).from(routes).where(eq(routes.id, routeId)).limit(1)
  return row?.name ?? null
}

function choiceOf(value: unknown, options: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= options) throw new CatalogError(400, 'La respuesta elegida no es válida')
  return value
}

/** Corrige una pregunta suelta para dar la explicación al momento. No guarda nada. */
export async function checkAnswer(student: StudentView, body: Record<string, unknown>): Promise<{ correct: boolean; correctIndex: number; explanation: string | null }> {
  const klass = await studentClass(student)
  if (!klass.published) throw new CatalogError(409, 'Tu profesor aún no ha publicado el test')
  const question = (await testQuestions(klass.id)).find((row) => row.id === body.questionId)
  if (!question) throw new CatalogError(404, 'Esa pregunta no está en tu test')
  const choice = choiceOf(body.choice, question.options.length)
  return { correct: choice === question.correctIndex, correctIndex: question.correctIndex, explanation: question.explanation }
}

function reviewOf(questions: { id: number; type: string; prompt: string; options: string[]; correctIndex: number; explanation: string | null }[], answers: AttemptAnswer[]): StudentReviewItem[] {
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]))
  return questions.map((question) => {
    const answer = byId.get(question.id)
    return {
      ...studentQuestion(question),
      choice: answer?.choice ?? null,
      correctIndex: question.correctIndex,
      correct: answer?.correct ?? false,
      explanation: question.explanation,
    }
  })
}

async function currentResult(studentId: number): Promise<StudentResult | null> {
  const [attempt] = await db.select().from(testAttempts).where(eq(testAttempts.studentId, studentId)).limit(1)
  if (!attempt) return null
  const questions = await db.select({ ...questionColumns, position: classTestQuestions.position })
    .from(eduQuestions)
    .leftJoin(classTestQuestions, and(eq(classTestQuestions.questionId, eduQuestions.id), eq(classTestQuestions.classId, attempt.classId)))
    .where(inArray(eduQuestions.id, attempt.answers.map((answer) => answer.questionId)))
    .orderBy(asc(classTestQuestions.position), asc(eduQuestions.id))
  return {
    correct: attempt.correct,
    total: attempt.total,
    grade: grade(attempt.correct, attempt.total),
    durationSeconds: attempt.durationSeconds,
    finishedAt: attempt.finishedAt.toISOString(),
    review: reviewOf(questions, attempt.answers),
  }
}

/** POST: el alumno entrega el test; se corrige aquí y sustituye a su intento anterior. */
export async function submitTest(student: StudentView, body: Record<string, unknown>): Promise<StudentResult> {
  const klass = await studentClass(student)
  if (!klass.published) throw new CatalogError(409, 'Tu profesor aún no ha publicado el test')
  const questions = await testQuestions(klass.id)
  if (questions.length === 0) throw new CatalogError(409, 'El test no tiene preguntas')
  if (!Array.isArray(body.answers)) throw new CatalogError(400, 'Falta la lista de respuestas (answers)')
  const given = new Map<number, number>()
  for (const raw of body.answers as unknown[]) {
    if (typeof raw !== 'object' || raw === null) throw new CatalogError(400, 'Las respuestas no son válidas')
    const { questionId, choice } = raw as Record<string, unknown>
    const question = questions.find((row) => row.id === questionId)
    if (!question) throw new CatalogError(400, 'Alguna respuesta no es de una pregunta de tu test')
    given.set(question.id, choiceOf(choice, question.options.length))
  }
  const answers: AttemptAnswer[] = questions.map((question) => {
    const choice = given.get(question.id) ?? null
    return { questionId: question.id, prompt: question.prompt, correct: choice === question.correctIndex, choice }
  })
  let durationSeconds: number | null = null
  if (body.durationSeconds !== undefined && body.durationSeconds !== null) {
    if (typeof body.durationSeconds !== 'number' || !Number.isFinite(body.durationSeconds) || body.durationSeconds < 0) throw new CatalogError(400, 'La duración no es válida')
    durationSeconds = Math.min(Math.round(body.durationSeconds), 6 * 3600)
  }
  const correct = answers.filter((answer) => answer.correct).length
  const values = { classId: klass.id, studentId: student.id, correct, total: answers.length, durationSeconds, answers, finishedAt: new Date() }
  await db.insert(testAttempts).values(values).onConflictDoUpdate({ target: testAttempts.studentId, set: values })
  const result = await currentResult(student.id)
  if (!result) throw new CatalogError(503, 'No se pudo guardar el resultado')
  return result
}

export async function studentResult(student: StudentView): Promise<StudentResult | null> {
  // Comprueba que el alumno sigue en su clase antes de leer nada.
  const [row] = await db.select({ id: classStudents.id }).from(classStudents).where(eq(classStudents.id, student.id)).limit(1)
  return row ? currentResult(student.id) : null
}
