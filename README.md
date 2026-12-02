# Nature MAPS — Backend

API Express + TypeScript, PostgreSQL (Neon o local) y Drizzle ORM para un catálogo botánico de Valencia.

## Servicios de mapas

La precarga offline de rutas y parques con la fuente actual incumple el §4 de
la política del servidor OSM. El [documento de problemas y alternativas](https://github.com/huugok/NatureMaps-Frontend/blob/feat/descarga-ruta-offline/docs/map-services-policy.md)
detalla los puntos aplicables, la evidencia en el código y las propuestas con
Geoapify Map Tiles y Geocoding API. El cambio de proveedor queda pendiente.

## Descarga de rutas sin conexión

`GET /routes/:id/offline?lang=es|va|en` devuelve un paquete de lectura
(`schemaVersion: 3`) con geometría, paradas, fichas de plantas y POIs,
imágenes referenciadas con sus créditos y una revisión del contenido.
El idioma valenciano `va` se resuelve como `ca`; los textos disponibles
conservan su idioma y procedencia. Si una planta o POI referenciado ya no
existe, responde 409. Las paradas patrocinadas conservan el nombre comercial
y la ubicación básica que proporciona el catálogo de rutas.

El frontend descarga las imágenes y las teselas directamente de sus fuentes.
Guarda recorrido, fichas e imágenes en IndexedDB y el mapa en Cache API,
con progreso, cancelación y eliminación. El backend reúne los datos del catálogo
y no realiza la descarga de teselas.

### Comprobación local

`npm run test:routes:offline` valida el contrato HTTP con PGlite y datos de
prueba, sin credenciales ni llamadas a APIs públicas.
`npm run dev:route-offline` inicia en el puerto 3000 una demostración con dos
rutas de cuatro paradas, fichas y una imagen ficticias en una base en memoria.
Descarga solo «Ruta local de prueba»; deja «Ruta local sin descargar» para
comprobar el aviso de indisponibilidad sin conexión. Las dos paradas culturales
de cada recorrido tienen descripción e imagen para comprobar sus fichas.
Permite probar el frontend sin una base de datos remota; las teselas requieren
conexión durante la descarga.

En el frontend, ejecuta build y preview, descarga la ruta de prueba y espera
«Disponible sin conexión». Desactiva la red y recarga para comprobar mapa,
recorrido, fichas e imagen. Las instrucciones y la prueba automatizada de
navegador están en el README del frontend.

Guarda plantas con especie, nombres por idioma, coordenadas e identificador; importa inventario
municipal y conserva el enriquecimiento Wikipedia y la identificación Pl@ntNet.

## Fuentes de datos y estado

| Fuente | Uso implementado |
|---|---|
| Valencia Open Data — Arbolado / Arbratge | Importación paginada de plantas: nombres es/ca, coordenadas, distrito/barrio e identificador municipal. |
| Wikipedia | Búsqueda por nombre científico base: idioma explícito es/en o fallback es → en; descripción, extracto y enlace al artículo. El Wikidata ID se toma de esta respuesta, sin consulta independiente a Wikidata. |
| Wikimedia Commons / archivos de Wikipedia | Foto del artículo y consulta de autor/licencia; se publica solo cuando se obtienen créditos y condiciones reutilizables reconocidas. |
| Pl@ntNet | Integración existente para identificar fotos; se conserva, pero sus resultados todavía no se guardan como observaciones. |

El mapa consulta nuestro catálogo en PostgreSQL; las APIs externas se usan desde el backend para
importar, enriquecer o identificar. No hay búsqueda general implementada en todos los proveedores.

Pendiente, fuera de esta PR: GBIF para taxonomía/sinónimos; OpenStreetMap/Overpass para contexto
geográfico; BDBCV para biodiversidad regional (acceso automatizado y condiciones por confirmar).
También quedan la persistencia de reconocimientos/observaciones y la sincronización de cambios
del inventario. Son líneas previstas, no integraciones ya disponibles ni fechas comprometidas.

## Preparación

```powershell
npm.cmd install
```

Configura `DATABASE_URL` en `.env` con una conexión de Neon o PostgreSQL local. Para local puedes
usar, por ejemplo, `postgresql://usuario:contraseña@localhost:5433/nature_maps`; crea antes esa base
y asegúrate de que PostgreSQL escucha en el puerto indicado. El backend elige el driver según el
host y `db:migrate` crea/aplica las tablas pendientes.
`PORT` es opcional (3000 por defecto). `VALHALLA_URL` (motor de rutas para generar el catálogo;
demo FOSSGIS por defecto) solo la usa `db:seed:routes`, no la API en marcha. No publiques `.env`.
En PowerShell usa `npm.cmd` si la política bloquea `npm.ps1`.

## Comprobar la conexión

```powershell
node docs/check-db.mjs
```

Carga `.env` y ejecuta `SELECT 1 AS ok, current_database() AS database`. Requiere que la base
esté en marcha, no requiere tablas y no modifica datos. Devuelve la base conectada; ante fallo
termina con código 1 y un mensaje sin credenciales. Tiempo de espera máximo: 20 segundos.

## Trabajar sin red: snapshot local de PGlite

`data/` contiene una copia completa de la base de Neon en un `dataDir` de **PGlite**
(PostgreSQL embebido en WASM), comprimido y versionado en el repositorio. Sirve para desarrollar y
probar contra datos reales sin depender del ancho de banda ni de la disponibilidad del proveedor.
No sustituye a Neon en producción: es una fotografía de los datos en la fecha indicada en
`data/snapshot-meta.json`.

```powershell
npm.cmd run dev:snapshot        # backend con los datos del snapshot, sin consultar Neon
npm.cmd run db:snapshot:check   # comprueba recuentos, jsonb y endpoints principales
npm.cmd run db:snapshot         # regenera el snapshot desde Neon (necesita pg_dump y DATABASE_URL)
```

`dev:snapshot` carga el archivo en una base en memoria y desvía el driver de Neon a PGlite, igual
que hacen los tests. Cualquier escritura se pierde al cerrar el proceso. Para datos sintéticos o
importaciones frescas del geoportal sigue estando `npm run dev:local`.

El generador usa la conexión directa de Neon (sin `-pooler`), aplica las migraciones de
`drizzle/`, vuelca solo los datos, verifica el número de filas tabla por tabla contra Neon y
después escribe `data/naturemaps-pglite.tar.gz` junto a su metadato (fecha, filas, tamaño y
SHA-256). Detalles en [data/README.md](data/README.md).

## Modelo y migración actual

El catálogo tiene **seis tablas**, además de `users`:

| Tabla | Contenido |
|---|---|
| `species` | Identidad interna y nombre científico base por fuente. |
| `plant_locations` | Planta, coordenadas, especie, nombre original y referencia municipal. |
| `plant_names` | Nombres comunes por ejemplar e idioma. |
| `species_enrichments` | Texto Wikipedia, Wikidata ID, idioma, enlace y foto opcional con créditos. |
| `species_profiles` | Ficha editorial curada por especie e idioma (se carga con `npm run db:seed`). |
| `data_sources` | Una fila por fuente de datos: organismo, licencia, atribución, logo y fecha de la última descarga. |
| `green_areas` | Parques, jardines y zonas verdes del geoportal municipal, con su contorno (se cargan con `npm run import:zonas-verdes`). |
| `editorial_articles` | Artículos de flora, parques, jardines y paisajismo por idioma (se cargan con `npm run db:seed:editorial`). |

El esquema está en `src/db/schema.ts`. La [guía del modelo](docs/data-model.md) explica relaciones,
normalización, límites y organización del código.

Migraciones: `0000_plant_catalog.sql` (inicial), `0001_nifty_lady_ursula.sql` (`species_profiles`), `0002_data_sources.sql` (`data_sources`), `0003_gigantic_tinkerer.sql`, `0004_far_payback.sql` (`routes`) y `0005_green_areas_editorial.sql`
(`green_areas`, `editorial_articles` y `plant_locations.green_area_id`).
El reinicio de la base de desarrollo ya se completó. Para una instalación nueva usa una base vacía;
los siguientes cambios de esquema se aplican mediante migraciones incrementales.

Detén el servidor con `Ctrl+C`. Desde la raíz:

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run db:migrate
npm.cmd run dev
```

`db:migrate` aplica solo migraciones pendientes a la base indicada por `DATABASE_URL`.
Repetirlo sin cambios pendientes no borra datos. Arrancar el servidor no crea tablas ni importa datos.

## Desplegar los datos de flora y zonas verdes (NM-08)

Los contornos de las zonas verdes y los artículos no viajan en el código: se cargan en la base de
datos. Con `DATABASE_URL` apuntando a Neon, un solo comando hace los tres pasos en orden y es
idempotente (se puede repetir sin duplicar nada):

```powershell
npm.cmd run deploy:nm08 -- --check   # qué hay ahora y qué haría; no escribe nada
npm.cmd run deploy:nm08              # aplica
```

Qué hace, en este orden:

1. `db:migrate` — crea `green_areas`, `editorial_articles` y la columna `plant_locations.green_area_id`.
2. `import:zonas-verdes` — descarga los polígonos del geoportal y recalcula en qué zona cae cada
   ejemplar del arbolado. Es el paso largo: con el inventario completo son varios minutos.
3. `db:seed:editorial` — carga los artículos en castellano, valenciano e inglés.

Al terminar informa de cuántas zonas, artículos y ejemplares asignados hay, y avisa si algún
artículo enlaza con un grupo de zonas que no se haya importado. Rechaza una `DATABASE_URL` que
apunte a `localhost`: para probar sin tocar la base compartida está `npm run dev:local`.

Después de volver a importar arbolado (`import:arbolado`), repetir el paso 2 para que los
ejemplares nuevos queden asignados a su zona.

Esto carga los datos, pero no basta para que se vean en la app desplegada: hace falta además
mergear y volver a desplegar backend y frontend. El orden completo, con qué comprobar en cada
paso y cómo volver atrás, está en la [guía de despliegue](docs/despliegue-nm08.md).

## Recargar inventario y Wikipedia

Con el servidor arrancado, en otra terminal:

```powershell
curl.exe -X POST "http://localhost:3000/trees/import?limit=20&offset=0"
curl.exe -X POST "http://localhost:3000/species/enrich?limit=20"
Invoke-RestMethod "http://localhost:3000/trees?limit=20&lang=es"
Invoke-RestMethod "http://localhost:3000/species?lang=es"
```

| Endpoint | Función |
|---|---|
| `GET /health` | Comprueba HTTP; no consulta la base. |
| `POST /trees/import?limit=20&offset=0` | Importa una página (1–200 registros), sin duplicar plantas existentes. |
| `GET /trees?limit=20&offset=0&lang=es` | Lista ligera para el mapa: nombres, especie, coordenadas e IDs. |
| `GET /trees/nearby?lat=39.4779&lon=-0.3778&radius=1000&limit=100&lang=es` | Plantas más cercanas a un punto (línea recta, `distance` en metros), ordenadas por distancia. `radius` 50–10000 (default 1000), `limit` 1–1000 (default 100). |
| `GET /trees/:id?lang=ca` | Ficha con nombres disponibles, procedencia, `dataSource` (organismo, licencia, atribución, logo, fecha de descarga) y especie enriquecida. |
| `GET /pois/nearby?lat=39.4742&lon=-0.3785&radius=1500&limit=300&lang=es` | POIs histórico-culturales cercanos (NM-06): ficha completa de cada punto (nombre, categoría, descripción curada, imagen con créditos, ubicación y fuente) más el mapa de fuentes. `detail=lite` devuelve solo lo que pinta el mapa (`summary` de 200 caracteres, `hasProfile`, `imageUrl`); por defecto `full`. |
| `GET /pois/:id` | Un POI con su `dataSource` (licencia y atribución). |
| `POST /pois/import` | Importa las capas de monumentos y recursos turísticos del geoportal municipal (idempotente). |
| `GET /routes` | Catálogo de rutas botánico-culturales predefinidas: listado ligero (sin la geometría) con nombre, tema (`botanica`/`cultural`/`mixta`), forma (`circular`/`lineal`), categoría de longitud (`corta`/`media`/`larga`), distancia, duración, punto de inicio, descripción y nº de paradas. |
| `GET /routes/:id` | Ficha completa de la ruta: añade las paradas en orden (`kind`, nombre, coordenadas) y la geometría del recorrido (`path`), calculada una vez con Valhalla y guardada en BD. 400 si el id no es numérico, 404 si no existe. |
| `GET /sources` | Fuentes de datos registradas con licencia, atribución, logo y fecha de última descarga. |
| `GET /sources/:code` | Una fuente (p. ej. `VALENCIA_ARBOLADO`) con `storedRecords`. |
| `POST /species/enrich?limit=20` | Wikipedia para especies pendientes; admite `lang=es`/`lang=en` y `afterId`. Sin `lang`, conserva el fallback es → en. |
| `GET /species?lang=es` | Nombres distintos por especie y enriquecimiento disponible. |
| `POST /plants/identify` | Integración Pl@ntNet existente; ver su guía. |

Importación: `stored` cuenta plantas nuevas, `excluded` posiciones `Falta`, `skipped` plantas ya
guardadas y `failed` registros inválidos.
Una página con errores puede guardar otras filas y devolver `status: failed` aunque el HTTP sea 200.
`nextOffset` indica la siguiente página y `null` el final. Repetir conserva los datos existentes;
no sincroniza cambios municipales. El ID interno es independiente del identificador municipal.

Enriquecimiento: devuelve `totalSpecies`, `alreadyStored`, `enriched`, `notFound`, `failed`,
`nextAfterId`. Sin `lang`, omite especies con cualquier enriquecimiento Wikipedia y usa es → en
como fallback. Con `lang=es` o `lang=en`, busca solo esa edición y omite únicamente especies que
ya tienen ese idioma. `alreadyStored` cuenta las completadas para ese modo; `language` indica
el idioma solicitado cuando es explícito. Una edición inexistente cuenta como `notFound`, sin
guardar otro idioma en su lugar. Repetir no duplica ni sobrescribe los textos existentes.

Para añadir inglés aunque ya exista español:

```bash
curl -X POST "http://localhost:3000/species/enrich?lang=en&limit=20"
```

Si `nextAfterId` no es `null`, continúa con `afterId` y el mismo `lang`. Para leer inglés, usa
`GET /species?lang=en` o `GET /trees/:id?lang=en`; si falta, la lectura conserva su fallback de
idioma. Se descargan artículos originales de Wikipedia: no se traducen automáticamente textos.
No se necesita migración; cada idioma ocupa una fila de `species_enrichments`.

Los campos anteriores `description`, `culturalExtract`, `wikipediaUrl`, `wikipediaLang`,
`wikidataId`, `imageUrl` siguen disponibles. `culturalExtract` es un alias del extracto enciclopédico.
`enrichment` contiene texto y fuente; `image`, foto y créditos. Sin créditos reconocidos, `imageUrl`
es `null`; un fallo de imagen no descarta el texto.

Pl@ntNet y la página `/probar` se conservan. El reconocimiento todavía no se guarda como
observación. Consulta [la guía de identificación](docs/identificacion-plantas.md).

La ficha de los POIs se llena con `npm run db:seed:pois` a partir de una lista de títulos de Wikipedia
elegidos a mano. El criterio de qué se cura, cómo se elige el título y qué está prohibido (emparejar
por parecido) está en [la guía de curaduría](docs/poi-curaduria.md).

El catálogo de rutas se genera con `npm run db:seed:routes`: doce rutas predefinidas (cuatro por
longitud, con los tres contenidos y una recta en cada longitud) que `generateRoute()` calcula una vez
con Valhalla y guarda tal cual en la tabla `routes` (la API nunca llama al motor de rutas en vivo).
Necesita `DATABASE_URL` y `VALHALLA_URL` (servidor demo FOSSGIS o despliegue Docker propio). Es
idempotente: repetirla regenera y actualiza cada ruta por nombre, útil tras ajustar el generador.

## Desarrollo y comandos

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd test
npm.cmd run test:catalog
npm.cmd run test:pois
npm.cmd run test:profiles
npm.cmd run test:routes
```

El build comprueba TypeScript y compila a `dist/`. Las pruebas ejecutan todas las migraciones,
SQL y HTTP con PGlite y servicios ficticios; no cargan `.env`, no usan Neon ni prueban disponibilidad
de APIs externas. No hay linter: la verificación es `npm test`, que ejecuta todas las suites.

| Comando | Efecto |
|---|---|
| `npm.cmd test` | Todas las suites (catálogo + POIs + perfiles + rutas). |
| `npm.cmd run test:catalog` | Solo la suite del catálogo. |
| `npm.cmd run test:pois` | Solo la suite de POIs. |
| `npm.cmd run test:profiles` | Solo el informe de curaduría (`--dry-run`). |
| `npm.cmd run test:routes` | Solo la suite de rutas (generador con Valhalla simulado + catálogo). |
| `npm.cmd run db:seed:routes` | Genera y guarda las 12 rutas predefinidas con Valhalla; requiere `DATABASE_URL` y `VALHALLA_URL`. Idempotente por nombre. |
| `npm.cmd run db:seed:pois -- --dry-run` | Revisa nombres e idiomas de `CURATED_POIS` sin red ni escritura; sale con 1 si alguno no empareja. |
| `node docs/check-db.mjs` | SELECT de conexión, sin cambios. |
| `npm.cmd run db:generate -- --name=nombre_del_cambio` | Genera SQL y snapshot locales desde el esquema; no modifica Neon. |
| `npm.cmd run db:migrate` | Aplica SQL pendiente a la base configurada. |
| `npm.cmd run db:studio` | Abre Drizzle Studio. |
| `npm.cmd run import:arbolado -- --limit=200 --offset=0` | Descarga el inventario de arbolado de Valencia (CC BY 4.0) página a página; requiere `DATABASE_URL`. Registra licencia y hora de descarga; si falla indica `--offset` para reanudar. |
| `npm.cmd run deploy:nm08 -- --check` | Muestra el estado de zonas verdes y artículos en la base y los pasos que daría; no escribe. |
| `npm.cmd run deploy:nm08` | Migra, importa zonas verdes (y cruza el arbolado) y carga los artículos, en ese orden. Idempotente. |
| `npm.cmd run dev:local` | Backend con base en memoria y datos reales del geoportal; no toca Neon (`-- --arboles=N`). |
| `npm.cmd run db:push` | Solo prototipado; no usar para este cambio versionado. |

Principio: cambiar esquema → generar/revisar migración → comprobar localmente → aplicar → cargar datos.
SQL y `drizzle/meta/` se versionan juntos.
