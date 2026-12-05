import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { startFixtureDatabase } from './support/pglite.mjs'

// Login y registro: cuentas con contraseña (usuario y profesor), acceso de alumnos con
// código de clase + correo, cookie de sesión httpOnly y gestión de clases del profesor.
// Arnés compartido: PostgreSQL en WASM tras el protocolo de Neon.

test('login, registro y acceso de alumnos', async (t) => {
  const { pg, restore } = await startFixtureDatabase()
  let server
  try {
    const { app } = await import('../src/app.ts')
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = `http://127.0.0.1:${server.address().port}`

    async function request(path, { method = 'GET', body, cookie, origin } = {}) {
      const headers = {}
      if (body !== undefined) headers['content-type'] = 'application/json'
      if (cookie) headers.cookie = cookie
      if (origin) headers.origin = origin
      const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
      const text = await res.text()
      const setCookie = res.headers.get('set-cookie')
      return {
        status: res.status,
        headers: res.headers,
        body: text ? JSON.parse(text) : null,
        setCookie,
        cookie: setCookie?.split(';')[0] ?? null,
      }
    }

    let teacherCookie
    let classCode

    await t.test('registra una cuenta normal y deja la sesión en una cookie httpOnly', async () => {
      const res = await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Paseante', email: 'Paseante@Ejemplo.es', password: 'contraseña1' } })
      assert.equal(res.status, 201)
      assert.deepEqual(res.body.user, { kind: 'user', id: res.body.user.id, name: 'Paseante', email: 'paseante@ejemplo.es', role: 'usuario', mode: null })
      assert.match(res.setCookie, /^nm_session=[^;]+; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax$/)
      const stored = (await pg.query('select email, password_hash, is_teacher, terms_accepted_at, terms_version from users')).rows[0]
      assert.equal(stored.email, 'paseante@ejemplo.es')
      assert.match(stored.password_hash, /^scrypt\$/)
      assert.ok(!stored.password_hash.includes('contraseña1'))
      assert.equal(stored.is_teacher, false)
      assert.ok(stored.terms_accepted_at instanceof Date)
      assert.equal(stored.terms_version, '2026-12')
    })

    await t.test('sin aceptar las condiciones y la privacidad no crea la cuenta', async () => {
      for (const acceptTerms of [undefined, false, 'true']) {
        const res = await request('/auth/registro', { method: 'POST', body: { acceptTerms, name: 'Sin', email: 'sin@ejemplo.es', password: 'contraseña9' } })
        assert.equal(res.status, 400)
        assert.match(res.body.error, /condiciones de uso y la política de privacidad/)
        assert.equal(res.setCookie, null)
      }
      assert.equal((await pg.query("select count(*)::int as n from users where email = 'sin@ejemplo.es'")).rows[0].n, 0)
    })

    await t.test('no admite correos repetidos ni datos inválidos', async () => {
      assert.equal((await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Otra', email: 'paseante@ejemplo.es', password: 'contraseña2' } })).status, 409)
      assert.equal((await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'X', email: 'no-es-correo', password: 'contraseña2' } })).status, 400)
      const short = await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'X', email: 'x@ejemplo.es', password: 'corta' } })
      assert.equal(short.status, 400)
      assert.match(short.body.error, /8 caracteres/)
      assert.equal((await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, email: 'y@ejemplo.es', password: 'contraseña2' } })).status, 400)
    })

    await t.test('login con correo y contraseña; el error no dice qué falló', async () => {
      const ok = await request('/auth/login', { method: 'POST', body: { email: ' PASEANTE@ejemplo.es ', password: 'contraseña1' } })
      assert.equal(ok.status, 200)
      assert.equal(ok.body.user.role, 'usuario')
      const me = await request('/auth/me', { cookie: ok.cookie })
      assert.equal(me.status, 200)
      assert.equal(me.body.user.email, 'paseante@ejemplo.es')

      const wrongPassword = await request('/auth/login', { method: 'POST', body: { email: 'paseante@ejemplo.es', password: 'otra-cosa' } })
      const unknownEmail = await request('/auth/login', { method: 'POST', body: { email: 'nadie@ejemplo.es', password: 'contraseña1' } })
      assert.equal(wrongPassword.status, 401)
      assert.equal(unknownEmail.status, 401)
      assert.equal(wrongPassword.body.error, unknownEmail.body.error)
    })

    await t.test('sin sesión, con cookie falsificada o tras cerrar sesión, /auth/me responde 401', async () => {
      assert.equal((await request('/auth/me')).status, 401)
      const ok = await request('/auth/login', { method: 'POST', body: { email: 'paseante@ejemplo.es', password: 'contraseña1' } })
      const [name, token] = ok.cookie.split('=')
      const [header, , signature] = token.split('.')
      const forged = Buffer.from(JSON.stringify({ kind: 'user', id: 999, exp: 9999999999 })).toString('base64url')
      assert.equal((await request('/auth/me', { cookie: `${name}=${header}.${forged}.${signature}` })).status, 401)
      const out = await request('/auth/logout', { method: 'POST', cookie: ok.cookie })
      assert.equal(out.status, 204)
      assert.match(out.setCookie, /^nm_session=; .*Max-Age=0/)
    })

    await t.test('la casilla «Soy profesor» crea una cuenta de profesor', async () => {
      const res = await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Profe', email: 'profe@colegio.es', password: 'contraseña3', isTeacher: true } })
      assert.equal(res.status, 201)
      assert.equal(res.body.user.role, 'profesor')
      teacherCookie = res.cookie
    })

    await t.test('el modo elegido se guarda en la cuenta y vuelve en el login de otro dispositivo', async () => {
      const user = await request('/auth/login', { method: 'POST', body: { email: 'paseante@ejemplo.es', password: 'contraseña1' } })
      assert.equal((await request('/auth/me', { method: 'PATCH', body: { mode: 'aventura' } })).status, 401)
      const saved = await request('/auth/me', { method: 'PATCH', cookie: user.cookie, body: { mode: 'aventura' } })
      assert.equal(saved.status, 200)
      assert.equal(saved.body.user.mode, 'aventura')
      const again = await request('/auth/login', { method: 'POST', body: { email: 'paseante@ejemplo.es', password: 'contraseña1' } })
      assert.equal(again.body.user.mode, 'aventura')
      assert.equal((await request('/auth/me', { cookie: again.cookie })).body.user.mode, 'aventura')

      assert.equal((await request('/auth/me', { method: 'PATCH', cookie: user.cookie, body: { mode: 'volar' } })).status, 400)
      // El modo educativo es solo para profesores.
      assert.equal((await request('/auth/me', { method: 'PATCH', cookie: user.cookie, body: { mode: 'educativo' } })).status, 403)
      const teacher = await request('/auth/me', { method: 'PATCH', cookie: teacherCookie, body: { mode: 'educativo' } })
      assert.equal(teacher.status, 200)
      assert.equal(teacher.body.user.mode, 'educativo')
    })

    await t.test('solo un profesor gestiona clases', async () => {
      assert.equal((await request('/classes')).status, 401)
      const user = await request('/auth/login', { method: 'POST', body: { email: 'paseante@ejemplo.es', password: 'contraseña1' } })
      assert.equal((await request('/classes', { method: 'POST', cookie: user.cookie, body: { name: 'Mía' } })).status, 403)
    })

    await t.test('el profesor crea una clase con código generado o escrito por él', async () => {
      const generated = await request('/classes', { method: 'POST', cookie: teacherCookie, body: { name: '4º ESO B' } })
      assert.equal(generated.status, 201)
      assert.match(generated.body.code, /^[A-HJ-KM-NP-Z2-9]{6}$/)
      classCode = generated.body.code

      const chosen = await request('/classes', { method: 'POST', cookie: teacherCookie, body: { name: 'Botánica', code: 'bot-2026' } })
      assert.equal(chosen.status, 201)
      assert.equal(chosen.body.code, 'BOT2026')
      assert.equal((await request('/classes', { method: 'POST', cookie: teacherCookie, body: { name: 'Repetida', code: 'BOT2026' } })).status, 409)
      assert.equal((await request('/classes', { method: 'POST', cookie: teacherCookie, body: { name: 'Mala', code: 'ab' } })).status, 400)
    })

    await t.test('da de alta alumnos con nombre, apellidos y correo', async () => {
      const added = await request(`/classes/${classCode}/students`, { method: 'POST', cookie: teacherCookie, body: { firstName: 'Lucía', lastName: 'García Pérez', email: 'Lucia@Alumnos.es' } })
      assert.equal(added.status, 201)
      assert.equal(added.body.email, 'lucia@alumnos.es')
      assert.equal((await request(`/classes/${classCode}/students`, { method: 'POST', cookie: teacherCookie, body: { firstName: 'Lucía', lastName: 'Otra', email: 'lucia@alumnos.es' } })).status, 409)
      // El mismo correo puede estar en otra clase.
      assert.equal((await request('/classes/BOT2026/students', { method: 'POST', cookie: teacherCookie, body: { firstName: 'Lucía', lastName: 'García Pérez', email: 'lucia@alumnos.es' } })).status, 201)

      const list = await request('/classes', { cookie: teacherCookie })
      assert.deepEqual(list.body.map((c) => [c.code, c.students]), [[classCode, 1], ['BOT2026', 1]])
      const students = await request(`/classes/${classCode}/students`, { cookie: teacherCookie })
      assert.equal(students.body.length, 1)
    })

    await t.test('un profesor no ve ni modifica las clases de otro', async () => {
      const other = await request('/auth/registro', { method: 'POST', body: { acceptTerms: true, name: 'Otro profe', email: 'otro@colegio.es', password: 'contraseña4', isTeacher: true } })
      assert.equal((await request(`/classes/${classCode}/students`, { cookie: other.cookie })).status, 404)
      assert.equal((await request(`/classes/${classCode}/students`, { method: 'POST', cookie: other.cookie, body: { firstName: 'A', lastName: 'B', email: 'a@b.es' } })).status, 404)
      assert.deepEqual((await request('/classes', { cookie: other.cookie })).body, [])
    })

    await t.test('el alumno entra con el código de clase y su correo, sin contraseña', async () => {
      const res = await request('/auth/alumno', { method: 'POST', body: { classCode: ` ${classCode.slice(0, 3).toLowerCase()}-${classCode.slice(3)} `, email: 'LUCIA@alumnos.es' } })
      assert.equal(res.status, 200)
      assert.equal(res.body.user.role, 'alumno')
      assert.equal(res.body.user.name, 'Lucía García Pérez')
      assert.equal(res.body.user.classCode, classCode)
      assert.equal(res.body.user.className, '4º ESO B')
      const me = await request('/auth/me', { cookie: res.cookie })
      assert.equal(me.body.user.role, 'alumno')
      // Un alumno no puede gestionar clases ni elegir modo.
      assert.equal((await request('/classes', { cookie: res.cookie })).status, 403)
      assert.equal((await request('/auth/me', { method: 'PATCH', cookie: res.cookie, body: { mode: 'aventura' } })).status, 403)
    })

    await t.test('el alumno no entra si su correo no está en esa clase', async () => {
      const wrongEmail = await request('/auth/alumno', { method: 'POST', body: { classCode, email: 'nadie@alumnos.es' } })
      assert.equal(wrongEmail.status, 401)
      assert.equal((await request('/auth/alumno', { method: 'POST', body: { classCode: 'ZZZZZZ', email: 'lucia@alumnos.es' } })).status, 401)
      assert.equal((await request('/auth/alumno', { method: 'POST', body: { classCode: '??', email: 'lucia@alumnos.es' } })).status, 400)
    })

    await t.test('CORS con credenciales solo para el frontend; el resto sigue abierto sin cookies', async () => {
      const front = await request('/health', { origin: 'http://localhost:5173' })
      assert.equal(front.headers.get('access-control-allow-origin'), 'http://localhost:5173')
      assert.equal(front.headers.get('access-control-allow-credentials'), 'true')
      const other = await request('/health', { origin: 'https://otra-web.example' })
      assert.equal(other.headers.get('access-control-allow-origin'), '*')
      assert.equal(other.headers.get('access-control-allow-credentials'), null)
    })

    await t.test('el límite de intentos frena pruebas masivas', async () => {
      let last
      for (let i = 0; i < 25; i++) last = await request('/auth/login', { method: 'POST', body: { email: 'x@y.es', password: 'zzzzzzzz' } })
      assert.equal(last.status, 429)
    })
  } finally {
    server?.close()
    restore()
    await pg.close()
  }
})
