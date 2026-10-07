# 0004 · Las pruebas de la base corren en PGlite, sin Docker

**Fecha:** 7-oct-2026 · **Estado:** vigente

## Contexto

- **La ruta oficial no corre en esta PC.** Para probar en local, Supabase pide Docker (`supabase start`, `supabase test db`), y la PC de Diego no tiene ni Docker ni WSL (verificado el 7-oct). Instalarlos es su clic: ~1 h, con reinicio.
- **Contra la nube tampoco hay buen camino.** La conexión SQL directa a Supabase da timeout desde esta PC (`../CLAUDE.md` §4).

## Decisión

- **Las pruebas de la base son archivos pgTAP** (`packages/db/supabase/tests/NNN_*.test.sql`), los mismos que algún día correrá `supabase test db`.
- **Corren en PGlite 0.5.8**, que es PostgreSQL 17 compilado a WebAssembly, dentro de Node. Trae `btree_gist`, `pg_trgm`, `unaccent` y `pgcrypto`, y pgTAP viene en `@electric-sql/pglite-pgtap`.
- **El arnés arma cada base igual que el proyecto real:**
  1. primero `pruebas/supabase.sql`, que trae los roles de la API, `auth.uid()`, `auth.jwt()` con las definiciones de Supabase y los permisos de fábrica;
  2. después las migraciones, en orden.
- **Cada archivo corre en una base nueva**, en una transacción que se deshace al final.
- **`000_motor.test.sql` comprueba que el motor siga sirviendo:** la exclusión, los trigramas sin acentos, las reglas por fila al cambiar de rol y pgTAP. El 7-oct pasó entero.

## Consecuencias

- **`pnpm check` prueba la base sin internet y en unos 5 segundos**, en la PC y en GitHub Actions.
- **Lo que PGlite no tiene se prueba contra el proyecto de la nube** desde la subfase 1.2: Auth, Realtime, Storage y el Asesor de Seguridad de Supabase.
- **Si una actualización de PGlite rompe algo, falla primero `000_motor`.**
