import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import { db } from '../db/index.js'
import { classes, routes, species, studentPlants, type RouteStop } from '../db/schema.js'
import { CatalogError } from './catalogError.js'
import type { StudentView } from './auth.js'
import { cluesFor, genericClues, sameSpecies } from './routeClues.js'

// Recorrido del alumno (modo educativo): la ruta de su clase con una misión por cada parada de
// planta. Cada misión da pistas por rasgos (sin decir el nombre) y se valida con tres
// comprobaciones: cercanía (GPS), foto identificada y confirmar el rasgo observado. Si falla
// el GPS o la foto, hay un modo «por observación». El modo demo simula el resultado para probar
// sin salir del aula. Las fotos no llegan nunca aquí: solo el resultado.

export const PROXIMITY_METERS = 40
export const POINTS_PER_PLANT = 10

export type Method = 'foto' | 'observacion' | 'demo'

interface StopView {
  position: number
  kind: RouteStop['kind']
  name: string
  latitude: number
  longitude: number
  mission: boolean
  discovered: boolean
  method: Method | null
  clues: string[]
  observation: { question: string, options: string[] } | null
  traits: string[]
  fact: string | null
  commonName: string | null
  scientificName: string | null
}

export interface StudentRoute {
  hasRoute: boolean
  className: string
  routeName: string | null
  description: string | null
  distanceMeters: number | null
  durationSeconds: number | null
  start: { latitude: number, longitude: number } | null
  path: { latitude: number, longitude: number }[]
  stops: StopView[]
  progress: { found: number, total: number }
  points: number
  proximityMeters: number
}

export interface ValidationResult {
  validated: boolean
  reason: 'ok' | 'otra_planta' | 'lejos' | 'rasgo_incorrecto' | 'ya_descubierta'
  stop: StopView
  points: number
  newPoints: number
}

function metersBetween(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const radians = (value: number) => value * Math.PI / 180
  const dLat = radians(bLat - aLat)
  const dLon = radians(bLon - aLon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(aLat)) * Math.cos(radians(bLat)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

async function studentRouteRow(student: StudentView) {
  const [klass] = await db.select({ id: classes.id, routeId: classes.routeId }).from(classes).where(eq(classes.code, student.classCode)).limit(1)
  if (!klass) throw new CatalogError(404, 'Tu clase ya no existe')
  const route = klass.routeId === null ? null : (await db.select().from(routes).where(eq(routes.id, klass.routeId)).limit(1))[0] ?? null
  return { classId: klass.id, route }
}

async function speciesNames(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map()
  const rows = await db.select({ id: species.id, name: species.scientificName }).from(species).where(inArray(species.id, ids))
  return new Map(rows.map((row) => [row.id, row.name]))
}

function stopView(stop: RouteStop, position: number, scientific: string | null, found: { method: Method } | undefined): StopView {
  const mission = stop.kind === 'planta'
  const known = mission ? cluesFor(scientific, stop.name) : null
  const data = known ?? genericClues(position)
  const discovered = found !== undefined
  return {
    position,
    kind: stop.kind,
    // La misión no revela el nombre hasta que se descubre la planta.
    name: mission && !discovered ? `Parada ${position}` : stop.name,
    latitude: stop.latitude,
    longitude: stop.longitude,
    mission,
    discovered,
    method: found?.method ?? null,
    clues: mission ? [...data.clues] : [],
    observation: mission ? { question: data.observation.question, options: data.observation.options } : null,
    traits: mission && discovered ? [...data.traits] : [],
    fact: mission && discovered ? data.fact : null,
    commonName: mission && discovered ? (known?.commonName ?? null) : null,
    scientificName: mission && discovered ? scientific : null,
  }
}

async function buildRoute(student: StudentView): Promise<{ view: StudentRoute, classId: number, stops: RouteStop[], names: Map<number, string> }> {
  const { classId, route } = await studentRouteRow(student)
  const mine = await db.select().from(studentPlants).where(eq(studentPlants.studentId, student.id))
  const points = mine.length * POINTS_PER_PLANT
  if (!route) {
    return {
      classId, stops: [], names: new Map(),
      view: { hasRoute: false, className: student.className, routeName: null, description: null, distanceMeters: null, durationSeconds: null, start: null, path: [], stops: [], progress: { found: 0, total: 0 }, points, proximityMeters: PROXIMITY_METERS },
    }
  }
  const ids = route.stops.map((stop) => stop.speciesId).filter((id): id is number => id !== null)
  const names = await speciesNames(ids)
  const byStop = new Map(mine.filter((row) => row.stopPosition !== null).map((row) => [row.stopPosition as number, row]))
  const stops = route.stops.map((stop, index) => stopView(stop, index + 1, stop.speciesId === null ? null : names.get(stop.speciesId) ?? null, byStop.get(index + 1) as { method: Method } | undefined))
  const missions = stops.filter((stop) => stop.mission)
  return {
    classId, stops: route.stops, names,
    view: {
      hasRoute: true,
      className: student.className,
      routeName: route.name,
      description: route.description,
      distanceMeters: route.distanceMeters,
      durationSeconds: route.durationSeconds,
      start: { latitude: route.startLatitude, longitude: route.startLongitude },
      path: route.path,
      stops,
      progress: { found: missions.filter((stop) => stop.discovered).length, total: missions.length },
      points,
      proximityMeters: PROXIMITY_METERS,
    },
  }
}

export async function getStudentRoute(student: StudentView): Promise<StudentRoute> {
  return (await buildRoute(student)).view
}

function positionOf(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1) throw new CatalogError(400, 'La parada no es válida')
  return number
}

function coordinate(value: unknown, min: number, max: number): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new CatalogError(400, 'La posición no es válida')
  return value
}

function methodOf(value: unknown): Method {
  if (value === 'foto' || value === 'observacion' || value === 'demo') return value
  throw new CatalogError(400, 'El método de validación no es válido')
}

/**
 * Valida una parada. `foto`: cerca (≤40 m) y planta identificada = la de la parada.
 * `observacion`: confirma el rasgo (opción correcta); la posición es opcional (plan B sin GPS).
 * `demo`: el resultado lo simula el navegador (`result: 'es' | 'otra'`); sin GPS ni foto.
 */
export async function validateStop(student: StudentView, rawPosition: unknown, body: Record<string, unknown>): Promise<ValidationResult> {
  const position = positionOf(rawPosition)
  const method = methodOf(body.method)
  const { view, classId, stops, names } = await buildRoute(student)
  if (!view.hasRoute) throw new CatalogError(409, 'Tu clase aún no tiene una ruta')
  const stop = stops[position - 1]
  const current = view.stops[position - 1]
  if (!stop || !current) throw new CatalogError(404, 'Esa parada no existe')
  if (!current.mission) throw new CatalogError(409, 'Esa parada no es una misión: solo se descubren las plantas')
  const result = (validated: boolean, reason: ValidationResult['reason'], extra: Partial<ValidationResult> = {}): ValidationResult =>
    ({ validated, reason, stop: current, points: view.points, newPoints: 0, ...extra })
  if (current.discovered) return result(true, 'ya_descubierta')

  const scientific = stop.speciesId === null ? null : names.get(stop.speciesId) ?? null
  const known = cluesFor(scientific, stop.name) ?? { ...genericClues(position), commonName: null }
  const latitude = coordinate(body.latitude, -90, 90)
  const longitude = coordinate(body.longitude, -180, 180)
  const located = latitude !== null && longitude !== null
  const near = located && metersBetween(latitude, longitude, stop.latitude, stop.longitude) <= PROXIMITY_METERS

  if (method === 'foto') {
    if (!located || !near) return result(false, 'lejos')
    const identified = typeof body.scientificName === 'string' ? body.scientificName.trim() : ''
    const expected = scientific ?? stop.name
    if (identified === '' || !sameSpecies(identified, expected)) return result(false, 'otra_planta')
  } else if (method === 'observacion') {
    if (located && !near) return result(false, 'lejos')
    if (body.answer !== known.observation.correctIndex) return result(false, 'rasgo_incorrecto')
  } else if (body.result !== 'es') {
    return result(false, 'otra_planta')
  }

  const scientificName = scientific ?? stop.name
  const commonName = 'commonName' in known ? known.commonName : null
  // Si ya había identificado esa planta por libre, la fila pasa a ser la de la parada (sin sumar puntos otra vez).
  const free = await db.select({ id: studentPlants.id }).from(studentPlants)
    .where(and(eq(studentPlants.studentId, student.id), eq(studentPlants.scientificName, scientificName), isNull(studentPlants.stopPosition))).limit(1)
  if (free[0]) {
    await db.update(studentPlants).set({ stopPosition: position, commonName, speciesId: stop.speciesId, method }).where(eq(studentPlants.id, free[0].id))
  } else {
    await db.insert(studentPlants).values({ classId, studentId: student.id, stopPosition: position, scientificName, commonName, speciesId: stop.speciesId, method }).onConflictDoNothing()
  }
  const after = await getStudentRoute(student)
  return { validated: true, reason: 'ok', stop: after.stops[position - 1] as StopView, points: after.points, newPoints: after.points - view.points }
}

/** Reinicia la ruta del alumno: borra las plantas que descubrió en sus paradas. Las identificadas por libre se conservan. */
export async function resetRoute(student: StudentView): Promise<StudentRoute> {
  await db.delete(studentPlants).where(and(eq(studentPlants.studentId, student.id), isNotNull(studentPlants.stopPosition)))
  return getStudentRoute(student)
}

export interface IdentifiedPlant {
  scientificName: string
  commonName: string | null
  method: Method
  stopPosition: number | null
  foundAt: string
}

export async function listPlants(student: StudentView): Promise<{ plants: IdentifiedPlant[], points: number }> {
  const rows = await db.select().from(studentPlants).where(eq(studentPlants.studentId, student.id)).orderBy(asc(studentPlants.foundAt), asc(studentPlants.id))
  return {
    plants: rows.map((row) => ({ scientificName: row.scientificName, commonName: row.commonName, method: row.method as Method, stopPosition: row.stopPosition, foundAt: row.foundAt.toISOString() })),
    points: rows.length * POINTS_PER_PLANT,
  }
}

/** Añade una planta identificada por libre (cámara). Repetirla no suma puntos de nuevo. */
export async function addPlant(student: StudentView, body: Record<string, unknown>): Promise<{ added: boolean, plants: IdentifiedPlant[], points: number }> {
  const scientificName = typeof body.scientificName === 'string' ? body.scientificName.trim() : ''
  if (scientificName === '' || scientificName.length > 120) throw new CatalogError(400, 'Falta el nombre de la planta')
  const commonRaw = typeof body.commonName === 'string' ? body.commonName.trim() : ''
  const method = methodOf(body.method === undefined ? 'foto' : body.method)
  const { classId } = await studentRouteRow(student)
  const known = await db.select({ id: studentPlants.id }).from(studentPlants)
    .where(and(eq(studentPlants.studentId, student.id), eq(studentPlants.scientificName, scientificName))).limit(1)
  if (known.length === 0) {
    await db.insert(studentPlants).values({ classId, studentId: student.id, stopPosition: null, scientificName, commonName: commonRaw === '' ? null : commonRaw.slice(0, 120), speciesId: null, method }).onConflictDoNothing()
  }
  return { added: known.length === 0, ...await listPlants(student) }
}
