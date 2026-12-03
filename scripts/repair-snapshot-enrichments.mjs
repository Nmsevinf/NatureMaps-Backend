// Repara el bloque local de enriquecimientos Wikipedia antes de publicar el snapshot.
// Los textos que estaban en inglés se traducen aquí porque el contenido importado
// no siempre tiene una página equivalente en español.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { startFixtureDatabase } from '../tests/support/pglite.mjs'

const root = new URL('../', import.meta.url)
const dataPath = new URL('data/naturemaps-pglite.tar.gz', root)
const metaPath = new URL('data/snapshot-meta.json', root)
const enrichmentSqlPath = new URL('data/species_enrichments_snapshot.sql', root)
const translations = {
  'Acacia saligna': ['Árbol australiano de la familia de las leguminosas', 'La acacia de hoja azul (Acacia saligna) es un árbol pequeño de la familia Fabaceae, originario del suroeste de Australia. Se ha extendido por la región y se cultiva en otros lugares como especie ornamental y para controlar la erosión. El pueblo noongar lo conoce como cujong.'],
  'Acer negundo': ['Arce originario de América del Norte', 'El arce negundo (Acer negundo), también llamado arce de Manitoba o arce de hoja de fresno, es una especie originaria de América del Norte. Crece con rapidez y tiene hojas compuestas opuestas. Se ha naturalizado en diversas regiones del mundo y puede comportarse como especie invasora.'],
  'Callitropsis guadalupensis': ['Ciprés endémico de la isla Guadalupe', 'El ciprés de Guadalupe (Callitropsis guadalupensis) es una conífera de la familia Cupressaceae endémica de la isla Guadalupe, frente a la península de Baja California, México. Es un árbol mediano de follaje verde azulado adaptado a la humedad aportada por las nieblas de las zonas altas de la isla.'],
  'Ceratonia siliqua': ['Árbol mediterráneo cuyo fruto es la algarroba', 'El algarrobo (Ceratonia siliqua) es un árbol perenne de la familia Fabaceae, originario de la región mediterránea y Oriente Próximo. Se cultiva por sus frutos, las algarrobas, y como árbol ornamental. España es uno de sus principales países productores.'],
  'Cercis occidentalis': ['Árbol o arbusto del oeste de América del Norte', 'Cercis occidentalis, conocido como árbol del amor occidental, es un árbol pequeño o arbusto de la familia Fabaceae. Es nativo de Oregón y California. Las poblaciones de Utah y Arizona suelen corresponder a la especie relacionada Cercis orbiculata.'],
  'Citrus reshnii': ['Mandarino usado como portainjerto de cítricos', 'Citrus reshni, conocido como mandarino Cleopatra, es un cítrico originario de la India y cultivado principalmente como portainjerto de naranjos, pomelos, mandarinos y limoneros. Se introdujo en Florida desde Jamaica a mediados del siglo XIX.'],
  'Crataegus monogyna': ['Espino blanco de la familia de las rosáceas', 'El majuelo o espino albar (Crataegus monogyna) es un arbusto o árbol pequeño de la familia Rosaceae. Puede alcanzar unos diez metros y florece a finales de la primavera. Sus frutos, llamados majuelas, son pequeños pomos con una sola semilla.'],
  'Cupressocyparis leylandii': ['Híbrido de ciprés usado en jardinería', 'El ciprés de Leyland (× Cupressocyparis leylandii) es un híbrido de crecimiento rápido entre el ciprés de Monterrey y el ciprés de Nootka. Se cultiva sobre todo para formar setos y pantallas vegetales. Es casi siempre estéril y suele propagarse mediante esquejes.'],
  'Ficus binnendijkii': ['Higuera tropical de hoja estrecha', 'Ficus binnendijkii es una higuera perenne de la familia Moraceae, nativa del sudeste asiático. Puede crecer como árbol estrangulador en bosques húmedos tropicales. Se cultiva también como planta ornamental de interior; entre sus cultivares se encuentran “Alii” y “Amstel King”.'],
  'Ficus craterostoma': ['Higuera estranguladora de África tropical', 'Ficus craterostoma es una especie de la familia Moraceae nativa de África tropical. Crece como arbusto o árbol, incluso como higuera estranguladora, en bosques tropicales de tierras bajas y en bosques de montaña. Las poblaciones occidentales y orientales podrían corresponder a especies distintas.'],
  'Ficus cyathistipula': ['Higuera de los bosques húmedos de África', 'Ficus cyathistipula es una higuera nativa de los bosques tropicales de África. Puede crecer como árbol pequeño, arbusto o liana hemi epífita. Sus higos se vuelven rojizos al madurar y tienen paredes gruesas y esponjosas que les permiten flotar.'],
  'Harpephyllum caffrum': ['Árbol sudafricano de fruto comestible', 'Harpephyllum es un género de árboles de la familia Anacardiaceae. Su única especie, Harpephyllum caffrum, es un árbol perenne dioico nativo de Sudáfrica y Mozambique, también cultivado en otras regiones. Su fruto es comestible.'],
  'Koelreuteria bipinnata': ['Árbol ornamental originario de China', 'Koelreuteria bipinnata, conocido como árbol de la lluvia dorada chino, es un árbol caducifolio nativo del sur de China. Alcanza entre siete y veinte metros de altura y florece en verano, cuando muchas otras especies arbóreas ya han terminado su floración.'],
  'Ligustrum ovalifolium': ['Aligustre de hoja ovalada', 'El aligustre de hoja ovalada (Ligustrum ovalifolium) es un arbusto de la familia Oleaceae originario de Japón y Corea. Se cultiva ampliamente como ornamental, en especial para formar setos.'],
  'Melaleuca elliptica': ['Árbol de flores rojas del suroeste de Australia', 'Melaleuca elliptica es un arbusto de la familia Myrtaceae endémico del suroeste de Australia. Se cultiva en jardines por su follaje compacto y sus llamativas espigas de flores rojas. En la naturaleza crece en matorrales y bosques abiertos.'],
  'Myoporum tenuifolium': ['Arbusto de hojas finas de Nueva Caledonia', 'Myoporum tenuifolium es un arbusto de la familia Scrophulariaceae endémico de Nueva Caledonia y las islas de la Lealtad. Se distingue de Myoporum crassifolium por sus hojas muy finas y sus flores sin pelos.'],
  'Paulownia tomentosa': ['Árbol caducifolio originario de Asia oriental', 'La paulonia (Paulownia tomentosa), también llamada árbol de la emperatriz, es un árbol caducifolio de madera dura nativo de China central y oriental y de la península de Corea. Se cultiva como ornamental y se reconoce por sus grandes hojas y flores acampanadas.'],
  'Photinia fraseri': ['Híbrido ornamental de fotinia', 'La fotinia de puntas rojas (Photinia × fraseri) es un híbrido de la familia Rosaceae, resultado del cruce de Photinia glabra y Photinia serratifolia. Se cultiva como arbusto ornamental por sus brotes jóvenes rojizos.'],
  'Prunus amygdalus': ['Árbol del almendro', 'El almendro (Prunus dulcis, sinónimo Prunus amygdalus) es un árbol del género Prunus cultivado por sus semillas comestibles, las almendras. Está estrechamente emparentado con el melocotonero y se clasifica en el subgénero Amygdalus.'],
  'Punica granatum': ['Arbusto o árbol cultivado por sus granadas', 'El granado (Punica granatum) es un arbusto o árbol caducifolio de la familia Lythraceae, cultivado por sus frutos. Es originario de una región que se extiende desde el Cáucaso hasta el actual Irán y Pakistán. Se cultiva desde hace milenios y tiene un importante simbolismo en diversas culturas.'],
  'Rhus copallina': ['Zumaque norteamericano de hojas brillantes', 'Rhus copallina, conocido como zumaque alado, es un arbusto o árbol caducifolio de la familia Anacardiaceae nativo del este de América del Norte. Puede alcanzar entre tres y seis metros de altura. También se encuentra la grafía Rhus copallinum.'],
  'Robinia pseudoacacia': ['Árbol caducifolio originario de América del Norte', 'La falsa acacia (Robinia pseudoacacia) es un árbol caducifolio de madera dura, nativo de América del Norte y perteneciente a la familia Fabaceae. Se cultiva en muchas regiones como ornamental y por su madera; también puede naturalizarse fuera de su área de origen.'],
  'Tilia dasystyla': ['Tilo caducifolio de Crimea y el Cáucaso', 'Tilia dasystyla es una especie de tilo caducifolio. La subespecie nominal es propia de Crimea; Tilia dasystyla subsp. caucasica se encuentra en el norte de Irán, Turquía, el Cáucaso y Crimea.'],
}

const aliasPenalty = new Set([
  'Bauhinia candicans', 'Bauhinia purpuera', 'Brachychiton jerilderie', 'Brachychiton populneum',
  'Callistemon laevis', 'Celtis auntralis', 'Cordiline australis', 'Dracena draco', 'Erythrina cafra',
  'Eugenia myrtifolia', 'Hesperocyparis nevadensis', 'Hibiscus tilaceus', 'Lagunaria patersoni',
  'Paulowlonia tomentosa', 'Photinia serrarifolia', 'Purnus cerasifera', 'Saliy babylonica',
  'Strelitzia augusta', 'Styphnolobium japonicum', 'Thuja orientalis', 'Tilia platyphillos',
  'Trachycarpus fortuni', 'Washington robusta', 'Yuca gigantea', 'Yucca elephantipes',
  'Ceratonia siliquastrum', 'Celtis auntralis',
])

function normalizedUrl(value) {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol === 'http:') url.protocol = 'https:'
    if (url.hostname.endsWith('wikimedia.org')) url.search = ''
    return url.toString()
  } catch { return value }
}

const replacementPhotos = {
  'Celtis australis': ['Celtis-australis-fruit.JPG', 'https://commons.wikimedia.org/wiki/File:Celtis-australis-fruit.JPG', 'Sten Porse', 'CC BY-SA 2.5', 'https://creativecommons.org/licenses/by-sa/2.5/'],
  'Crataegus laevigata': ['20230507Crataegus laevigata1.jpg', 'https://commons.wikimedia.org/wiki/File:20230507Crataegus_laevigata1.jpg', 'AnRo0002', 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  'Euonymus europaeus': ['20201115Euonymus europaeus.jpg', 'https://commons.wikimedia.org/wiki/File:20201115Euonymus_europaeus.jpg', 'AnRo0002', 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  'Ficus carica': ['Ficus carica (Figuier commun) - 68.jpg', 'https://commons.wikimedia.org/wiki/File:Ficus_carica_(Figuier_commun)_-_68.jpg', 'William Crochot', 'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  'Mespilus germanica': ['Mespilus germanica 1.jpg', 'https://commons.wikimedia.org/wiki/File:Mespilus_germanica_1.jpg', 'Noodle snacks', 'CC BY-SA 2.5', 'https://creativecommons.org/licenses/by-sa/2.5/'],
  'Pyrus communis': ['Pyrus communis.jpg', 'https://commons.wikimedia.org/wiki/File:Pyrus_communis.jpg', 'Prazak', 'CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/'],
}

function photoCredit(row) {
  const photo = replacementPhotos[row.scientific_name]
  if (!photo) return row
  const [filename, sourceUrl, author, license, licenseUrl] = photo
  return { ...row, image_source_url: sourceUrl,
    image_author: author, image_license: license, image_license_url: licenseUrl,
    image_attribution: `${author} — ${license}` }
}

function clearImage(row) {
  return { ...row, image_url: null, image_source_url: null, image_author: null,
    image_license: null, image_license_url: null, image_attribution: null }
}

function quote(value) {
  if (value === null || value === undefined) return 'NULL'
  if (value instanceof Date) return `'${value.toISOString()}'::timestamptz`
  if (typeof value === 'number') return String(value)
  return `'${String(value).replaceAll("'", "''")}'`
}

const data = await readFile(dataPath)
const meta = JSON.parse(await readFile(metaPath, 'utf8'))
const { pg, restore } = await startFixtureDatabase(undefined, { snapshot: new Blob([data]) })
try {
  await pg.exec('BEGIN')
  const rows = (await pg.query(`SELECT e.*, s.scientific_name FROM species_enrichments e
    JOIN species s ON s.id=e.species_id ORDER BY e.id`)).rows
  let translated = 0
  for (const row of rows) {
    if (row.language === 'en') {
      const spanish = translations[row.scientific_name]
      if (!spanish) throw new Error(`Falta traducción para ${row.scientific_name}`)
      await pg.query(`UPDATE species_enrichments SET language='es', description=$1, extract=$2
        WHERE id=$3`, [spanish[0], spanish[1], row.id])
      translated++
    }
  }

  const current = (await pg.query(`SELECT e.*, s.scientific_name FROM species_enrichments e
    JOIN species s ON s.id=e.species_id ORDER BY e.id`)).rows
  const repaired = current.map((row) => {
    const file = row.image_source_url?.split('/').at(-1) ?? ''
    let updated = { ...row, image_url: normalizedUrl(row.image_url),
      image_license_url: normalizedUrl(row.image_license_url) }
    const hasBadCredit = !row.image_author || row.image_author === 'Wikimedia Commons contributor'
      || row.image_author.includes('????') || row.image_attribution?.trim() === row.image_license
    if (/illustration|range|distribution|map|chart|diagram|histoire_et_culture_des_orangers/i.test(file) || hasBadCredit) updated = clearImage(updated)
    updated = photoCredit(updated)
    return updated
  })

  // Keep the correct-name row when the same file was assigned to a spelling error or synonym.
  const groups = new Map()
  for (const row of repaired) {
    if (!row.image_url) continue
    const list = groups.get(row.image_url) ?? []
    list.push(row)
    groups.set(row.image_url, list)
  }
  const duplicateRows = new Set()
  for (const list of groups.values()) {
    if (list.length < 2) continue
    list.sort((a, b) => Number(aliasPenalty.has(a.scientific_name))
      - Number(aliasPenalty.has(b.scientific_name)) || a.scientific_name.localeCompare(b.scientific_name))
    for (const row of list.slice(1)) duplicateRows.add(row.id)
  }
  for (const row of repaired) {
    const updated = duplicateRows.has(row.id) ? clearImage(row) : row
    await pg.query(`UPDATE species_enrichments SET language=$1, source_url=$2, description=$3, extract=$4,
      image_url=$5, image_source_url=$6, image_author=$7, image_license=$8, image_license_url=$9,
      image_attribution=$10 WHERE id=$11`, [updated.language, updated.source_url, updated.description,
      updated.extract, updated.image_url, updated.image_source_url, updated.image_author,
      updated.image_license, updated.image_license_url, updated.image_attribution, updated.id])
  }

  const bad = await pg.query(`SELECT
    count(*) FILTER (WHERE language <> 'es')::int AS not_spanish,
    count(*) FILTER (WHERE image_author = 'Wikimedia Commons contributor'
      OR image_attribution = image_license OR image_author LIKE '%????%')::int AS bad_credits,
    count(*) FILTER (WHERE image_source_url ILIKE '%illustration%' OR image_url ILIKE '%illustration%')::int AS illustrations,
    count(*) FILTER (WHERE image_url LIKE '%?%?%')::int AS doubled_queries
    FROM species_enrichments`)
  const counts = bad.rows[0]
  if (Object.values(counts).some((n) => n !== 0)) throw new Error(`Faltan correcciones: ${JSON.stringify(counts)}`)
  await pg.exec('COMMIT')

  const blob = await pg.dumpDataDir('gzip')
  const snapshot = Buffer.from(await blob.arrayBuffer())
  const finalRows = (await pg.query(`SELECT id, species_id, source, language, source_url, wikidata_id,
    description, extract, license, license_url, image_url, image_source_url, image_author,
    image_license, image_license_url, image_attribution, fetched_at
    FROM species_enrichments ORDER BY id`)).rows
  const columns = ['id', 'species_id', 'source', 'language', 'source_url', 'wikidata_id', 'description',
    'extract', 'license', 'license_url', 'image_url', 'image_source_url', 'image_author', 'image_license',
    'image_license_url', 'image_attribution', 'fetched_at']
  const values = finalRows.map((row) => `(${columns.map((column) => quote(row[column])).join(', ')})`)
  const sourceSql = [
    '-- Curated local replacement for species_enrichments in the PGlite snapshot.',
    'TRUNCATE TABLE public.species_enrichments RESTART IDENTITY;',
    `INSERT INTO public.species_enrichments (${columns.map((column) => `"${column}"`).join(', ')}) VALUES\n${values.join(',\n')};`,
    `SELECT setval(pg_get_serial_sequence('public.species_enrichments', 'id'), (SELECT COALESCE(MAX(id), 1) FROM public.species_enrichments), EXISTS (SELECT 1 FROM public.species_enrichments));`,
    '',
  ].join('\n')
  await writeFile(enrichmentSqlPath, sourceSql)
  meta.generadoEn = new Date().toISOString()
  meta.origen = 'Neon + data/species_enrichments_snapshot.sql (curacion local)'
  meta.bytes = snapshot.length
  meta.sha256 = createHash('sha256').update(snapshot).digest('hex')
  await writeFile(dataPath, snapshot)
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`)
  console.log(JSON.stringify({ translated, duplicateImagesCleared: duplicateRows.size,
    rowsWithoutVerifiedPhoto: repaired.filter((r) => !r.image_url).length,
    remaining: counts, bytes: meta.bytes, sha256: meta.sha256 }, null, 2))
} catch (error) {
  try { await pg.exec('ROLLBACK') } catch {}
  throw error
} finally {
  restore()
  await pg.close()
}
