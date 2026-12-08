import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { startFixtureDatabase } from './support/pglite.mjs'

// Recorrido del alumno: pistas por rasgos, validación (foto + GPS, observación, demo) y lista
// de plantas identificadas. PGlite tras el protocolo de Neon, como education.test.mjs.

test('recorrido del alumno', async (t) => {
  const { pg, restore } = await startFixtureDatabase()
  let server
  try {
    const { app } = await import('../src/app.ts')
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = `http://127.0.0.1:${server.address().port}`
    async function request(path, { method = 'GET', body, cookie } = {}) {
      const headers = {}
      if (body !== undefined) headers['content-type'] = 'application/json'
      if (cookie) headers.cookie = cookie
      const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
      const text = await res.text()
      return { status: res.status, body: text ? JSON.parse(text) : null, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? null }
    }
    const ficus = (await pg.query(`insert into species (scientific_name, source) values ('Ficus microcarpa L.f.', 'test') returning id`)).rows[0].id
    const stops = JSON.stringify([
      { kind: 'planta', id: 1, name: 'Ficus microcarpa', latitude: 39.4700, longitude: -0.3700, speciesId: ficus },
      { kind: 'poi', id: 2, name: 'Torres de Serranos', latitude: 39.4790, longitude: -0.3730, speciesId: null },
      { kind: 'planta', id: 3, name: 'Planta sin pistas propias', latitude: 39.4800, longitude: -0.3800, speciesId: null },
    ])
    const route = (await pg.query(`insert into routes (name, theme, shape, length_category, distance_meters, duration_seconds,
      start_latitude, start_longitude, description, stops, path) values ('Ruta del alumno', 'mixta', 'lineal', 'corta', 2000, 1500,
      39.47, -0.37, 'Ruta de prueba', $1, '[{"latitude":39.47,"longitude":-0.37},{"latitude":39.48,"longitude":-0.38}]') returning id`, [stops])).rows[0].id

    const teacher = (await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Profe', email: 'profe@colegio.es', password: 'contraseña1', isTeacher: true } })).cookie
    for (const code of ['CONRUTA', 'SINRUTA']) {
      await request('/classes', { method: 'POST', cookie: teacher, body: { name: code, code, course: '4º Primaria', routeId: code === 'CONRUTA' ? route : undefined } })
      await request(`/classes/${code}/students`, { method: 'POST', cookie: teacher, body: { firstName: 'Ana', lastName: 'Alumna', email: 'ana@alumnos.es' } })
    }
    const login = async (classCode) => (await request('/auth/alumno', { method: 'POST', body: { classCode, email: 'ana@alumnos.es' } })).cookie
    const ana = await login('CONRUTA')

    await t.test('la ruta oculta el nombre de las plantas y da pistas por rasgos', async () => {
      const res = await request('/educativo/ruta', { cookie: ana })
      assert.equal(res.status, 200)
      assert.equal(res.body.hasRoute, true)
      assert.deepEqual(res.body.progress, { found: 0, total: 2 })
      const [first, poi, generic] = res.body.stops
      assert.equal(first.name, 'Parada 1')
      assert.match(first.clues[0], /raíces aéreas/i)
      assert.deepEqual(first.traits, [])
      assert.equal(first.scientificName, null)
      assert.equal(poi.mission, false)
      assert.equal(poi.name, 'Torres de Serranos')
      assert.equal(generic.mission, true)
      assert.ok(generic.clues.length > 0)
      assert.equal(JSON.stringify(res.body).includes('correctIndex'), false)
    })

    await t.test('una clase sin ruta lo indica y no deja validar', async () => {
      const sin = await login('SINRUTA')
      assert.equal((await request('/educativo/ruta', { cookie: sin })).body.hasRoute, false)
      assert.equal((await request('/educativo/ruta/paradas/1/validar', { method: 'POST', cookie: sin, body: { method: 'demo', result: 'es' } })).status, 409)
    })

    await t.test('foto: exige estar cerca y que la planta identificada sea la de la parada', async () => {
      const post = (body) => request('/educativo/ruta/paradas/1/validar', { method: 'POST', cookie: ana, body })
      const far = await post({ method: 'foto', latitude: 39.4750, longitude: -0.3700, scientificName: 'Ficus microcarpa' })
      assert.deepEqual([far.body.validated, far.body.reason], [false, 'lejos'])
      assert.equal((await post({ method: 'foto', scientificName: 'Ficus microcarpa' })).body.reason, 'lejos')
      const other = await post({ method: 'foto', latitude: 39.4700, longitude: -0.3700, scientificName: 'Pinus halepensis' })
      assert.deepEqual([other.body.validated, other.body.reason], [false, 'otra_planta'])
      const ok = await post({ method: 'foto', latitude: 39.47001, longitude: -0.37001, scientificName: 'ficus microcarpa L.f.' })
      assert.deepEqual([ok.body.validated, ok.body.reason, ok.body.newPoints, ok.body.points], [true, 'ok', 10, 10])
      assert.equal(ok.body.stop.name, 'Ficus microcarpa')
      assert.ok(ok.body.stop.traits.includes('Raíces aéreas'))
      const again = await post({ method: 'foto', latitude: 39.4700, longitude: -0.3700, scientificName: 'Ficus microcarpa' })
      assert.deepEqual([again.body.reason, again.body.newPoints, again.body.points], ['ya_descubierta', 0, 10])
    })

    await t.test('observación (plan B sin GPS) y modo demo simulado', async () => {
      const post = (position, body) => request(`/educativo/ruta/paradas/${position}/validar`, { method: 'POST', cookie: ana, body })
      assert.equal((await post(3, { method: 'observacion', answer: 1 })).body.reason, 'rasgo_incorrecto')
      assert.equal((await post(3, { method: 'observacion', answer: 0, latitude: 39.5, longitude: -0.3 })).body.reason, 'lejos')
      assert.equal((await post(3, { method: 'demo', result: 'otra' })).body.reason, 'otra_planta')
      const ok = await post(3, { method: 'observacion', answer: 0 })
      assert.deepEqual([ok.body.validated, ok.body.points], [true, 20])
      assert.equal((await post(2, { method: 'demo', result: 'es' })).status, 409)
      assert.equal((await post(9, { method: 'demo', result: 'es' })).status, 404)
      assert.equal((await post('x', { method: 'demo', result: 'es' })).status, 400)
      assert.equal((await post(1, { method: 'raro' })).status, 400)
    })

    await t.test('lista de plantas: las de la ruta y las identificadas por libre, sin repetir', async () => {
      const added = await request('/educativo/plantas', { method: 'POST', cookie: ana, body: { scientificName: 'Jacaranda mimosifolia', commonName: 'Jacaranda', method: 'demo' } })
      assert.equal(added.status, 201)
      assert.equal(added.body.added, true)
      const dup = await request('/educativo/plantas', { method: 'POST', cookie: ana, body: { scientificName: 'Jacaranda mimosifolia' } })
      assert.equal(dup.body.added, false)
      const list = (await request('/educativo/plantas', { cookie: ana })).body
      assert.equal(list.plants.length, 3)
      assert.equal(list.points, 30)
      assert.equal((await request('/educativo/plantas', { method: 'POST', cookie: ana, body: { scientificName: ' ' } })).status, 400)
      assert.equal((await request('/educativo/plantas')).status, 401)
    })

    await t.test('si la planta de la parada ya estaba identificada por libre, la parada se descubre igualmente', async () => {
      await request('/educativo/ruta', { method: 'DELETE', cookie: ana })
      const route = (await request('/educativo/ruta', { cookie: ana })).body
      const stop = route.stops.find((item) => item.mission)
      const first = await request(`/educativo/ruta/paradas/${stop.position}/validar`, { method: 'POST', cookie: ana, body: { method: 'demo', result: 'es' } })
      const name = first.body.stop.scientificName ?? first.body.stop.name
      await request('/educativo/ruta', { method: 'DELETE', cookie: ana })
      await request('/educativo/plantas', { method: 'POST', cookie: ana, body: { scientificName: name, method: 'foto' } })
      const again = await request(`/educativo/ruta/paradas/${stop.position}/validar`, { method: 'POST', cookie: ana, body: { method: 'demo', result: 'es' } })
      assert.equal(again.body.validated, true)
      assert.equal(again.body.stop.discovered, true)
      assert.equal(again.body.newPoints, 0)
    })

    await t.test('reiniciar la ruta borra las paradas descubiertas y deja las plantas libres', async () => {
      assert.equal((await request('/educativo/ruta', { method: 'DELETE' })).status, 401)
      const reset = await request('/educativo/ruta', { method: 'DELETE', cookie: ana })
      assert.equal(reset.status, 200)
      assert.equal(reset.body.progress.found, 0)
      const list = (await request('/educativo/plantas', { cookie: ana })).body
      assert.ok(list.plants.length >= 1 && list.plants.every((plant) => plant.stopPosition === null))
    })
  } finally {
    server?.close()
    restore()
    await pg.close()
  }
})
