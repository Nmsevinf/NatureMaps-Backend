# AGENTS.md — NatureMaps-Backend

Guía para agentes (y personas) que trabajen en este repositorio. Mantenerla actualizada cuando
cambien los comandos, la estructura o las convenciones.

> Última verificación: 2026-11-12 · rama `feat/rutas-catalogo` (desde `main` @ `b1ab2b4`, POIs incluidos).
> Catálogo de rutas predefinidas: migración `0004`, generador con Valhalla, `/routes` y seed `db:seed:routes`.

## Qué es este proyecto

**Nature MAPS** (referido como *Flower MAP* en la documentación de diseño) es una guía botánica
turística multilingüe centrada en Valencia. Este repositorio es el **backend**: una API
Express + TypeScript sobre PostgreSQL (Neon) con Drizzle ORM.

El backend actúa como **capa de integración y normalización** sobre fuentes de datos abiertas; no
pretende ser una base botánica construida desde cero.

- Backend (este repo): `github.com/huugok/NatureMaps-Backend`
- Frontend (repo hermano, misma carpeta padre): `github.com/huugok/NatureMaps-Frontend`
- Documentación de producto compartida: `../docs/` (PDF/ODT/XLSX: requisitos, DAFO,
  estudio de competidores, proyección de ingresos)
- Documentación histórica del prototipo: [docs del archivo](https://github.com/huugok/NatureMaps-Backend/tree/032d4f8f722a5a246e79a9e967b805cdad87f6f7/docs),
  conservadas en el tag remoto `archive/explore-open-data` (`032d4f8`, incluye `e0b8dfa`)
  (`Nature_MAPS_Requisitos.pdf`, `Lluvia_de_ideas.pdf`, `Flower MAP — Data Sources.md`)
- Convenciones para agentes: `docs/agents/` (`issue-tracker.md`, `triage-labels.md`,
  `domain.md`, `git-workflow.md`)

No hay monorepo ni workspace: cada repo se instala y se ejecuta por separado con `npm`.

## Estado de ramas (leer antes de empezar)

`origin/main` ya incluye identificación Pl@ntNet (`/plants/identify`, página `/probar`), además
del scaffold. La antigua rama `explore_open_data` fue retirada; su prototipo se conserva en el
tag remoto `archive/explore-open-data` (`032d4f8`, posterior a `e0b8dfa`):

- ingesta de arbolado de Valencia Open Data + tabla `trees`
- enriquecimiento de especies vía Wikipedia/Wikidata + tabla `species`
- endpoints `/trees` y `/species`
- `CLAUDE.md`, `README.md` y `docs/` propios de esa rama

Para consultar el archivo desde otro clon: `git fetch origin tag archive/explore-open-data`,
y después `git show archive/explore-open-data:<ruta>`.
Las instrucciones actuales para agentes se mantienen solo en este archivo; no copiar las del prototipo.

En `feat/plant-data-model`, `docs/data-model.md` describe seis tablas de catálogo (incluye `species_profiles` y `data_sources`), con `users`
conservada del scaffold. Migraciones: `0000_plant_catalog`, `0001_nifty_lady_ursula` (`species_profiles`) y `0002_data_sources`; el reinicio experimental se describe
en «Decisión de reinicio de la base de prueba», más abajo. `/trees` y `/species` usan el modelo simplificado;
Wikipedia, Wikidata e imágenes están adaptados.
Documentación vigente: [README.md](README.md) para comandos y
[docs/data-model.md](docs/data-model.md) para el modelo y flujo de importación.
El archivo conserva el código y los documentos originales; no es una copia de seguridad de la
base ni de las migraciones intermedias descartadas. La documentación vigente está en este checkout.

## Stack

- Node.js (probado con v26), npm, ESM (`"type": "module"`).
- Express 5, CORS abierto (`cors()` sin opciones) y `express.json()`.
- PostgreSQL en Neon vía `@neondatabase/serverless` + `drizzle-orm/neon-http`.
- Drizzle Kit para generar/aplicar migraciones y `drizzle-kit studio`.
- `tsx watch` en desarrollo, `tsc` para el build.

## Comandos

```bash
npm install
npm run dev            # tsx watch src/index.ts
npm run dev:local      # backend con base en memoria y datos reales del geoportal; no toca Neon (--arboles=N)
npm run build          # tsc -> dist/
npm test               # todas las suites (catálogo + POIs + perfiles + rutas)
npm run test:catalog   # Node Test Runner + tsx + PGlite; sin .env ni servicios externos
npm run test:pois      # suite de POIs (mismo harness PGlite)
npm run test:profiles  # informe de curaduría (formato del `--dry-run`, sin base)
npm run test:routes    # suite de rutas (generador con Valhalla simulado + catálogo)
npm start              # node dist/index.js

npm run db:generate    # migraciones SQL desde src/db/schema.ts -> drizzle/
npm run db:migrate     # aplica migraciones
npm run db:seed        # seed idempotente del contenido editorial (species_profiles)
npm run db:seed:pois   # seed de fichas de POIs (títulos de Wikipedia curados)
npm run db:seed:routes # genera y guarda las 12 rutas predefinidas con Valhalla; requiere DATABASE_URL y VALHALLA_URL
npm run import:arbolado # descarga el inventario de Valencia (--limit, --offset); requiere DATABASE_URL
npm run import:zonas-verdes # zonas verdes del geoportal + cruce con el arbolado (NM-08); idempotente
npm run db:seed:editorial   # artículos de flora y zonas verdes en es/ca/en (NM-08); idempotente
npm run deploy:nm08         # los tres pasos de NM-08 en orden sobre Neon (--check para no escribir; docs/despliegue-nm08.md)
npm run test:zonas-verdes   # suite de zonas verdes y contenido editorial
npm run db:push        # empuja el schema sin migraciones (solo prototipado)
npm run db:studio      # Drizzle Studio
node docs/check-db.mjs # SELECT de conexión; sin cambios en datos
```

En PowerShell, si la política bloquea `npm.ps1`, usar `npm.cmd` con los mismos argumentos.

No hay linter. Para cambios del catálogo, de POIs o de rutas ejecutar `npm run build` y `npm test`
(o una sola suite con `npm run test:catalog` / `npm run test:pois` / `npm run test:profiles` /
`npm run test:routes`). Las suites ejecutan la migración
y el SQL real sobre PGlite, y prueban HTTP con un upstream ficticio; no demuestran disponibilidad de
Neon ni de las APIs públicas.

## Variables de entorno

`.env` está gitignored. Partir de `.env.example`:

- `DATABASE_URL` — cadena de Neon, con `sslmode=require`.
- `PORT` — puerto HTTP (por defecto `3000`).
- `VALHALLA_URL` — motor de rutas Valhalla (demo FOSSGIS `https://valhalla1.openstreetmap.de` o
  despliegue Docker propio). Solo lo usa `npm run db:seed:routes` para generar el catálogo de rutas
  predefinidas; la API en marcha no llama a Valhalla. Sin esta variable el generador falla con 500.

Nunca leer, imprimir ni commitear valores reales de `.env`.

### Rotación de credenciales

- **2026-10-28 — `DATABASE_URL` rotada.** La cadena de conexión de Neon quedó
  expuesta en una sesión de trabajo (chat del agente) y se restableció la
  contraseña en Neon. **Si tenías la cadena anterior configurada en tu `.env`
  local, ya no funciona**: pide la cadena nueva y actualiza tu `.env`. La
  cadena válida vive únicamente en `.env`; cualquier copia anterior (historial
  de chat incluido) es inválida: no usarla, no compartirla y rotar de nuevo si
  reaparece en algún sitio.
- **2026-10-28 — `PLANTNET_API_KEY` rotada** (quedó expuesta en esa misma
  sesión). **Si tenías la clave anterior configurada, ya no funciona**: pide
  la nueva y actualiza tu `.env`. La clave válida vive únicamente en `.env`;
  cualquier copia anterior es inválida.

## Estructura y capas

```
src/index.ts        Carga .env e inicia el servidor HTTP
src/app.ts          App Express: CORS, JSON, GET /health, monta routers
src/db/index.ts     Cliente Drizzle (neon-http) a partir de DATABASE_URL
src/db/schema.ts    Tablas Drizzle
src/routes/         Routers (solo cablean rutas -> controladores)
src/controllers/    Handlers HTTP: parsean request, responden, sin lógica de negocio
src/services/       Lógica de negocio e integración con APIs externas
src/middlewares/    Cross-cutting (validación, errores, auth) — vacío por ahora
docs/agents/        Convenciones para agentes (issue tracker, domain docs)
```

Regla de capas a seguir en features nuevas: **routes → controllers → services**, y middlewares para
lo transversal. No poner lógica ni acceso a datos directamente en los handlers de rutas.

En `main` ya hay router/controlador/servicio para Pl@ntNet. La ingesta normalizada está en
`src/services/inventoryImport.ts`; `valenciaOpenData.ts` obtiene/valida/normaliza y no accede a BD.
`treeCatalog.ts` devuelve una lista ligera; la ficha incluye procedencia y especie enriquecida.
Las posiciones municipales `Falta` se excluyen sin almacenarlas. `stored` cuenta plantas nuevas,
`excluded` posiciones ausentes y `skipped` plantas ya guardadas. No hay `runId` ni `located`.
Los nombres se guardan por ejemplar e idioma para no mezclar `macho`/`hembra`.
`neon-http` no admite callbacks interactivos `db.transaction`: usar batches transaccionales para
las escrituras relacionadas. El importador usa un bloqueo transaccional por conjunto de datos.

## Modelo de datos y procedencia

Catálogo actual: `species`, `plant_locations`, `plant_names`, `species_enrichments`,
`data_sources` (licencia, atribución, logo y fecha de descarga por fuente),
`species_profiles` (ficha editorial curada por especie/idioma, cargada con `npm run db:seed`,
idempotente y adjunta al taxón existente por nombre científico; los textos curados mandan sobre
Wikipedia con `coalesce` y las fotos siguen en `species_enrichments`),
`pois` y `poi_profiles` (NM-06) y `routes` (migración `0004_far_payback`): catálogo de rutas
botánico-culturales predefinidas. Cada fila guarda nombre (único), theme, shape, length_category,
métricas reales de Valhalla, punto de inicio (la primera parada real; el centro de búsqueda es
solo un parámetro interno del generador), descripción, `stops` (jsonb, paradas en orden con
kind/id/nombre/coords/speciesId) y `path` (jsonb, geometría ya decodificada): la ficha se pinta desde BD sin llamar
al motor de rutas en vivo. El generador vive en `src/services/routeGenerator.ts` (`generateRoute`,
método reutilizable; la seed solo trae las 12 definiciones) y devuelve rutas circulares (anillo de
paradas repartidas) o lineales (si la zona no da para cerrar el anillo, siempre con la longitud
objetivo de su categoría). Valhalla se consulta por pares consecutivos de puntos (2 locations por
petición) para no depender del límite de waypoints. Para que la traza sea circular, las paradas se
pegan al anillo (banda del 60 %–140 % del radio, una parada cada ~350 m) y los tramos se piden
directos entre paradas, para que el camino siga las calles de verdad; si un tramo hace ida y vuelta
por la misma calle, esa parada se aparta y el intento se repite.
Consultar `docs/data-model.md` antes de cambiar importación o lectura. `users` se conserva.
El usuario redujo expresamente el alcance a plantas, Wikipedia y la integración Pl@ntNet existente.
No recrear logs, payloads completos ni infraestructura genérica para proveedores futuros.
`plant_locations` guarda fuente, ID/enlace externos y fecha; los nombres heredan esa procedencia.
`(source, external_id)` evita plantas duplicadas; `(source, scientific_name)` agrupa etiquetas dentro
de una fuente sin reconciliar taxones entre proveedores. No usar `toBinomialName()` como identidad global.
`POST /species/enrich?lang=es|en` carga solo la edición solicitada y detecta pendientes por idioma;
sin `lang`, conserva el modo anterior es → en para especies sin ningún enriquecimiento. No sobrescribir
otros idiomas ni guardar fallback con una etiqueta de idioma incorrecta. La lectura elige el idioma
disponible según `lang` y sus fallbacks; no es traducción automática.
Wikipedia guarda texto, Wikidata, enlace y fecha por especie/idioma. Créditos/licencias son columnas
simples del enriquecimiento; las condiciones municipales comunes permanecen en el adaptador.
Solo se guardan imágenes con créditos y condiciones reconocidas; no hay cola de imágenes pendientes.
Pl@ntNet no persiste observaciones: no añadir tablas sin implementar un flujo que las utilice.

Tablas del prototipo archivado (no confundir con la migración inicial nueva):

- `trees` — árboles importados de Valencia Open Data. `external_id` (= `idarbol`) único; nombres
  científico/común (es/ca), distrito, barrio, lat/lon; `source` y `imported_at`.
- `species` — enriquecimiento cultural por especie, clave = nombre binomial normalizado (único);
  `wikidata_id`, `wikipedia_lang`, `wikipedia_url`, `description`, `cultural_extract`,
  `image_url`, `source`, `fetched_at`.
- `users` — tabla de ejemplo del scaffold, sin uso todavía.

**Procedencia mínima**: guardar referencias de origen de plantas y enriquecimientos, heredando
lo común sin duplicar tablas/metadatos. Las inserciones deben ser idempotentes sobre su clave natural.

### Decisión de reinicio de la base de prueba

Durante la preparación de esta PR, su autor decidió sustituir las migraciones experimentales por
una inicial limpia, tras indicar en la sesión de trabajo que nadie más las utilizaba y que los
pocos datos de prueba podían recuperarse mediante importación. Codex propuso el procedimiento y,
tras la indicación expresa del autor de borrar y recrear, ejecutó el reset contra la base de
`DATABASE_URL`, seguido de `db:migrate`. Fue una decisión del autor, no una aprobación del equipo.

La base no tenía datos de aplicación al inicio de la tarea; antes del reset ya se había cargado
una muestra de prueba de 13 plantas/5 especies y su Wikipedia. Se eliminaron las tablas de
aplicación existentes y `drizzle.__drizzle_migrations`, incluida la tabla de aplicación `users`.
Los DROP estaban limitados a nombres conocidos: `data_sources`, `import_runs`, `source_records`,
`species_names`, `species_descriptions`, `species_media`, `plant_locations`, `species`, `users`,
y, si existían, `trees`, `plant_names`, `species_enrichments`. No se eliminaron la base Neon,
los roles PostgreSQL ni las cuentas de Neon. No se registró un recuento previo de filas de `users`.

Se descartaron los SQL/snapshots locales intermedios, que no se habían publicado; el tag del
prototipo no conserva esos archivos ni los datos borrados. Se generó la nueva `0000_plant_catalog`
y su snapshot/journal. Tras aplicarla se comprobaron cinco tablas vacías y una entrada de migración;
posteriormente se volvió a importar/enriquecer la muestra. El motivo fue simplificar el modelo
de una base de desarrollo desechable antes de compartir su primera migración.

Las herramientas temporales de reset se retiraron. Los cambios futuros requieren migraciones
incrementales; esta decisión puntual no autoriza nuevos resets.

## Endpoints del prototipo archivado

- `GET /health` → `{ status: 'ok' }`
- `POST /trees/import?limit=200` — descarga N árboles del endpoint ArcGIS de Valencia y los inserta
  (idempotente). Devuelve `{ fetched, stored }`.
- `GET /trees?limit=200` — `{ total, returned, limit, trees }`.
- `GET /trees/nearby?lat=…&lon=…&radius=1000&limit=100&lang=es` — plantas más cercanas a un punto (línea recta, `distance` en metros), ordenadas por distancia; `radius` 50–10000, `limit` 1–1000. 400 si `lat`/`lon` faltan o no son numéricos.
- `GET /pois/nearby` y `GET /pois/:id` (NM-06) — POIs histórico-culturales con la ficha completa (nombre, categoría, descripción curada, imagen con créditos, ubicación y fuente). Se importan con `npm run import:pois` del geoportal municipal (capas `Turismo/202` monumentos y `Turismo/226` recursos) y el contenido se siembra con `npm run db:seed:pois` desde títulos de Wikipedia elegidos a mano en `src/services/poiProfiles.ts` (nunca por parecido de nombre). Las capas BIC/BRL (polígonos, varias geometrías por bien) quedan fuera de esta UT.
- `GET /routes` y `GET /routes/:id` — catálogo de rutas botánico-culturales predefinidas: listado
  ligero (sin geometría) y ficha con paradas ordenadas y `path` guardado en BD. El catálogo se
  genera con `npm run db:seed:routes` (`generateRoute()` + Valhalla); los GET no tienen parámetros
  y abren en navegador. 400 si el id no es numérico, 404 si no existe.
- `GET /sources`, `GET /sources/:code` — fuentes con licencia, atribución, logo y fecha de descarga.
- `GET /trees/:id` — árbol + su `dataSource` (o `null` hasta la primera importación) + su `species` (o `null`); 400 si el id no es numérico, 404 si no existe.
- `POST /species/enrich` — enriquece especies distintas de `trees` que aún no estén guardadas.
  Devuelve `{ totalSpecies, alreadyStored, enriched, notFound, failed }`.
- `GET /species` — `{ total, species }`.
- `GET /species/:id` — ficha completa: fila de catálogo + `profile` editorial + `enrichment` +
  `image` con créditos, `content` resuelto (editorial → Wikipedia) y `locations` paginadas por
  clave (`?afterLocationId=`, `?locationLimit=`, `?lang=`); 400 si el id no es numérico,
  404 si no existe.

Los `GET` no requieren parámetros para poder abrirlos en el navegador
(`http://localhost:3000/trees/1`).

## Integraciones externas

- **Valencia Open Data** (Arbolado): endpoint ArcGIS REST `MapServer/151/query`, sin API key,
  ~157k árboles; usar `resultRecordCount` para limitar y no pedir el inventario completo.
- **Wikipedia REST summary** (`/api/rest_v1/page/summary/{title}`): gratis, probar `es` y caer a
  `en`, con `User-Agent` descriptivo obligatorio por etiqueta de Wikimedia.
- **Wikidata**: el id llega en el propio summary (`wikibase_item`); no hace falta llamada aparte.
- **Valhalla** (`POST {VALHALLA_URL}/route`, `costing: 'pedestrian'`, unidades km): genera las rutas
  del catálogo una sola vez; la respuesta trae `trip.summary` (length km, time s) y `legs[].shape`
  (polilínea encoded precision 6, decodificada en `src/services/valhalla.ts`). El frontend nunca
  llama a Valhalla: lee el `path` guardado en BD.
- Previstas: GBIF, Overpass/OSM, BDBCV, IDEV, AEMET.

Normalización del prototipo: los nombres de Valencia incluyen cultivares/sexo
(`"Morus alba 'Fruitless'"`, `"Phoenix dactylifera hembra"`); usar `toBinomialName()` antes de
buscar en Wikipedia. En el catálogo nuevo se conserva el original y se reconocen solo binomios
simples y calificadores conocidos (cultivar entre comillas, hembra/macho), sin identidad global.

## Convenciones

- **ESM + `nodenext`**: los imports relativos llevan extensión `.js` aunque el fichero sea `.ts`
  (`import { db } from './db/index.js'`). `verbatimModuleSyntax` obliga a `import type` para tipos.
- **TypeScript estricto**: `strict`, `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`.
  Comprobar `undefined` al indexar arrays/objetos y no pasar `undefined` a props opcionales.
- **Schema primero**: cambiar `src/db/schema.ts` y luego `db:generate` + `db:migrate`
  (`db:push` solo para prototipado). No editar tablas a mano.
- Un módulo de servicio por fuente externa (fetch + normalización), y un router/controlador por
  recurso.
- No commitear `.env`, `node_modules` ni `dist` (ya ignorados).
- Estilo: seguir el fichero que se toca (comillas simples, sin punto y coma en el scaffold).
  No hay Prettier/ESLint; no reformatear código ajeno.

## Problemas conocidos

- `npm run build` puede fallar en Windows con
  `Unable to resolve @typescript/typescript-win32-x64` (falta el binario nativo de TypeScript 7).
  `npm run dev` (tsx) no se ve afectado.
- Si aparecen acentos corruptos (`Ã©`) al inspeccionar respuestas, revisar la herramienta de
  inspección antes que el código: Express, el driver de Neon y `fetch` manejan UTF-8 bien.

## Git

`main` está protegida: **no se pushea directo ni se mergea sin PR**. El flujo completo, la
configuración de protección y el versionado están en `docs/agents/git-workflow.md`.

- Rama por cambio: `feat/<slug>`, `fix/<slug>`, `docs/<slug>` o `chore/<slug>`, siempre desde
  `main` actualizado.
- PR obligatoria contra `main`; merge con **squash** y borrado de la rama. Nada de force-push ni de
  borrar `main`.
- Una PR debe pasar build/tipos/lint/tests y estar al día con `main` antes del merge.
- Commits en imperativo con prefijo `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`.
- Versionado por tags semver `vX.Y.Z` en cada repo; subir `package.json` solo en la PR de release.
- Issues: GitHub Issues vía `gh`, repo inferido del remote (`docs/agents/issue-tracker.md`).
  Bloqueos y sub-issues con `scripts/tickets.sh` (`link`, `parent`, `show`).
- Este checkout es el principal del repo: para trabajo en paralelo, usar worktrees en vez de
  ramas sin commitear en el árbol principal.
- No hacer `git push` ni abrir PRs sin que lo pida el usuario.
- El prototipo anterior se consulta mediante `archive/explore-open-data`; no restaurar una
  dependencia de la rama eliminada `explore_open_data`.

## Agent skills

### Descarga de rutas

`GET /routes/:id/offline?lang=` reúne recorrido, paradas, fichas, procedencia y
créditos. Es una lectura sin llamadas externas ni escrituras. `va` se resuelve
como `ca`; `npm run test:routes:offline` prueba el contrato sobre PGlite.
`schemaVersion: 3` entrega contenido sin metadatos ni archivos de mapa.
La cartografía se descarga directamente en el frontend y se conserva con Cache
API, como las zonas, sin lecturas ni escrituras cartográficas en Neon. El README
explica la limitación de la precarga desde el servidor público OSM de esta rama
educativa. Esta tarea usa el esquema existente y no añade migraciones.
`drizzle/` se mantiene igual que main; no ejecutar `db:migrate` ni `db:push`
ni modificar datos de Neon como parte de esta tarea.
No subir archivos cartográficos ni documentos temporales al repositorio.
`npm run dev:route-offline` sirve un recorrido ficticio con PGlite e imagen local
para probar la descarga desde el navegador sin cuota ni conexión a Neon.

### Modo educativo (NM-31 y NM-33)

Panel del profesor y test final. Migraciones `0014_modo_educativo` (curso y ruta de la clase,
`test_attempts`) y `0015_test_final` (`edu_questions`, `class_test_questions`, publicación del test).
Si se mezcla con otra rama que también añada migraciones, renumerar y regenerar el journal.

- Profesor (`/classes`, requiere `is_teacher`): `GET /dashboard`, `PATCH /:code` (nombre, curso, ruta, código o
  `regenerateCode`), `GET /:code/results`, `GET /:code/students` (con su resultado), `POST /:code/students/bulk`
  (`{ text }`, un alumno por línea), `DELETE /:code/students/:id`, `GET|PUT /:code/test` y `POST /:code/questions`.
- Alumno (`/educativo`, sesión de alumno): `GET /test` (sin respuestas correctas), `POST /test/check`,
  `POST /test/submit` y `GET /test/result`. La corrección se hace en el servidor; repetir el test sustituye el intento.
- Nivel del test según el curso: `src/services/educationLevels.ts` (básico 1º–3º Primaria, medio 4º–6º Primaria y
  1º–2º ESO, avanzado 3º–4º ESO y Bachillerato). El banco predefinido (`educationBank.ts`) se crea solo la primera
  vez que se abre la configuración (idempotente por `template_key`): preguntas escritas a mano más plantillas de
  familia botánica calculadas con `species_profiles`.
- Datos ficticios (`seedDemoEducation.ts`, lo ejecuta `seedDemoClass`): tres clases con alumnos `@naturemaps.test` y
  resultados inventados en `dev:snapshot` y `dev:local`. Solo base en memoria; nunca contra Neon.
- Los alumnos solo guardan nombre, apellidos y correo; el detalle por alumno es solo para su profesor.
- Para Neon: `npm run db:migrate` (o pegar `drizzle/0014*.sql` y `0015*.sql` en el editor SQL). No se ha tocado Neon.

### Issue tracker

GitHub Issues vía `gh` (repo inferido del remote). See `docs/agents/issue-tracker.md`.

### Triage labels

Cinco roles canónicos, con el mismo nombre como label. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` en la raíz. See `docs/agents/domain.md`.
