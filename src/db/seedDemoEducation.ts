import { asc, eq } from 'drizzle-orm'
import { db } from './index.js'
import { classes, classStudents, routes, testAttempts, type AttemptAnswer } from './schema.js'
import { createClass } from '../services/auth.js'
import { updateClass } from '../services/education.js'

// Datos FICTICIOS para probar el panel del profesor y el test final en local
// (`npm run dev:snapshot` / `dev:local`): tres clases con alumnos inventados y sus
// resultados. Solo para la base en memoria: nunca ejecutar contra Neon. Todo es
// determinista (misma semilla, mismos datos) y los correos acaban en @naturemaps.test.

const FIRST = ['Lucía', 'Mateo', 'Sofía', 'Hugo', 'Martina', 'Leo', 'Valeria', 'Daniel', 'Julia', 'Pablo', 'Carla', 'Álvaro', 'Noa', 'Adrián', 'Paula', 'Izan', 'Alba', 'Marc', 'Irene', 'Biel', 'Emma', 'Nil', 'Aitana', 'Unai']
const LAST = ['García', 'Martínez', 'López', 'Sánchez', 'Pérez', 'Gómez', 'Ruiz', 'Hernández', 'Díaz', 'Moreno', 'Muñoz', 'Álvarez', 'Romero', 'Navarro', 'Torres', 'Domínguez', 'Gil', 'Serrano', 'Blasco', 'Ferrer', 'Soler', 'Pastor', 'Climent', 'Llopis']

// Enunciados de los 10 aciertos/fallos de la prueba de demostración y lo difícil que es cada uno.
const PROMPTS: [string, number][] = [
  ['¿Qué especie es la de la imagen? (Hibiscus)', 0.96],
  ['El ficus es un árbol de hoja caduca. ¿Verdadero o falso?', 0.88],
  ['¿A qué familia pertenece el jacarandá?', 0.72],
  ['La palmera datilera produce dátiles. ¿Verdadero o falso?', 0.9],
  ['¿Qué hoja corresponde al laurel?', 0.45],
  ['¿En qué estación florece la jacaranda en Valencia?', 0.7],
  ['El naranjo es un árbol de hoja perenne. ¿Verdadero o falso?', 0.8],
  ['¿Qué parte de la planta absorbe el agua del suelo?', 0.85],
  ['¿Cuál de estas plantas es una conífera?', 0.6],
  ['Las flores de la adelfa son tóxicas. ¿Verdadero o falso?', 0.65],
]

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

interface DemoClass { name: string; code: string; course: string; students: number; ability: number; seed: number }

const CLASSES: DemoClass[] = [
  { name: '5º Primaria B', code: 'PRIM5B', course: '5º Primaria', students: 24, ability: 0.1, seed: 11 },
  { name: '2º ESO A', code: 'ESO2A', course: '2º ESO', students: 24, ability: -0.08, seed: 23 },
  { name: 'Clase de demostración', code: '', course: '4º Primaria', students: 10, ability: 0.02, seed: 37 },
]

/** `demoClassCode` es la clase que ya creó seedDemoClass: aquí solo se le añaden curso, ruta y resultados. */
export async function seedDemoEducation(teacherId: number, demoClassCode: string): Promise<string> {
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
      const answers: AttemptAnswer[] = PROMPTS.map(([prompt, difficulty], index) => ({
        questionId: index + 1,
        prompt,
        correct: rand() < Math.min(0.98, Math.max(0.05, difficulty + skill)),
      }))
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
