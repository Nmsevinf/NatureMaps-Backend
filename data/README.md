# Snapshot local de la base de datos

| Archivo | Contenido |
|---|---|
| `naturemaps-pglite.tar.gz` | `dataDir` de PGlite con el esquema y los datos del backend. |
| `snapshot-meta.json` | Fecha de captura, versión del servidor, filas por tabla, tamaño y SHA-256 del archivo. |
| `species_enrichments_snapshot.sql` | Reemplazo curado y versionado de los enriquecimientos de Wikipedia del snapshot. |
| `species_flowering_periods_snapshot.sql` | Reemplazo versionado de los periodos de floración del snapshot. |

El snapshot es una copia de solo lectura en la práctica: se carga en una base en memoria y los
cambios se descartan al cerrar el proceso. Está versionado para que cualquier persona pueda
arrancar el backend con datos reales sin credenciales de Neon ni acceso a la red.

## Uso

```bash
npm run dev:snapshot        # arranca el backend contra el snapshot
npm run db:snapshot:check   # verifica recuentos, jsonb y endpoints
```

Para actualizar el resto de los datos desde Neon, con `DATABASE_URL` en `.env` y `pg_dump` instalado:

```bash
npm run db:snapshot
```

El comando regenera ambos archivos. Si el recuento de alguna tabla no coincide con Neon, aborta
sin sobrescribir el snapshot anterior.

## Cómo se genera

1. `pg_dump --data-only --column-inserts --exclude-schema=drizzle` sobre la conexión **directa**
   de Neon (la URL del pooler no sirve para `pg_dump`). El esquema no se copia: está en
   `drizzle/` y lo aplica PGlite desde el journal de migraciones.
2. Carga de los INSERT en una instancia temporal de PGlite (PostgreSQL 17 en WASM).
3. Aplicación de `species_enrichments_snapshot.sql` y `species_flowering_periods_snapshot.sql`,
   que conservan las fotos/textos curados y los periodos de floración locales; después compara
   recuentos. El resto de tablas procede de Neon.
4. `dumpDataDir('gzip')` y escritura del archivo junto a su metadato.

Para reparar o volver a exportar ese bloque curado a partir del snapshot actual:

```bash
node scripts/repair-snapshot-enrichments.mjs
```

El script actualiza `species_enrichments_snapshot.sql`, el blob PGlite y `snapshot-meta.json`.
Las fichas traducidas manualmente quedan con `language = 'es'`; si una imagen no tiene fotografía
identificable, autor o licencia verificables, se deja sin imagen para evitar atribuciones inventadas.

Para reemplazar los periodos de floración desde un SQL completo validado:

```powershell
npm.cmd run db:snapshot:flowering -- "C:\ruta\species_flowering_periods_complete.sql"
```

Comprueba IDs únicos, meses entre 1 y 12, procedencia no vacía y referencias válidas a `species`.
Solo entonces actualiza el SQL versionado, el snapshot y sus metadatos.

`offline_maps` existe en Neon pero no tiene migración en `drizzle/`; el generador la crea con un
DDL mínimo para que el volcado no falle si en el futuro contiene filas.

## Qué hacer cuando el esquema cambie

Tras añadir una migración hay que regenerar el snapshot: el nuevo `drizzle/*.sql` se aplicará al
crear la base temporal. Si la migración añade una tabla, aparecerá sola en el recuento; si elimina
o renombra una tabla, revisa `scripts/snapshot-db.mjs` antes de regenerar.
