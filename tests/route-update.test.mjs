import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { startFixtureDatabase } from './support/pglite.mjs'

// Validación de PUT /routes/:id y edición solo de rutas origen Usuario.
// Valhalla nunca se llama de verdad (respuesta simulada).

const STOP = (n, name = 'Parada') => ({ kind: 'planta', id: n, name, latitude: 39.4 + n / 1000, longitude: -0.37, speciesId: null })

test('PUT /routes/:id: validación completa y solo rutas Usuario', async (t) => {
  const { pg, restore } = await startFixtureDatabase()
  try {
    process.env.VALHALLA_URL = 'https://valhalla.test'
    const originalFetch = globalThis.fetch
    let lastLocations = null
    let valhallaCalls = 0
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input))
      if (url.hostname === '127.0.0.1') return originalFetch(input, init)
      const body = JSON.parse(init.body)
      lastLocations = body.locations
      valhallaCalls++
      return Response.json({ trip: { status: 0, summary: { length: 0.001, time: 1 },
        legs: [{ shape: `_a~iF~}~f@_ibE~hbE`, summary: { length: 0.001, time: 1 } }] } })
    }

    async function insertRoute(name, origen, userId, shape = 'circular') {
      const r = await pg.query(`insert into routes (name, theme, shape, length_category, distance_meters, duration_seconds,
        start_latitude, start_longitude, description, stops, path, origen, user_id)
        values ($1,'botanica',$4,'corta',1,1,0,0,'desc','[]','[[0,0],[0,0]]',$2,$3) returning id`, [name, origen, userId, shape])
      return r.rows[0].id
    }
    const usuarioId = await insertRoute('Propia', 'Usuario', 2)
    const predetId = await insertRoute('Catalogo', 'Predeterminado', 1)

    const { app } = await import('../src/app.ts')
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const root = `http://127.0.0.1:${server.address().port}`
    t.after(() => new Promise((resolve) => server.close(resolve)))

    const put = (id, body) => originalFetch(`${root}/routes/${id}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    const valid = { name: 'Mi ruta', theme: 'botanica', description: 'desc', stops: [STOP(1), STOP(2)] }

    await t.test('solo origen Usuario se puede editar (403)', async () => {
      assert.equal((await put(predetId, valid)).status, 403)
    })
    await t.test('descripción obligatoria no vacía (400)', async () => {
      assert.equal((await put(usuarioId, { ...valid, description: '' })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, description: '   ' })).status, 400)
      const { description, ...sinDesc } = valid
      assert.equal((await put(usuarioId, sinDesc)).status, 400)
      assert.equal((await put(usuarioId, { ...valid, description: 123 })).status, 400)
    })
    await t.test('latitude/longitude numéricas y acotadas (400)', async () => {
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), latitude: 'x' }] })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), longitude: NaN }] })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), latitude: 91 }] })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), latitude: null }] })).status, 400)
    })
    await t.test('nombre/tema/paradas/kind/id/name/speciesId validados (400)', async () => {
      assert.equal((await put(usuarioId, { ...valid, name: '' })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, theme: 'otro' })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1)] })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), kind: 'x' }] })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), name: ' ' }] })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), id: 'x' }] })).status, 400)
      assert.equal((await put(usuarioId, { ...valid, stops: [STOP(1), { ...STOP(2), speciesId: 'x' }] })).status, 400)
    })
    await t.test('válida persiste descripción no vacía (200)', async () => {
      const res = await put(usuarioId, valid)
      assert.equal(res.status, 200)
      const body = await res.json()
      assert.equal(body.description, 'desc')
      assert.equal(body.origin, 'Usuario')
    })
    await t.test('inexistente → 404', async () => {
      assert.equal((await put(999999, valid)).status, 404)
    })
    await t.test('shape: circular cierra anillo, lineal no; shape no cambia', async () => {
      // routeChain pide tramos en serie; nº de llamadas = waypoints - 1.
      const circ = await insertRoute('Circ', 'Usuario', 2, 'circular')
      valhallaCalls = 0
      const r1 = await put(circ, { ...valid, name: 'Circular' }); assert.equal(r1.status, 200)
      assert.equal(valhallaCalls, valid.stops.length, 'circular: stops + 1 cierre → stops tramos')
      assert.equal((await r1.json()).shape, 'circular')

      const lin = await insertRoute('Lin', 'Usuario', 2, 'lineal')
      valhallaCalls = 0
      const r2 = await put(lin, { ...valid, name: 'Lineal' }); assert.equal(r2.status, 200)
      assert.equal(valhallaCalls, valid.stops.length - 1, 'lineal: sin cierre → stops-1 tramos')
      assert.equal((await r2.json()).shape, 'lineal')
    })

    await t.test('DELETE: 204 borra la propia, 403 catálogo, 404 inexistente', async () => {
      const del = (id) => originalFetch(`${root}/routes/${id}`, { method: 'DELETE' })
      const propia = await insertRoute('Borrar', 'Usuario', 2)
      const res = await del(propia)
      assert.equal(res.status, 204)
      assert.equal((await pg.query('select count(*)::int n from routes where id = $1', [propia])).rows[0].n, 0)

      assert.equal((await del(predetId)).status, 403)
      assert.equal((await del(999999)).status, 404)
    })
  } finally { await restore(); await pg.close() }
})
