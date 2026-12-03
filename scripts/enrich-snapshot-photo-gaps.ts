import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { startFixtureDatabase } from '../tests/support/pglite.mjs'
import { USER_AGENT, fetchImageMetadata, parseImageCredits, plainText, type EnrichmentImage } from '../src/services/wikimedia.js'

const root = new URL('../', import.meta.url)
const dataPath = new URL('data/naturemaps-pglite.tar.gz', root)
const metaPath = new URL('data/snapshot-meta.json', root)
const missingImageTerms = /(?:illustration|range|distribution|map|diagram|chart|logo|coat[_ -]of[_ -]arms|flag|icon|symbol)/i
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Missing = { id: number; scientificName: string; sourceUrl: string }
type CommonsCandidate = { image: EnrichmentImage; title: string; description: string }

function normalizedTitle(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/_/g, ' ')
}

function photoLike(title: string, description: string, categories: string[]) {
  const file = title.replace(/^File:/i, '')
  if (!/\.(?:jpe?g|webp)$/i.test(file) || missingImageTerms.test(file)) return false
  if (missingImageTerms.test(description)) return false
  if (categories.some((category) => missingImageTerms.test(category))) return false
  return true
}

async function json(url: URL): Promise<Record<string, any> | null> {
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20000) })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Wikimedia devolvió HTTP ${response.status}`)
  return await response.json() as Record<string, any>
}

function fileNameFromImage(url: string) {
  try { return decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '') }
  catch { return '' }
}

async function fromWikipedia(missing: Missing, occupied: Set<string>): Promise<EnrichmentImage | null> {
  let page: URL
  try { page = new URL(missing.sourceUrl) } catch { return null }
  const language = page.hostname.split('.')[0]
  if (!['es', 'en', 'ca'].includes(language)) return null
  const slug = page.pathname.split('/wiki/')[1]
  if (!slug) return null
  const summaryUrl = new URL(`https://${language}.wikipedia.org/api/rest_v1/page/summary/${slug}`)
  const summary = await json(summaryUrl)
  const thumbnail = summary?.thumbnail?.source
  if (typeof thumbnail !== 'string') return null
  const name = fileNameFromImage(thumbnail)
  if (missingImageTerms.test(name)) return null
  const credits = await fetchImageMetadata(thumbnail, language, missing.sourceUrl)
  if (!credits.licenseVerified || !credits.author || !credits.license || !credits.licenseUrl
    || !credits.attribution || occupied.has(credits.url)) return null
  return credits
}

async function commonsSearch(missing: Missing, occupied: Set<string>): Promise<CommonsCandidate | null> {
  let articleTitle = ''
  try { articleTitle = decodeURIComponent(new URL(missing.sourceUrl).pathname.split('/wiki/')[1] ?? '').replaceAll('_', ' ') }
  catch { /* use scientificName */ }
  const genus = missing.scientificName.split(/\s+/)[0] ?? missing.scientificName
  const searchTerms = [...new Set([articleTitle, missing.scientificName, genus].filter(Boolean))]
  for (const term of searchTerms) {
    const api = new URL('https://commons.wikimedia.org/w/api.php')
    for (const [key, value] of Object.entries({ action: 'query', format: 'json', generator: 'search',
      gsrnamespace: '6', gsrlimit: '30', gsrsearch: `"${term}" filetype:bitmap`, prop: 'imageinfo|categories',
      iiprop: 'url|extmetadata', iiurlwidth: '960', cllimit: 'max' })) api.searchParams.set(key, value)
    const result = await json(api)
    const pages = Object.values(result?.query?.pages ?? {}) as Record<string, any>[]
    for (const page of pages) {
      const info = page.imageinfo?.[0]
      if (!info) continue
      const description = plainText(info.extmetadata?.ImageDescription?.value) ?? ''
      const categories = (page.categories ?? []).map((category: { title: string }) => category.title)
      if (!photoLike(page.title, description, categories)) continue

      const searchable = normalizedTitle(`${page.title} ${description} ${categories.join(' ')}`)
      const species = normalizedTitle(missing.scientificName)
      const article = normalizedTitle(articleTitle)
      // A file must be categorized for or explicitly name the species. Genus-level records
      // such as "Pinus sp" may use a genus-identified file, never a different named species.
      const taxonMatch = searchable.includes(species)
        || (species.includes(' sp') && searchable.includes(normalizedTitle(genus)))
        || (article && searchable.includes(article))
      if (!taxonMatch) continue

      const image = parseImageCredits(info, info.thumburl ?? info.url, missing.sourceUrl)
      if (!image?.licenseVerified || !image.author || !image.license || !image.licenseUrl
        || !image.attribution || occupied.has(image.url)) continue
      return { image, title: page.title, description }
    }
    await delay(350)
  }
  return null
}

const snapshot = await readFile(dataPath)
const meta = JSON.parse(await readFile(metaPath, 'utf8'))
const fixture = await startFixtureDatabase(undefined, { snapshot: new Blob([snapshot]) })
try {
  const missing = (await fixture.pg.query(`SELECT e.id, s.scientific_name AS "scientificName", e.source_url AS "sourceUrl"
    FROM species_enrichments e JOIN species s ON s.id=e.species_id
    WHERE e.image_url IS NULL ORDER BY e.id`)).rows as Missing[]
  const occupiedRows = (await fixture.pg.query(`SELECT image_url FROM species_enrichments WHERE image_url IS NOT NULL`)).rows as { image_url: string }[]
  const occupied = new Set(occupiedRows.map((row) => row.image_url))
  const unresolved: string[] = []
  const assigned: Array<{ name: string; source: string }> = []

  await fixture.pg.exec('BEGIN')
  for (const item of missing) {
    try {
      let photo = await fromWikipedia(item, occupied)
      if (!photo) {
        const candidate = await commonsSearch(item, occupied)
        photo = candidate?.image ?? null
      }
      if (!photo) {
        unresolved.push(item.scientificName)
        continue
      }
      const update = await fixture.pg.query(`UPDATE species_enrichments SET image_url=$1,image_source_url=$2,
        image_author=$3,image_license=$4,image_license_url=$5,image_attribution=$6 WHERE id=$7 AND image_url IS NULL RETURNING id`,
      [photo.url, photo.sourceUrl, photo.author, photo.license, photo.licenseUrl, photo.attribution, item.id])
      if (update.rows.length !== 1) throw new Error(`No se guardó la foto para ${item.scientificName}`)
      occupied.add(photo.url)
      assigned.push({ name: item.scientificName, source: photo.sourceUrl })
    } catch (error) {
      console.error(`Falló ${item.scientificName}: ${error instanceof Error ? error.message : error}`)
      unresolved.push(item.scientificName)
    }
    await delay(250)
  }

  if (unresolved.length) {
    await fixture.pg.exec('ROLLBACK')
    throw new Error(`No se encontraron fotos verificables para ${[...new Set(unresolved)].join(', ')}`)
  }
  await fixture.pg.exec('COMMIT')
  const imageCount = Number((await fixture.pg.query('SELECT count(*)::int AS total FROM species_enrichments WHERE image_url IS NOT NULL')).rows[0].total)
  if (imageCount !== 370) throw new Error(`El snapshot queda con ${imageCount}/370 fotos.`)
  const blob = await fixture.pg.dumpDataDir('gzip')
  const bytes = Buffer.from(await blob.arrayBuffer())
  meta.generadoEn = new Date().toISOString()
  meta.bytes = bytes.length
  meta.sha256 = createHash('sha256').update(bytes).digest('hex')
  await writeFile(dataPath, bytes)
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`)
  console.log(`Fotos añadidas: ${assigned.length}. Filas con imagen: ${imageCount}/370.`)

  // Rebuild the versioned SQL source and snapshot hash after applying the curation rules.
  execFileSync(process.execPath, ['scripts/repair-snapshot-enrichments.mjs'], { stdio: 'inherit' })
} catch (error) {
  try { await fixture.pg.exec('ROLLBACK') } catch {}
  throw error
} finally {
  fixture.restore()
  await fixture.pg.close()
}
