import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { startFixtureDatabase } from '../tests/support/pglite.mjs'
import { fetchImageMetadata } from '../src/services/wikimedia.js'

const root = new URL('../', import.meta.url)
const dataPath = new URL('data/naturemaps-pglite.tar.gz', root)
const metaPath = new URL('data/snapshot-meta.json', root)
const names = ['Pyrus communis', 'Crataegus laevigata', 'Euonymus europaeus', 'Ficus carica',
  'Celtis australis', 'Mespilus germanica']

const { pg, restore } = await startFixtureDatabase(undefined, { snapshot: new Blob([await readFile(dataPath)]) })
try {
  const rows = (await pg.query(`SELECT e.id, s.scientific_name AS "scientificName", e.image_url AS "imageUrl",
    e.image_source_url AS "imageSourceUrl" FROM species_enrichments e
    JOIN species s ON s.id=e.species_id WHERE s.scientific_name = ANY($1) ORDER BY s.scientific_name`, [names])).rows
  if (rows.length !== names.length) throw new Error(`Esperaba ${names.length} especies, encontré ${rows.length}`)

  const currentUrls = new Set(rows.map((row) => row.imageUrl))
  await pg.exec('BEGIN')
  const updated = []
  for (const row of rows) {
    const refreshed = await fetchImageMetadata(row.imageUrl, 'en', row.imageSourceUrl)
    if (!refreshed.licenseVerified || !refreshed.author || !refreshed.license || !refreshed.licenseUrl
      || !refreshed.attribution || !refreshed.url) {
      throw new Error(`Commons no devolvió una URL canónica con créditos para ${row.scientificName}`)
    }
    currentUrls.delete(row.imageUrl)
    if (currentUrls.has(refreshed.url)) throw new Error(`URL repetida al actualizar ${row.scientificName}`)
    await pg.query(`UPDATE species_enrichments SET image_url=$1,image_source_url=$2,image_author=$3,
      image_license=$4,image_license_url=$5,image_attribution=$6 WHERE id=$7`,
    [refreshed.url, refreshed.sourceUrl, refreshed.author, refreshed.license, refreshed.licenseUrl,
      refreshed.attribution, row.id])
    updated.push({ species: row.scientificName, url: refreshed.url })
  }
  await pg.exec('COMMIT')
  const blob = await pg.dumpDataDir('gzip')
  const bytes = Buffer.from(await blob.arrayBuffer())
  const meta = JSON.parse(await readFile(metaPath, 'utf8'))
  meta.generadoEn = new Date().toISOString()
  meta.bytes = bytes.length
  meta.sha256 = createHash('sha256').update(bytes).digest('hex')
  await writeFile(dataPath, bytes)
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`)
  console.log(JSON.stringify(updated, null, 2))
  execFileSync(process.execPath, ['scripts/repair-snapshot-enrichments.mjs'], { stdio: 'inherit' })
} catch (error) {
  try { await pg.exec('ROLLBACK') } catch {}
  throw error
} finally {
  restore()
  await pg.close()
}
