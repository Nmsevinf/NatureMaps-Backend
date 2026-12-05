import { and, asc, count, eq } from 'drizzle-orm'
import { db } from '../db/index.js'
import { classes, classStudents, users } from '../db/schema.js'
import { CatalogError } from './catalogError.js'
import { generateClassCode, hashPassword, verifyPassword } from './authCrypto.js'

// Cuentas, clases y alumnos. Dos formas de entrar:
//  - cuenta (paseante, jugador o profesor): correo + contraseña;
//  - alumno: código de clase + correo, sin contraseña (como una sala de Socrative).
// El profesor da de alta la clase y sus alumnos; el panel del profesor llega después.

export type Role = 'usuario' | 'profesor' | 'alumno'

export interface AccountView {
  kind: 'user'
  id: number
  name: string
  email: string
  role: 'usuario' | 'profesor'
  /** Último modo elegido; null si aún no ha elegido ninguno. */
  mode: Mode | null
}

export const MODES = ['aventura', 'descubridor', 'esencial', 'educativo'] as const
export type Mode = (typeof MODES)[number]

export interface StudentView {
  kind: 'student'
  id: number
  name: string
  firstName: string
  lastName: string
  email: string
  role: 'alumno'
  classCode: string
  className: string
}

export type SessionUser = AccountView | StudentView

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function field(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new CatalogError(400, `Falta ${name}`)
  const text = value.trim().replace(/\s+/g, ' ')
  if (text.length > max) throw new CatalogError(400, `${name} es demasiado largo`)
  return text
}

export function email(value: unknown): string {
  const text = field(value, 'el correo electrónico', 254).toLowerCase()
  if (!EMAIL_PATTERN.test(text)) throw new CatalogError(400, 'El correo electrónico no es válido')
  return text
}

function password(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8) throw new CatalogError(400, 'La contraseña debe tener al menos 8 caracteres')
  if (value.length > 128) throw new CatalogError(400, 'La contraseña es demasiado larga')
  return value
}

/** Código de clase tal como lo escribe un alumno: sin espacios ni guiones, en mayúsculas. */
export function classCode(value: unknown): string {
  if (typeof value !== 'string') throw new CatalogError(400, 'Falta el código de clase')
  const code = value.replace(/[\s-]/g, '').toUpperCase()
  if (!/^[A-Z0-9]{4,12}$/.test(code)) throw new CatalogError(400, 'El código de clase debe tener entre 4 y 12 letras o números')
  return code
}

function accountView(row: { id: number; name: string; email: string; isTeacher: boolean; mode: string | null }): AccountView {
  const mode = MODES.includes(row.mode as Mode) ? row.mode as Mode : null
  return { kind: 'user', id: row.id, name: row.name, email: row.email, role: row.isTeacher ? 'profesor' : 'usuario', mode }
}

/** Guarda el modo elegido en la cuenta. El educativo es solo para profesores. */
export async function updateMode(userId: number, body: Record<string, unknown>): Promise<AccountView> {
  const mode = body.mode
  if (typeof mode !== 'string' || !MODES.includes(mode as Mode)) throw new CatalogError(400, 'Modo no válido')
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!row) throw new CatalogError(401, 'La sesión ya no es válida')
  if (mode === 'educativo' && !row.isTeacher) throw new CatalogError(403, 'El modo educativo es solo para profesores')
  const [updated] = await db.update(users).set({ mode }).where(eq(users.id, userId)).returning()
  if (!updated) throw new CatalogError(401, 'La sesión ya no es válida')
  return accountView(updated)
}

/**
 * Versión vigente de las condiciones de uso y la política de privacidad. Cambiarla cuando
 * cambien los textos: cada cuenta guarda la versión que aceptó al registrarse.
 */
export const TERMS_VERSION = '2026-12'

export async function register(body: Record<string, unknown>): Promise<AccountView> {
  const name = field(body.name, 'el nombre', 80)
  const address = email(body.email)
  const hash = await hashPassword(password(body.password))
  const isTeacher = body.isTeacher === true
  // La casilla llega sin marcar: crear la cuenta exige marcarla de forma expresa.
  if (body.acceptTerms !== true) {
    throw new CatalogError(400, 'Debes aceptar las condiciones de uso y la política de privacidad')
  }
  const [created] = await db.insert(users)
    .values({ name, email: address, passwordHash: hash, isTeacher, termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id, name: users.name, email: users.email, isTeacher: users.isTeacher, mode: users.mode })
  if (!created) throw new CatalogError(409, 'Ya existe una cuenta con ese correo electrónico')
  return accountView(created)
}

export async function login(body: Record<string, unknown>): Promise<AccountView> {
  const address = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const secret = typeof body.password === 'string' ? body.password : ''
  const [row] = address
    ? await db.select().from(users).where(eq(users.email, address)).limit(1)
    : []
  // verifyPassword tarda lo mismo con o sin cuenta: el mensaje no distingue el motivo.
  const valid = await verifyPassword(secret, row?.passwordHash ?? null)
  if (!row || !valid) throw new CatalogError(401, 'Correo o contraseña incorrectos')
  return accountView(row)
}

export async function studentLogin(body: Record<string, unknown>): Promise<StudentView> {
  const code = classCode(body.classCode)
  const address = email(body.email)
  const student = await findStudent(and(eq(classes.code, code), eq(classStudents.email, address)))
  if (!student) throw new CatalogError(401, 'No hay ningún alumno con ese correo en esa clase')
  return student
}

async function findStudent(condition: ReturnType<typeof and>): Promise<StudentView | null> {
  const [row] = await db.select({
    id: classStudents.id,
    firstName: classStudents.firstName,
    lastName: classStudents.lastName,
    email: classStudents.email,
    classCode: classes.code,
    className: classes.name,
  }).from(classStudents)
    .innerJoin(classes, eq(classes.id, classStudents.classId))
    .where(condition)
    .limit(1)
  if (!row) return null
  return { kind: 'student', role: 'alumno', name: `${row.firstName} ${row.lastName}`, ...row }
}

/** Usuario de una sesión válida; null si la cuenta o el alumno ya no existen. */
export async function sessionUser(session: { kind: 'user' | 'student'; id: number }): Promise<SessionUser | null> {
  if (session.kind === 'student') return findStudent(eq(classStudents.id, session.id))
  const [row] = await db.select().from(users).where(eq(users.id, session.id)).limit(1)
  return row ? accountView(row) : null
}

// --- Clases (solo profesores) ---------------------------------------------------------

export interface ClassView {
  code: string
  name: string
  students: number
}

export async function createClass(teacherId: number, body: Record<string, unknown>): Promise<ClassView> {
  const name = field(body.name, 'el nombre de la clase', 80)
  const chosen = body.code === undefined || body.code === '' ? null : classCode(body.code)
  // El generado se reintenta si coincide con uno existente; el escrito por el profesor, no.
  for (let attempt = 0; attempt < (chosen ? 1 : 5); attempt++) {
    const code = chosen ?? generateClassCode()
    const [created] = await db.insert(classes)
      .values({ code, name, teacherId })
      .onConflictDoNothing({ target: classes.code })
      .returning({ code: classes.code, name: classes.name })
    if (created) return { ...created, students: 0 }
  }
  if (chosen) throw new CatalogError(409, 'Ese código de clase ya está en uso, elige otro')
  throw new CatalogError(503, 'No se pudo generar un código de clase, inténtalo de nuevo')
}

export async function listClasses(teacherId: number): Promise<ClassView[]> {
  return db.select({ code: classes.code, name: classes.name, students: count(classStudents.id) })
    .from(classes)
    .leftJoin(classStudents, eq(classStudents.classId, classes.id))
    .where(eq(classes.teacherId, teacherId))
    .groupBy(classes.id)
    .orderBy(asc(classes.createdAt), asc(classes.id))
}

async function ownedClassId(teacherId: number, code: unknown): Promise<number> {
  const [row] = await db.select({ id: classes.id }).from(classes)
    .where(and(eq(classes.code, classCode(code)), eq(classes.teacherId, teacherId)))
    .limit(1)
  // Misma respuesta si no existe o es de otro profesor: no se revela qué códigos hay.
  if (!row) throw new CatalogError(404, 'No tienes ninguna clase con ese código')
  return row.id
}

export interface StudentListItem {
  id: number
  firstName: string
  lastName: string
  email: string
}

export async function addStudent(teacherId: number, code: unknown, body: Record<string, unknown>): Promise<StudentListItem> {
  const classId = await ownedClassId(teacherId, code)
  const values = {
    classId,
    firstName: field(body.firstName, 'el nombre del alumno', 80),
    lastName: field(body.lastName, 'los apellidos del alumno', 120),
    email: email(body.email),
  }
  const [created] = await db.insert(classStudents)
    .values(values)
    .onConflictDoNothing({ target: [classStudents.classId, classStudents.email] })
    .returning({ id: classStudents.id, firstName: classStudents.firstName, lastName: classStudents.lastName, email: classStudents.email })
  if (!created) throw new CatalogError(409, 'Ya hay un alumno con ese correo en la clase')
  return created
}

export async function listStudents(teacherId: number, code: unknown): Promise<StudentListItem[]> {
  const classId = await ownedClassId(teacherId, code)
  return db.select({ id: classStudents.id, firstName: classStudents.firstName, lastName: classStudents.lastName, email: classStudents.email })
    .from(classStudents)
    .where(eq(classStudents.classId, classId))
    .orderBy(asc(classStudents.lastName), asc(classStudents.firstName))
}
