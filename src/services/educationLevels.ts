// Cursos que puede elegir un profesor y el nivel de test que corresponde a cada uno.
// Sin acceso a datos: lo comparten el servicio de clases, el de resultados y el del test.

export const COURSES = [
  '1º Primaria', '2º Primaria', '3º Primaria', '4º Primaria', '5º Primaria', '6º Primaria',
  '1º ESO', '2º ESO', '3º ESO', '4º ESO',
  '1º Bachillerato', '2º Bachillerato',
] as const
export type Course = (typeof COURSES)[number]

export const LEVELS = ['basico', 'medio', 'avanzado'] as const
export type Level = (typeof LEVELS)[number]

/** Básico: 1º–3º Primaria · Medio: 4º–6º Primaria y 1º–2º ESO · Avanzado: 3º–4º ESO y Bachillerato. */
export function levelForCourse(course: Course): Level {
  const index = COURSES.indexOf(course)
  if (index <= 2) return 'basico'
  if (index <= 7) return 'medio'
  return 'avanzado'
}

export function isCourse(value: unknown): value is Course {
  return typeof value === 'string' && (COURSES as readonly string[]).includes(value)
}
