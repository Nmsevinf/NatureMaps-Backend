import { addStudent, createClass, register } from '../services/auth.js'

// Datos de demostración para probar el login en local (`npm run dev:local`) mientras no
// existe el panel del profesor: un profesor, una clase con código fijo y una alumna.
// Solo para la base en memoria: nunca ejecutar contra Neon.
export const DEMO = {
  teacher: { name: 'Profe Demo', email: 'profe@naturemaps.test', password: 'naturemaps' },
  classCode: 'VLC2026',
  student: { firstName: 'Alumna', lastName: 'Demo', email: 'alumna@naturemaps.test' },
}

export async function seedDemoClass(): Promise<string> {
  const teacher = await register({ ...DEMO.teacher, isTeacher: true, acceptTerms: true })
  await createClass(teacher.id, { name: 'Clase de demostración', code: DEMO.classCode })
  await addStudent(teacher.id, DEMO.classCode, DEMO.student)
  return `profesor ${DEMO.teacher.email} / ${DEMO.teacher.password}; alumna ${DEMO.student.email} en la clase ${DEMO.classCode}`
}
