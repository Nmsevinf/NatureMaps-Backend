import { sql } from 'drizzle-orm'
import { CatalogError } from './catalogError.js'
import { db } from '../db/index.js'
import { routeChain } from './routeGenerator.js'
import type { RoutePoint, RouteStop } from '../db/schema.js'

// Lectura del catálogo de rutas predefinidas. El listado es ligero (sin la
// geometría, que puede pesar cientos de KB) y el detalle la trae entera para
// que la ficha pinte el recorrido sin segunda petición.

type RouteRow = {
  id: number
  name: string
  theme: string
  shape: string
  lengthCategory: string
  distanceMeters: number
  durationSeconds: number
  startLatitude: number
  startLongitude: number
  description: string
  stops: RouteStop[]
  path: RoutePoint[] | null
  stopsCount: number
  userId: number
  origin: string
}

// El driver entrega el jsonb ya parseado, así que se usa tal cual.

function routeSummary(row: RouteRow) {
  return {
    id: row.id,
    name: row.name,
    theme: row.theme,
    shape: row.shape,
    lengthCategory: row.lengthCategory,
    distanceMeters: row.distanceMeters,
    durationSeconds: row.durationSeconds,
    start: { latitude: row.startLatitude, longitude: row.startLongitude },
    description: row.description,
    stopsCount: row.stopsCount,
    userId: row.userId,
    origin: row.origin,
  }
}

function routeDetail(row: RouteRow) {
  return {
    ...routeSummary(row),
    stops: row.stops,
    path: row.path ?? [],
  }
}

export async function listRoutes() {
  const result = await db.execute<RouteRow>(sql`
    select id, name, theme, shape, length_category as "lengthCategory",
      distance_meters as "distanceMeters", duration_seconds as "durationSeconds",
      start_latitude as "startLatitude", start_longitude as "startLongitude",
      description, stops, null::jsonb as path,
      jsonb_array_length(stops)::int as "stopsCount",
      user_id as "userId", origen as origin
    from routes order by distance_meters asc
  `)
  return { total: result.rows.length, routes: result.rows.map(routeSummary) }
}

export async function getRoute(id: number) {
  const row = (await db.execute<RouteRow>(sql`
    select id, name, theme, shape, length_category as "lengthCategory",
      distance_meters as "distanceMeters", duration_seconds as "durationSeconds",
      start_latitude as "startLatitude", start_longitude as "startLongitude",
      description, stops, path,
      jsonb_array_length(stops)::int as "stopsCount",
      user_id as "userId", origen as origin
    from routes where id = ${id} limit 1
  `)).rows[0]
  return row ? routeDetail(row) : null
}

/** Tipos aceptados para modificar una ruta propia. La forma no se edita. */
export type RouteUpdate = {
  name: string
  theme: string
  description: string
  stops: RouteStop[]
}

function categoryFor(meters: number): string {
  if (meters < 4000) return 'corta'
  if (meters < 8000) return 'media'
  return 'larga'
}

/** Validación de dominio y permisos: el controlador solo parsea y responde. */
function validateChanges(changes: RouteUpdate) {
  if (typeof changes?.name !== 'string' || !changes.name.trim()) throw new CatalogError(400, 'El nombre es obligatorio')
  if (typeof changes?.theme !== 'string' || !['botanica', 'cultural', 'mixta', 'sponsor'].includes(changes.theme)) {
    throw new CatalogError(400, 'Tema no válido')
  }
  if (typeof changes?.description !== 'string' || !changes.description.trim()) {
    throw new CatalogError(400, 'La descripción es obligatoria')
  }
  if (!Array.isArray(changes?.stops) || changes.stops.length < 2) {
    throw new CatalogError(400, 'La ruta necesita al menos dos paradas')
  }
  const kinds = ['planta', 'poi', 'sponsor']
  for (const stop of changes.stops) {
    if (typeof stop !== 'object' || stop === null || !kinds.includes(stop.kind)
      || typeof stop.id !== 'number' || !Number.isFinite(stop.id)
      || typeof stop.name !== 'string' || !stop.name.trim()
      || typeof stop.latitude !== 'number' || !Number.isFinite(stop.latitude) || stop.latitude < -90 || stop.latitude > 90
      || typeof stop.longitude !== 'number' || !Number.isFinite(stop.longitude) || stop.longitude < -180 || stop.longitude > 180
      || (stop.speciesId !== null && (typeof stop.speciesId !== 'number' || !Number.isFinite(stop.speciesId)))) {
      throw new CatalogError(400, 'Parada no válida: kind, id, name, latitude/longitude y speciesId')
    }
  }
}

async function editableRoute(id: number) {
  const route = await getRoute(id)
  if (!route) throw new CatalogError(404, 'Ruta no encontrada')
  if (!canEditRoute(route.origin)) throw new CatalogError(403, 'Solo se pueden modificar rutas del usuario')
  return route
}

/** Guarda los cambios de una ruta: nombre, tema y paradas. El recorrido se
 *  recalcula con Valhalla para que el mapa refleje exactamente lo editable. */
export async function updateRoute(id: number, changes: RouteUpdate) {
  validateChanges(changes)
  const existing = await editableRoute(id)
  const first = changes.stops[0]!
  const stops = changes.stops.map((stop) => ({ latitude: stop.latitude, longitude: stop.longitude }))
  // Circular cierra anillo (1ª parada al final); lineal NO. `shape` no cambia.
  const waypoints = existing.shape === 'lineal'
    ? stops
    : [...stops, { latitude: first.latitude, longitude: first.longitude }]
  const routed = await routeChain(waypoints)
  await db.execute(sql`
    update routes set
      name = ${changes.name.trim()}, theme = ${changes.theme},
      description = ${changes.description.trim()},
      stops = ${JSON.stringify(changes.stops)}::jsonb,
      path = ${JSON.stringify(routed.path)}::jsonb,
      distance_meters = ${routed.distanceMeters}, duration_seconds = ${routed.durationSeconds},
      start_latitude = ${first.latitude}, start_longitude = ${first.longitude},
      length_category = ${categoryFor(routed.distanceMeters)}, generated_at = now()
    where id = ${id}
  `)
  return getRoute(id)
}

/** Borrado permanente de una ruta (solo las del usuario). */
export async function deleteRoute(id: number): Promise<void> {
  await editableRoute(id)
  await db.execute(sql`delete from routes where id = ${id}`)
}

/** Usuarios hardcodeados hasta que exista login. */
export const USER_IDS = { admin: 0, catalog: 1, current: 2 } as const

/** Solo las rutas creadas por el usuario se pueden editar o borrar. */
export function canEditRoute(origin: string): boolean { return origin === 'Usuario' }

/** Tramo de acceso desde la ubicación actual hasta el inicio de la ruta.
 *  No modifica el recorrido guardado: solo devuelve la polilínea de entrada. */
export async function routeAccess(id: number, from: { latitude: number, longitude: number }) {
  const route = await getRoute(id)
  if (!route || route.stops.length === 0) return null
  const first = route.stops[0]
  if (!first) return null
  const routed = await routeChain([
    { latitude: from.latitude, longitude: from.longitude },
    { latitude: first.latitude, longitude: first.longitude },
  ])
  return {
    path: routed.path,
    distanceMeters: routed.distanceMeters,
    durationSeconds: routed.durationSeconds,
    start: { latitude: first.latitude, longitude: first.longitude },
  }
}
