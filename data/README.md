# Snapshot local de la base de datos

| Archivo | Contenido |
|---|---|
| `naturemaps-pglite.tar.gz` | `dataDir` de PGlite con el esquema y **todas** las filas de la base de Neon. |
| `snapshot-meta.json` | Fecha de captura, versión del servidor, filas por tabla, tamaño y SHA-256 del archivo. |

El snapshot es una copia de solo lectura en la práctica: se carga en una base en memoria y los
cambios se descartan al cerrar el proceso. Está versionado para que cualquier persona pueda
arrancar el backend con datos reales sin credenciales de Neon ni acceso a la red.

## Uso

```bash
npm run dev:snapshot        # arranca el backend contra el snapshot
npm run db:snapshot:check   # verifica recuentos, jsonb y endpoints
```

Para actualizarlo, con `DATABASE_URL` en `.env` y `pg_dump` instalado:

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
3. Comparación del `count(*)` exacto de las 15 tablas públicas contra Neon.
4. `dumpDataDir('gzip')` y escritura del archivo junto a su metadato.

`offline_maps` existe en Neon pero no tiene migración en `drizzle/`; el generador la crea con un
DDL mínimo para que el volcado no falle si en el futuro contiene filas.

## Qué hacer cuando el esquema cambie

Tras añadir una migración hay que regenerar el snapshot: el nuevo `drizzle/*.sql` se aplicará al
crear la base temporal. Si la migración añade una tabla, aparecerá sola en el recuento; si elimina
o renombra una tabla, revisa `scripts/snapshot-db.mjs` antes de regenerar.
