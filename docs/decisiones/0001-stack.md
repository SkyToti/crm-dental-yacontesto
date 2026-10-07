# 0001 · El stack: el del estudio, endurecido

**Fecha:** 7-oct-2026 · **Estado:** vigente

## Contexto

- El stack se investigó para el estudio del Dr. Prospecto:
  - la sección 13 trae 61 fichas, cada una con su fuente oficial;
  - la revisión del 3-oct (`notas/REVISION-STACK.md`) suma 67 fuentes.
- Diego decidió que el CRM es de YaContesto y que se construye ya, con unas 2 semanas de Claude por delante. No hay tiempo para reabrir la elección.

## Decisión

**La app:**
- TypeScript estricto, con `noUncheckedIndexedAccess`;
- React 19 + Vite 8 como app de una sola página, **sin React en el servidor**: la falla CVE-2025-55182, de 10.0, solo afecta a React en el servidor;
- Tailwind 4 y Motion 13.

**Después, cuando se usen:** TanStack Router y Query, React Hook Form + Zod.

**La base y el servidor:**
- Supabase (PostgreSQL 17) para la base, los accesos, los archivos y el tiempo real;
- funciones de Vercel para lo corto que necesita llaves;
- Railway para los trabajadores de la fase 2.

**La instalación:**
- pnpm 12.6.0 por corepack, con 24 h de espera para versiones nuevas y sin scripts de instalación (`pnpm-workspace.yaml`);
- workspaces: `apps/web`, `packages/db` y `packages/dominio`.

**Las versiones:** son las del prototipo, que ya funcionan juntas.

## Consecuencias

- **Quién lo puede mantener:** cualquiera que sepa React y PostgreSQL. No hay piezas exóticas.
- **TypeScript 7 todavía no trae API**, así que typescript-eslint no corre con él. Se agrega con `@typescript/typescript6` en paralelo cuando haga falta, o en la 7.1.
- **Cómo se corre pnpm:** se invoca como `corepack pnpm`, y `scripts/pnpm.mjs` deja que los scripts se llamen a sí mismos.
