// Comprueba que el snapshot trackeado sirve para trabajar: recuento exacto por
// tabla, campos jsonb legibles y respuesta de los endpoints principales.
//
//   npm run db:snapshot:check
import { readFile } from 'node:fs/promises'
import { startFixtureDatabase } from '../tests/support/pglite.mjs'

const meta = JSON.parse(await readFile(new URL('../data/snapshot-meta.json', import.meta.url), 'utf8'))
const snapshot = new Blob([await readFile(new URL('../data/naturemaps-pglite.tar.gz', import.meta.url))])
const { pg, restore } = await startFixtureDatabase(undefined, { snapshot })

let failures = 0
try {
  console.log('Recuento de filas:')
  for (const [table, expected] of Object.entries(meta.filasPorTabla)) {
    const rows = await pg.query(`SELECT count(*)::bigint AS total FROM public."${table}"`)
    const actual = Number(rows.rows[0].total)
    if (actual !== expected) failures++
    console.log(`  ${actual === expected ? 'OK' : 'FALLA'}  ${table.padEnd(28)} ${actual} / ${expected}`)
  }

  const checks = [
    ['geometrías GeoJSON', `SELECT count(*)::int AS total FROM green_areas WHERE jsonb_typeof(geometry) = 'object'`, 807],
    ['rutas con path válido', `SELECT count(*)::int AS total FROM routes WHERE jsonb_typeof(path) = 'array' AND jsonb_array_length(path) >= 2`, 13],
    ['rutas catálogo: origen=user_id 1', `SELECT count(*)::int AS total FROM routes WHERE origen = 'Predeterminado' AND user_id = 1`, 13],
    ['rutas Usuario/Administración', `SELECT count(*)::int AS total FROM routes WHERE origen <> 'Predeterminado'`, 0],
    ['fichas editoriales', `SELECT count(*)::int AS total FROM editorial_articles WHERE length(body) > 0`, 39],
  ]
  for (const [label, sql, expected] of checks) {
    const total = (await pg.query(sql)).rows[0].total
    if (total !== expected) failures++
    console.log(`  ${total === expected ? 'OK' : 'FALLA'}  ${label.padEnd(28)} ${total} / ${expected}`)
  }

  const { app } = await import('../src/app.ts')
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  for (const path of ['/health', '/species', '/pois/nearby?lat=39.47&lon=-0.37', '/routes', '/green-areas', '/sources', '/sponsors', '/editorial', '/trees?limit=5']) {
    const res = await fetch(`${base}${path}`)
    const body = await res.text()
    if (!res.ok) failures++
    console.log(`  ${res.ok ? 'OK' : 'FALLA'}  GET ${path.padEnd(48)} ${res.status} (${body.length} bytes)`)
  }
  await new Promise((resolve) => server.close(resolve))
} finally {
  restore()
  await pg.close()
}

if (failures > 0) {
  console.error(`\n${failures} comprobación(es) fallaron.`)
  process.exitCode = 1
} else {
  console.log('\nSnapshot verificado: el backend funciona contra él sin consultar Neon.')
}
