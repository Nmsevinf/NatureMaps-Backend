import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { startFixtureDatabase } from '../tests/support/pglite.mjs'

const root = new URL('../', import.meta.url)
const input = process.argv[2]
if (!input) throw new Error('Indica la ruta del SQL completo de species_flowering_periods.')
const dataPath = new URL('data/naturemaps-pglite.tar.gz', root)
const metaPath = new URL('data/snapshot-meta.json', root)
const sourcePath = new URL('data/species_flowering_periods_snapshot.sql', root)
const sourceSql = await readFile(input, 'utf8')
if (!/insert\s+into\s+["']?species_flowering_periods["']?/i.test(sourceSql)) {
  throw new Error('El archivo no contiene INSERT de species_flowering_periods.')
}

const overlaySql = [
  '-- Reemplazo completo de los periodos de floracion del snapshot local.',
  'TRUNCATE TABLE public.species_flowering_periods RESTART IDENTITY;',
  sourceSql.trim(),
  "SELECT setval(pg_get_serial_sequence('public.species_flowering_periods', 'id'), (SELECT COALESCE(MAX(id), 1) FROM public.species_flowering_periods), EXISTS (SELECT 1 FROM public.species_flowering_periods));",
  '',
].join('\n')

const snapshot = await readFile(dataPath)
const meta = JSON.parse(await readFile(metaPath, 'utf8'))
const { pg, restore } = await startFixtureDatabase(undefined, { snapshot: new Blob([snapshot]) })
try {
  await pg.exec('BEGIN')
  await pg.exec(overlaySql)
  const audit = (await pg.query(`SELECT
    count(*)::int AS total,
    count(DISTINCT id)::int AS distinct_ids,
    count(*) FILTER (WHERE start_month NOT BETWEEN 1 AND 12 OR end_month NOT BETWEEN 1 AND 12)::int AS invalid_months,
    count(*) FILTER (WHERE source_name IS NULL OR btrim(source_name) = '' OR source_url IS NULL OR btrim(source_url) = '')::int AS missing_sources
    FROM species_flowering_periods`)).rows[0]
  const orphaned = Number((await pg.query(`SELECT count(*)::int AS total FROM species_flowering_periods fp
    LEFT JOIN species s ON s.id=fp.species_id WHERE s.id IS NULL`)).rows[0].total)
  if (audit.total === 0 || audit.total !== audit.distinct_ids || audit.invalid_months || audit.missing_sources || orphaned) {
    throw new Error(`Validacion fallida: ${JSON.stringify({ ...audit, orphaned })}`)
  }
  await pg.exec('COMMIT')

  const blob = await pg.dumpDataDir('gzip')
  const bytes = Buffer.from(await blob.arrayBuffer())
  await writeFile(sourcePath, overlaySql)
  meta.generadoEn = new Date().toISOString()
  meta.origen = 'Neon + data/species_enrichments_snapshot.sql + data/species_flowering_periods_snapshot.sql'
  meta.filasPorTabla.species_flowering_periods = audit.total
  meta.bytes = bytes.length
  meta.sha256 = createHash('sha256').update(bytes).digest('hex')
  await writeFile(dataPath, bytes)
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`)
  console.log(JSON.stringify({ ...audit, orphaned, bytes: meta.bytes, sha256: meta.sha256 }, null, 2))
} catch (error) {
  try { await pg.exec('ROLLBACK') } catch {}
  throw error
} finally {
  restore()
  await pg.close()
}
