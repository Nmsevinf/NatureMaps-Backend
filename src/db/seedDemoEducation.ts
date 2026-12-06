import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { db } from './index.js'
import { classes, classStudents, classTestQuestions, eduQuestions, routes, testAttempts, type AttemptAnswer } from './schema.js'
import { ensureQuestionBank } from '../services/educationBank.js'
import { levelForCourse, type Course } from '../services/educationLevels.js'
import { createClass } from '../services/auth.js'
import { updateClass } from '../services/education.js'

// Datos FICTICIOS para probar el panel del profesor y el test final en local
// (`npm run dev:snapshot` / `dev:local`): tres clases con alumnos inventados y sus
// resultados. Solo para la base en memoria: nunca ejecutar contra Neon. Todo es
// determinista (misma semilla, mismos datos) y los correos acaban en @naturemaps.test.

const FIRST = ['Lucía', 'Mateo', 'Sofía', 'Hugo', 'Martina', 'Leo', 'Valeria', 'Daniel', 'Julia', 'Pablo', 'Carla', 'Álvaro', 'Noa', 'Adrián', 'Paula', 'Izan', 'Alba', 'Marc', 'Irene', 'Biel', 'Emma', 'Nil', 'Aitana', 'Unai']
const LAST = ['García', 'Martínez', 'López', 'Sánchez', 'Pérez', 'Gómez', 'Ruiz', 'Hernández', 'Díaz', 'Moreno', 'Muñoz', 'Álvarez', 'Romero', 'Navarro', 'Torres', 'Domínguez', 'Gil', 'Serrano', 'Blasco', 'Ferrer', 'Soler', 'Pastor', 'Climent', 'Llopis']

function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface DemoClass { name: string; code: string; course: Course; students: number; ability: number; seed: number; questions: number }

const CLASSES: DemoClass[] = [
  { name: '5º Primaria B', code: 'PRIM5B', course: '5º Primaria', students: 24, ability: 0.1, seed: 11, questions: 10 },
  { name: '2º ESO A', code: 'ESO2A', course: '2º ESO', students: 24, ability: -0.08, seed: 23, questions: 10 },
  { name: 'Clase de demostración', code: '', course: '4º Primaria', students: 10, ability: 0.02, seed: 37, questions: 5 },
]

/** `demoClassCode` es la clase que ya creó seedDemoClass: aquí solo se le añaden curso, ruta y resultados. */
export async function seedDemoEducation(teacherId: number, demoClassCode: string): Promise<string> {
  await ensureQuestionBank()
  const [route] = await db.select({ id: routes.id }).from(routes).orderBy(asc(routes.id)).limit(1)
  for (const base of CLASSES) {
    const demo = base.code === '' ? { ...base, code: demoClassCode } : base
    const created = demo.code === demoClassCode
      ? null
      : await createClass(teacherId, { name: demo.name, code: demo.code, course: demo.course, routeId: route?.id ?? null })
    if (!created) {
      // La clase de demostración ya existe (la crea seedDemoClass): se le pone curso y ruta.
      await updateClass(teacherId, demo.code, { course: demo.course, routeId: route?.id ?? null })
    }
    const [row] = await db.select({ id: classes.id }).from(classes).where(eq(classes.code, demo.code)).limit(1)
    if (!row) continue
    const classId = row.id
    // Test publicado con las primeras preguntas predefinidas del nivel del curso.
    const bank = await db.select().from(eduQuestions)
      .where(and(isNull(eduQuestions.teacherId), eq(eduQuestions.level, levelForCourse(demo.course)), sql`${eduQuestions.templateKey} is not null`))
      .orderBy(asc(eduQuestions.id)).limit(demo.questions)
    for (const [index, question] of bank.entries()) {
      await db.insert(classTestQuestions).values({ classId, questionId: question.id, position: index + 1 })
    }
    await db.update(classes).set({ testPublishedAt: new Date() }).where(eq(classes.id, classId))
    const rand = random(demo.seed)
    for (let i = 0; i < demo.students; i++) {
      const first = FIRST[(i * 7 + demo.seed) % FIRST.length] as string
      const last = `${LAST[(i * 5 + demo.seed) % LAST.length]} ${LAST[(i * 3 + 1 + demo.seed) % LAST.length]}`
      const [student] = await db.insert(classStudents)
        .values({ classId, firstName: first, lastName: last, email: `${demo.code.toLowerCase()}.${i + 1}@naturemaps.test` })
        .returning({ id: classStudents.id })
      // Algunos alumnos de cada clase aún no han hecho el test.
      if (!student || (i + 1) % 6 === 0) continue
      const skill = (rand() - 0.5) * 0.5 + demo.ability
      const answers: AttemptAnswer[] = bank.map((question, index) => {
        // Las primeras preguntas son más fáciles y la 5ª, a propósito, la que más se falla.
        const difficulty = index === 4 ? 0.42 : 0.9 - index * 0.04
        const correct = rand() < Math.min(0.98, Math.max(0.05, difficulty + skill))
        const wrong = (question.correctIndex + 1 + Math.floor(rand() * (question.options.length - 1))) % question.options.length
        return { questionId: question.id, prompt: question.prompt, correct, choice: correct ? question.correctIndex : wrong }
      })
      await db.insert(testAttempts).values({
        classId,
        studentId: student.id,
        correct: answers.filter((answer) => answer.correct).length,
        total: answers.length,
        durationSeconds: 300 + Math.round(rand() * 480),
        answers,
      })
    }
  }
  return `3 clases ficticias (${CLASSES.map((demo) => demo.code || demoClassCode).join(', ')}) con alumnos y resultados inventados`
}
