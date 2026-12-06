import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { startFixtureDatabase } from './support/pglite.mjs'

// Panel del profesor (NM-31): clases con curso y ruta, edición del código, altas masivas de
// alumnos, resultados del test final y datos ficticios de demostración. PGlite tras el
// protocolo de Neon, igual que auth.test.mjs.

test('modo educativo: clases, alumnos y resultados', async (t) => {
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
    async function teacher(email) {
      const res = await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Profe', email, password: 'contraseña1', isTeacher: true } })
      assert.equal(res.status, 201)
      return res.cookie
    }

    // Una ruta mínima del catálogo para poder asignarla a la clase.
    const route = (await pg.query(`insert into routes (name, theme, shape, length_category, distance_meters, duration_seconds,
      start_latitude, start_longitude, description, stops, path) values ('Ruta de prueba', 'botanica', 'circular', 'corta', 2000, 1500,
      39.47, -0.37, 'Ruta de prueba', '[]', '[{"latitude":39.47,"longitude":-0.37},{"latitude":39.48,"longitude":-0.38}]') returning id`)).rows[0].id

    const cookie = await teacher('profe@colegio.es')
    let code

    await t.test('crea una clase con curso y ruta; el curso fija el nivel del test', async () => {
      const res = await request('/classes', { method: 'POST', cookie, body: { name: '4º Primaria A', course: '4º Primaria', routeId: route } })
      assert.equal(res.status, 201)
      code = res.body.code
      assert.deepEqual({ ...res.body, code: 'X' }, { code: 'X', name: '4º Primaria A', students: 0, course: '4º Primaria', level: 'medio', routeId: route, routeName: 'Ruta de prueba' })
      const levels = {}
      for (const course of ['1º Primaria', '3º Primaria', '6º Primaria', '2º ESO', '3º ESO', '2º Bachillerato']) {
        const created = await request('/classes', { method: 'POST', cookie, body: { name: course, course } })
        levels[course] = created.body.level
      }
      assert.deepEqual(levels, { '1º Primaria': 'basico', '3º Primaria': 'basico', '6º Primaria': 'medio', '2º ESO': 'medio', '3º ESO': 'avanzado', '2º Bachillerato': 'avanzado' })
    })

    await t.test('rechaza un curso o una ruta que no existen', async () => {
      assert.equal((await request('/classes', { method: 'POST', cookie, body: { name: 'X', course: '9º Primaria' } })).status, 400)
      assert.equal((await request('/classes', { method: 'POST', cookie, body: { name: 'X', routeId: 9999 } })).status, 400)
      assert.equal((await request('/classes', { method: 'POST', cookie, body: { name: 'X', routeId: '1' } })).status, 400)
    })

    await t.test('edita nombre, curso, ruta y código; regenera el código', async () => {
      const renamed = await request(`/classes/${code}`, { method: 'PATCH', cookie, body: { name: '4º Primaria B', course: '5º Primaria', routeId: null } })
      assert.equal(renamed.status, 200)
      assert.equal(renamed.body.name, '4º Primaria B')
      assert.equal(renamed.body.course, '5º Primaria')
      assert.equal(renamed.body.routeId, null)
      assert.equal(renamed.body.routeName, null)

      const chosen = await request(`/classes/${code}`, { method: 'PATCH', cookie, body: { code: 'prim4b-26' } })
      assert.equal(chosen.body.code, 'PRIM4B26')
      code = chosen.body.code
      assert.equal((await request(`/classes/${code}`, { method: 'PATCH', cookie, body: { code: 'ab' } })).status, 400)

      const other = await request('/classes', { method: 'POST', cookie, body: { name: 'Otra', code: 'OTRA2026' } })
      assert.equal(other.status, 201)
      assert.equal((await request(`/classes/${code}`, { method: 'PATCH', cookie, body: { code: 'OTRA2026' } })).status, 409)

      const regenerated = await request(`/classes/${code}`, { method: 'PATCH', cookie, body: { regenerateCode: true } })
      assert.match(regenerated.body.code, /^[A-HJ-KM-NP-Z2-9]{6}$/)
      code = regenerated.body.code
      assert.equal((await request(`/classes/${code}`, { method: 'PATCH', cookie, body: {} })).status, 400)
    })

    await t.test('alta masiva: pegar una lista con distintos formatos y avisar de las líneas que sobran', async () => {
      const text = [
        'Lucía García Pérez, lucia@alumnos.es',
        'Mateo;Ruiz Gómez;mateo@alumnos.es',
        'Sofía Martín\tsofia@alumnos.es',
        'Solo un nombre sin correo',
        'Lucía García Pérez, LUCIA@alumnos.es',
        'Hugo, hugo@alumnos.es',
      ].join('\n')
      const res = await request(`/classes/${code}/students/bulk`, { method: 'POST', cookie, body: { text } })
      assert.equal(res.status, 201)
      assert.deepEqual(res.body.added.map((s) => [s.firstName, s.lastName, s.email]), [
        ['Lucía', 'García Pérez', 'lucia@alumnos.es'],
        ['Mateo', 'Ruiz Gómez', 'mateo@alumnos.es'],
        ['Sofía', 'Martín', 'sofia@alumnos.es'],
      ])
      assert.deepEqual(res.body.skipped.map((s) => s.reason), [
        'No tiene correo electrónico',
        'Ya hay un alumno con ese correo en la clase',
        'Faltan el nombre o los apellidos',
      ])
      assert.equal((await request(`/classes/${code}/students/bulk`, { method: 'POST', cookie, body: { text: '   ' } })).status, 400)
    })

    await t.test('resultados: panel, distribución, acierto por pregunta y alumnos pendientes', async () => {
      const classId = (await pg.query('select id from classes where code = $1', [code])).rows[0].id
      const students = (await pg.query('select id, first_name from class_students where class_id = $1 order by id', [classId])).rows
      const prompts = ['Pregunta uno', 'Pregunta dos', 'Pregunta tres', 'Pregunta cuatro']
      // Lucía 4/4 (10), Mateo 2/4 (5): Sofía queda pendiente.
      const outcomes = [[true, true, true, true], [true, false, false, true]]
      for (const [index, outcome] of outcomes.entries()) {
        const answers = outcome.map((correct, i) => ({ questionId: i + 1, prompt: prompts[i], correct }))
        await pg.query('insert into test_attempts (class_id, student_id, correct, total, duration_seconds, answers) values ($1, $2, $3, 4, $4, $5)',
          [classId, students[index].id, outcome.filter(Boolean).length, 300 + index * 300, JSON.stringify(answers)])
      }

      const results = await request(`/classes/${code}/results`, { cookie })
      assert.equal(results.status, 200)
      assert.equal(results.body.students, 3)
      assert.equal(results.body.finished, 2)
      assert.equal(results.body.average, 7.5)
      assert.equal(results.body.accuracy, 75)
      assert.equal(results.body.averageMinutes, 8)
      assert.deepEqual(results.body.distribution.map((band) => band.count), [0, 1, 0, 0, 0, 0, 1])
      assert.deepEqual(results.body.perQuestion.map((q) => [q.accuracy, q.needsReview]), [[100, false], [50, false], [50, false], [100, false]])

      const list = await request(`/classes/${code}/students`, { cookie })
      assert.deepEqual(list.body.map((s) => [s.firstName, s.finished, s.grade]), [['Lucía', true, 10], ['Sofía', false, null], ['Mateo', true, 5]])

      const dashboard = await request('/classes/dashboard', { cookie })
      assert.equal(dashboard.status, 200)
      assert.equal(dashboard.body.students, 3)
      assert.equal(dashboard.body.finished, 2)
      assert.equal(dashboard.body.average, 7.5)
      const own = dashboard.body.perClass.find((c) => c.code === code)
      assert.deepEqual([own.students, own.finished, own.average], [3, 2, 7.5])
      assert.equal(dashboard.body.perClass.find((c) => c.code === 'OTRA2026').average, null)
    })

    await t.test('quita a un alumno de la clase', async () => {
      const list = await request(`/classes/${code}/students`, { cookie })
      const sofia = list.body.find((s) => s.firstName === 'Sofía')
      assert.equal((await request(`/classes/${code}/students/${sofia.id}`, { method: 'DELETE', cookie })).status, 204)
      assert.equal((await request(`/classes/${code}/students/${sofia.id}`, { method: 'DELETE', cookie })).status, 404)
      assert.equal((await request(`/classes/${code}/students/abc`, { method: 'DELETE', cookie })).status, 400)
    })

    await t.test('un profesor no ve ni toca las clases de otro, y sin sesión no se entra', async () => {
      const other = await teacher('otro@colegio.es')
      for (const [method, path, body] of [
        ['GET', `/classes/${code}/results`], ['PATCH', `/classes/${code}`, { name: 'Robada' }],
        ['POST', `/classes/${code}/students/bulk`, { text: 'A B, a@b.es' }], ['GET', `/classes/${code}/students`],
      ]) {
        assert.equal((await request(path, { method, cookie: other, body })).status, 404, `${method} ${path}`)
      }
      assert.deepEqual((await request('/classes/dashboard', { cookie: other })).body, { classes: 0, students: 0, finished: 0, average: null, perClass: [] })
      assert.equal((await request('/classes/dashboard')).status, 401)
    })
  } finally {
    server?.close()
    restore()
    await pg.close()
  }
})

test('los datos ficticios de demostración rellenan el panel', async () => {
  const { pg, restore } = await startFixtureDatabase()
  try {
    const { seedDemoClass, DEMO } = await import('../src/db/seedDemoClass.ts')
    await seedDemoClass()
    const { dashboard } = await import('../src/services/education.ts')
    const teacherId = (await pg.query('select id from users where email = $1', [DEMO.teacher.email])).rows[0].id
    const panel = await dashboard(teacherId)
    assert.equal(panel.classes, 3)
    assert.equal(panel.students, 24 + 24 + 10 + 1)
    assert.ok(panel.finished > 30)
    assert.ok(panel.average > 4 && panel.average < 10)
    assert.ok(panel.perClass.every((c) => c.course !== null))
    // Datos de demostración: solo correos ficticios.
    const real = (await pg.query("select count(*)::int as n from class_students where email not like '%@naturemaps.test'")).rows[0].n
    assert.equal(real, 0)
  } finally {
    restore()
    await pg.close()
  }
})

test('test final: el profesor lo prepara y publica, el alumno lo hace y se corrige en el servidor', async (t) => {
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
    const teacher = (await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Profe', email: 'profe@colegio.es', password: 'contraseña1', isTeacher: true } })).cookie
    const small = (await request('/classes', { method: 'POST', cookie: teacher, body: { name: '1º Primaria', course: '1º Primaria', code: 'PEQUES1' } })).body
    const big = (await request('/classes', { method: 'POST', cookie: teacher, body: { name: '1º Bach', course: '1º Bachillerato', code: 'GRANDES1' } })).body
    const none = (await request('/classes', { method: 'POST', cookie: teacher, body: { name: 'Sin curso', code: 'SINCURSO' } })).body
    for (const email of ['ana@alumnos.es', 'bea@alumnos.es']) {
      await request('/classes/PEQUES1/students', { method: 'POST', cookie: teacher, body: { firstName: email.slice(0, 3), lastName: 'Alumna', email } })
    }
    const student = async (email) => (await request('/auth/alumno', { method: 'POST', body: { classCode: 'PEQUES1', email } })).cookie
    let config
    let own

    await t.test('el banco depende del nivel del curso y sugiere cinco preguntas', async () => {
      config = (await request('/classes/PEQUES1/test', { cookie: teacher })).body
      assert.equal(config.level, 'basico')
      assert.equal(config.configured, false)
      assert.equal(config.published, false)
      assert.equal(config.questions.filter((q) => q.selected).length, 5)
      assert.ok(config.questions.every((q) => q.own === false))
      const advanced = (await request('/classes/GRANDES1/test', { cookie: teacher })).body
      assert.equal(advanced.level, 'avanzado')
      const prompts = new Set(config.questions.map((q) => q.prompt))
      assert.ok(advanced.questions.every((q) => !prompts.has(q.prompt)))
      assert.equal((await request('/classes/SINCURSO/test', { cookie: teacher })).status, 409)
    })

    await t.test('el banco se crea una sola vez', async () => {
      await request('/classes/PEQUES1/test', { cookie: teacher })
      const keys = (await pg.query('select count(*)::int as n, count(distinct template_key)::int as d from edu_questions where template_key is not null')).rows[0]
      assert.equal(keys.n, keys.d)
    })

    await t.test('pregunta propia de verdadero/falso y de opción múltiple, con validaciones', async () => {
      const vf = await request('/classes/PEQUES1/questions', { method: 'POST', cookie: teacher, body: { type: 'true_false', prompt: 'El laurel tiene hojas aromáticas.', correct: true, explanation: 'Se usan en la cocina.' } })
      assert.equal(vf.status, 201)
      assert.deepEqual([vf.body.options, vf.body.correctIndex, vf.body.own, vf.body.shared], [['Verdadero', 'Falso'], 0, true, false])
      own = (await request('/classes/PEQUES1/questions', { method: 'POST', cookie: teacher, body: { type: 'multiple', prompt: '¿Qué árbol hay en el patio?', options: ['Ficus', 'Pino', 'Olivo'], correctIndex: 0, saveToBank: true } })).body
      assert.equal(own.shared, true)
      for (const body of [
        { type: 'multiple', prompt: 'X', options: ['A'], correctIndex: 0 }, { type: 'multiple', prompt: 'X', options: ['A', 'B'], correctIndex: 2 },
        { type: 'multiple', prompt: 'X', options: ['A', 'a'], correctIndex: 0 }, { type: 'true_false', prompt: 'X' }, { type: 'otro', prompt: 'X' }, { type: 'true_false', prompt: '  ', correct: true },
      ]) assert.equal((await request('/classes/PEQUES1/questions', { method: 'POST', cookie: teacher, body })).status, 400, JSON.stringify(body))
      // La compartida sale en otra clase del mismo profesor; la que no, no.
      const other = (await request('/classes/GRANDES1/test', { cookie: teacher })).body
      assert.ok(other.questions.some((q) => q.id === own.id))
      assert.ok(!other.questions.some((q) => q.id === vf.body.id))
      // Y otro profesor no ve ninguna.
      const stranger = (await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Otro', email: 'otro@colegio.es', password: 'contraseña2', isTeacher: true } })).cookie
      await request('/classes', { method: 'POST', cookie: stranger, body: { name: 'Suya', course: '1º Primaria', code: 'SUYA1' } })
      assert.ok(!(await request('/classes/SUYA1/test', { cookie: stranger })).body.questions.some((q) => q.own))
    })

    await t.test('guarda el orden, publica y rechaza preguntas ajenas o demasiadas', async () => {
      const ids = config.questions.slice(0, 3).map((q) => q.id).reverse().concat(own.id)
      const saved = await request('/classes/PEQUES1/test', { method: 'PUT', cookie: teacher, body: { questionIds: ids, publish: true } })
      assert.equal(saved.status, 200)
      assert.equal(saved.body.published, true)
      assert.equal(saved.body.configured, true)
      assert.deepEqual(saved.body.questions.filter((q) => q.selected).map((q) => q.id), ids)
      const advancedId = (await request('/classes/GRANDES1/test', { cookie: teacher })).body.questions.find((q) => !q.own).id
      assert.equal((await request('/classes/PEQUES1/test', { method: 'PUT', cookie: teacher, body: { questionIds: [advancedId] } })).status, 400)
      assert.equal((await request('/classes/PEQUES1/test', { method: 'PUT', cookie: teacher, body: { questionIds: [] } })).status, 400)
      assert.equal((await request('/classes/PEQUES1/test', { method: 'PUT', cookie: teacher, body: { questionIds: 'x' } })).status, 400)
    })

    await t.test('el alumno ve el test sin las respuestas y solo con sesión de alumno', async () => {
      const ana = await student('ana@alumnos.es')
      const test = await request('/educativo/test', { cookie: ana })
      assert.equal(test.status, 200)
      assert.equal(test.body.published, true)
      assert.equal(test.body.questions.length, 4)
      assert.ok(test.body.questions.every((q) => q.correctIndex === undefined && q.explanation === undefined))
      assert.equal(test.body.result, null)
      assert.equal((await request('/educativo/test')).status, 401)
      assert.equal((await request('/educativo/test', { cookie: teacher })).status, 403)
      assert.equal((await request('/classes/PEQUES1/test', { cookie: ana })).status, 403)
      assert.equal((await request('/educativo/test/result', { cookie: ana })).status, 404)
    })

    await t.test('corrige pregunta a pregunta y al entregar; repetir sustituye al intento anterior', async () => {
      const ana = await student('ana@alumnos.es')
      const test = (await request('/educativo/test', { cookie: ana })).body
      const correct = (await pg.query('select id, correct_index from edu_questions where id = any($1)', [test.questions.map((q) => q.id)])).rows
      const right = Object.fromEntries(correct.map((row) => [row.id, row.correct_index]))
      const q1 = test.questions[0]
      const hit = await request('/educativo/test/check', { method: 'POST', cookie: ana, body: { questionId: q1.id, choice: right[q1.id] } })
      assert.equal(hit.body.correct, true)
      const miss = await request('/educativo/test/check', { method: 'POST', cookie: ana, body: { questionId: q1.id, choice: (right[q1.id] + 1) % q1.options.length } })
      assert.deepEqual([miss.body.correct, miss.body.correctIndex], [false, right[q1.id]])
      assert.equal((await request('/educativo/test/check', { method: 'POST', cookie: ana, body: { questionId: 999999, choice: 0 } })).status, 404)
      assert.equal((await request('/educativo/test/check', { method: 'POST', cookie: ana, body: { questionId: q1.id, choice: 9 } })).status, 400)

      // Acierta 3 de 4 (la última queda sin contestar).
      const answers = test.questions.slice(0, 3).map((q) => ({ questionId: q.id, choice: right[q.id] }))
      const done = await request('/educativo/test/submit', { method: 'POST', cookie: ana, body: { answers, durationSeconds: 540 } })
      assert.equal(done.status, 201)
      assert.deepEqual([done.body.correct, done.body.total, done.body.grade, done.body.durationSeconds], [3, 4, 7.5, 540])
      assert.deepEqual(done.body.review.map((r) => r.correct), [true, true, true, false])
      assert.equal(done.body.review[3].choice, null)
      assert.equal((await request('/educativo/test/result', { cookie: ana })).body.grade, 7.5)
      assert.equal((await request('/educativo/test', { cookie: ana })).body.result.correct, 3)
      assert.equal((await request('/educativo/test/submit', { method: 'POST', cookie: ana, body: { answers: [{ questionId: 999999, choice: 0 }] } })).status, 400)

      const again = await request('/educativo/test/submit', { method: 'POST', cookie: ana, body: { answers: test.questions.map((q) => ({ questionId: q.id, choice: right[q.id] })), durationSeconds: 300 } })
      assert.equal(again.body.grade, 10)
      assert.equal((await pg.query('select count(*)::int as n from test_attempts')).rows[0].n, 1)
    })

    await t.test('el profesor ve los resultados del test y un test sin publicar no se puede hacer', async () => {
      const results = (await request('/classes/PEQUES1/results', { cookie: teacher })).body
      assert.deepEqual([results.students, results.finished, results.average], [2, 1, 10])
      assert.equal(results.perQuestion.length, 4)
      await request('/classes/PEQUES1/test', { method: 'PUT', cookie: teacher, body: { questionIds: [own.id], publish: false } })
      const bea = await student('bea@alumnos.es')
      assert.equal((await request('/educativo/test', { cookie: bea })).body.published, false)
      assert.equal((await request('/educativo/test/submit', { method: 'POST', cookie: bea, body: { answers: [] } })).status, 409)
    })
  } finally {
    server?.close()
    restore()
    await pg.close()
  }
})
