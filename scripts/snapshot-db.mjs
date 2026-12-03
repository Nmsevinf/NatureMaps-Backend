// Regenera el snapshot local de PGlite con TODOS los datos de Neon.
//
//   npm run db:snapshot
//
// Necesita `pg_dump` instalado y DATABASE_URL en .env. Usa la conexión directa
// (sin -pooler), porque pg_dump no funciona a través del pooler. El resultado
// es data/naturemaps-pglite.tar.gz: un dataDir de PGlite comprimido, listo para
// arrancar el backend sin red con `npm run dev:snapshot`.
//
// El esquema no se vuelca de Neon: ya está en las migraciones de drizzle/. Solo
// se copian los datos, y se comprueba que el número de filas de cada tabla
// coincide con el de la base de origen antes de escribir el snapshot.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import dotenv from 'dotenv'
import { PGlite } from '@electric-sql/pglite'

const ROOT = new URL('../', import.meta.url)

dotenv.config({ path: new URL('.env', ROOT) })
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('Falta DATABASE_URL en .env (cadena de Neon).')

// pg_dump necesita la conexión directa: el pooler no soporta las órdenes de
// sesión que usa la utilidad. La URL de Vercel ya viene sin el sufijo -pooler.
const directUrl = databaseUrl.replace('-pooler.', '.')
if (directUrl === databaseUrl && new URL(databaseUrl).hostname.includes('neon.tech')) {
  console.log('Aviso: la URL no parece ser del pooler; confirmando que pg_dump pueda conectar.')
}

// Esta tabla existe en Neon pero no tiene migración en drizzle/ (la gestiona la
// funcionalidad de mapas offline). Está vacía, pero se crea para que un futuro
// volcado con filas no falle al cargarse en PGlite.
const OFFLINE_MAPS_DDL = `
CREATE TABLE IF NOT EXISTS public.offline_maps (
  code text PRIMARY KEY,
  sha256 text NOT NULL,
  byte_length integer NOT NULL,
  bounds jsonb NOT NULL,
  min_zoom integer NOT NULL,
  max_zoom integer NOT NULL,
  source_url text NOT NULL,
  archive_base64 text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);
`

function psqlArgs(sql) {
  return [directUrl, '-X', '-q', '-At', '-c', sql]
}

async function tableNames() {
  const out = execFileSync('psql', psqlArgs(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  ), { encoding: 'utf8' })
  return out.trim().split('\n').filter(Boolean)
}

async function sourceCounts(tables) {
  const union = tables.map((table) =>
    `SELECT '${table}' AS tabla, count(*) FROM public."${table}"`,
  ).join(' UNION ALL ')
  const out = execFileSync('psql', psqlArgs(union), { encoding: 'utf8' })
  return Object.fromEntries(out.trim().split('\n').filter(Boolean).map((line) => {
    const [table, count] = line.split('|')
    return [table, Number(count)]
  }))
}

async function localCounts(pg, tables) {
  const counts = {}
  for (const table of tables) {
    const rows = await pg.query(`SELECT count(*)::bigint AS total FROM public."${table}"`)
    counts[table] = Number(rows.rows[0].total)
  }
  return counts
}

const workDir = await mkdtemp(join(tmpdir(), 'naturemaps-snapshot-'))
let pg
try {
  const dumpPath = join(workDir, 'data.sql')
  console.log('Descargando datos de Neon con pg_dump…')
  execFileSync('pg_dump', [
    directUrl,
    '--data-only',
    '--column-inserts',
    '--exclude-schema=drizzle', // las migraciones ya las aplica PGlite
    '--no-owner',
    '--no-privileges',
    '--no-tablespaces',
    '--no-unlogged-table-data',
    '--file', dumpPath,
  ], { stdio: 'inherit' })

  const tables = await tableNames()
  const expected = await sourceCounts(tables)
  console.log(`Tablas en Neon: ${tables.length}. Filas: ${Object.values(expected).reduce((a, b) => a + b, 0).toLocaleString('es-ES')}.`)

  console.log('Aplicando migraciones en PGlite…')
  pg = new PGlite(join(workDir, 'pgdata'))
  await pg.waitReady
  const journal = JSON.parse(await readFile(new URL('drizzle/meta/_journal.json', ROOT), 'utf8'))
  for (const entry of journal.entries) {
    await pg.exec(await readFile(new URL(`drizzle/${entry.tag}.sql`, ROOT), 'utf8'))
  }
  await pg.exec(OFFLINE_MAPS_DDL)

  console.log('Cargando el volcado en PGlite…')
  const sql = (await readFile(dumpPath, 'utf8'))
    .split('\n')
    .filter((line) => !line.startsWith('\\')) // \restrict y \unrestrict son de psql
    .join('\n')
  await pg.exec(sql)

  // El catálogo local incluye 370 enriquecimientos curatoriales. Reemplazamos
  // los de Neon con la fuente versionada para que regenerar el snapshot no los
  // pierda ni devuelva los textos/fotos que ya se corrigieron.
  const enrichmentSource = new URL('data/species_enrichments_snapshot.sql', ROOT)
  await pg.exec(await readFile(enrichmentSource, 'utf8'))
  expected.species_enrichments = Number((await pg.query(
    'SELECT count(*)::int AS total FROM public.species_enrichments',
  )).rows[0].total)

  const floweringSource = new URL('data/species_flowering_periods_snapshot.sql', ROOT)
  await pg.exec(await readFile(floweringSource, 'utf8'))
  expected.species_flowering_periods = Number((await pg.query(
    'SELECT count(*)::int AS total FROM public.species_flowering_periods',
  )).rows[0].total)

  const actual = await localCounts(pg, tables)
  const bad = tables.filter((table) => actual[table] !== expected[table])
  for (const table of tables) {
    console.log(`  ${table.padEnd(28)} ${String(actual[table]).padStart(8)} / ${expected[table]}`)
  }
  if (bad.length > 0) {
    throw new Error(`Recuento distinto en: ${bad.join(', ')}. No se escribirá el snapshot.`)
  }

  const blob = await pg.dumpDataDir('gzip')
  const snapshot = Buffer.from(await blob.arrayBuffer())
  const dataDir = new URL('data/', ROOT)
  await mkdir(dataDir, { recursive: true })
  await writeFile(new URL('naturemaps-pglite.tar.gz', dataDir), snapshot)

  const meta = {
    generadoEn: new Date().toISOString(),
    origen: 'Neon + datos curatoriales versionados en data/',
    servidor: execFileSync('psql', psqlArgs('SHOW server_version'), { encoding: 'utf8' }).trim(),
    filasPorTabla: expected,
    bytes: snapshot.length,
    sha256: createHash('sha256').update(snapshot).digest('hex'),
  }
  await writeFile(new URL('snapshot-meta.json', dataDir), `${JSON.stringify(meta, null, 2)}\n`)
  console.log(`\nSnapshot escrito: data/naturemaps-pglite.tar.gz (${(snapshot.length / 1024 / 1024).toFixed(1)} MB).`)
} finally {
  if (pg && !pg.closed) await pg.close()
  await rm(workDir, { recursive: true, force: true })
}
