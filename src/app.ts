import cors from 'cors'
import express from 'express'
import plantsRouter from './routes/plants.js'
import { treesRouter } from './routes/trees.js'
import { speciesRouter } from './routes/species.js'
import { sourcesRouter } from './routes/sources.js'
import { poisRouter } from './routes/pois.js'
import { routesRouter } from './routes/routes.js'
import { sponsorsRouter } from './routes/sponsors.js'
import { greenAreasRouter } from './routes/greenAreas.js'
import { editorialRouter } from './routes/editorial.js'
import { authRouter } from './routes/auth.js'
import { classesRouter } from './routes/classes.js'
import { educativoRouter } from './routes/educativo.js'

export const app = express()

// La sesión viaja en una cookie: solo los orígenes de CORS_ORIGINS reciben respuestas
// con credenciales. El resto sigue con el CORS abierto de siempre (sin cookies), así que
// la API pública no cambia y otra web no puede actuar con la sesión del usuario.
const DEFAULT_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173'
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS ?? DEFAULT_ORIGINS).split(',').map((origin) => origin.trim()).filter(Boolean),
)

app.use(cors((req, callback) => {
  const origin = req.headers.origin
  callback(null, origin && allowedOrigins.has(origin) ? { origin, credentials: true } : { origin: '*' })
}))
app.use(express.json())
app.use('/auth', authRouter)
app.use('/classes', classesRouter)
app.use('/educativo', educativoRouter)
app.use('/plants', plantsRouter)
app.use('/trees', treesRouter)
app.use('/species', speciesRouter)
app.use('/sources', sourcesRouter)
app.use('/pois', poisRouter)
app.use('/routes', routesRouter)
app.use('/sponsors', sponsorsRouter)
app.use('/green-areas', greenAreasRouter)
app.use('/editorial', editorialRouter)

// Página de prueba para identificar plantas desde el navegador.
app.get('/probar', (_req, res) => {
  res.sendFile('identificar.html', { root: 'public' })
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})
