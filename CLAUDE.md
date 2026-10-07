# CLAUDE.md: el CRM dental de YaContesto

Las reglas e invariantes de este repo. Se carga sola en las sesiones que trabajan aquí dentro.

- **En qué subfase vamos y qué sigue:** `docs/PLAN-FASE-1.md`.
- **Lo de todo YaContesto:** `../CLAUDE.md` (con quién trabajas, reglas duras) y `../ESTADO.md`.
- **Si una regla de aquí deja de ser cierta, se corrige aquí.** Ante contradicción, manda el código.

## Qué es

- **El producto:** un CRM clínico para clínicas dentales en México. Es **propiedad de YaContesto** (decisión de Diego, 7-oct-2026).
- **La fase 1:**
  - agenda por doctor y sillón, sin choques;
  - pacientes;
  - expediente con odontograma y notas;
  - accesos por puesto con doble factor y bitácora;
  - la recepcionista de WhatsApp (el bot, `../recepcionista-ia-whatsapp`) agenda directo en él.
- **Nombre de trabajo:** «CRM YaContesto». El nombre final y la marca llegan con el logo.

## Estructura

| Ruta | Qué es |
|---|---|
| `apps/web/` | La app: Vite + React 19 de una sola página, sin React en el servidor. Pensada primero para el iPad |
| `packages/db/supabase/migrations/` | El esquema, en SQL con fecha (el formato de la CLI de Supabase) |
| `packages/db/supabase/tests/` | Las pruebas de la base, en pgTAP (`NNN_tema.test.sql`) |
| `packages/db/pruebas/` | El arnés: PGlite + `supabase.sql`, que emula lo que Supabase trae de fábrica |
| `packages/dominio/` | Las reglas compartidas (zona horaria; después, agenda y validaciones). Se importa como `@crm/dominio/<módulo>` |
| `docs/` | `PLAN-FASE-1.md`, `DISENO.md` y `decisiones/` (registros cortos de cada decisión de arquitectura) |
| `scripts/pnpm.mjs` | Deja que los scripts llamen a pnpm sin que pnpm esté en el PATH |

## Comandos

```bash
corepack pnpm install      # pnpm 12.6.0 fijo en package.json; llega por corepack, sin instalar nada global
corepack pnpm check        # LA PUERTA: tipos + pruebas (también las de la base en PGlite) + build
corepack pnpm dev          # la app en http://localhost:5193
```

- **`corepack pnpm check` verde antes de cada commit, con la salida pegada.** Sin evidencia no está hecho.
- En la PowerShell de Diego funciona igual: Node no instala `corepack.ps1`, así que no lo bloquea la política de ejecución.
- **Para verla en el panel del navegador:** `preview_start` con `crm-dental`, que está en `../.claude/launch.json` y corre Vite directo con node.

## Invariantes

1. **Multiempresa.**
   - Toda tabla de negocio lleva `empresa_id`, y las reglas por fila deciden qué ve cada quien.
   - Lo que cambia de una clínica a otra es dato, no código: **prohibido un `if` por clínica**.
2. **Nada expuesto por defecto.**
   - Cada tabla y cada función concede lo suyo, explícito.
   - La migración `20261007230827_cimientos.sql` revoca lo que Supabase concede de fábrica, y también el `EXECUTE` de toda función nueva a `PUBLIC`. Ese último no se quita por esquema: solo de forma global. Lo encontró una prueba el 7-oct.
   - **Las funciones que corren con privilegios de dueño (`SECURITY DEFINER`) viven en el esquema `privado`**, que la API no expone. En `public` se podrían llamar por `/rest/v1/rpc/…`: así lo avisó el Asesor de Seguridad de Supabase (aviso 0029) el 7-oct.
   - La prueba `002_guardas` falla, y dice cuál, si pasa cualquiera de estas cuatro cosas:
     - una tabla de `public` está sin reglas por fila;
     - `anon` tiene permiso sobre algo;
     - una función `SECURITY DEFINER` no fija su `search_path`;
     - `authenticated` ejecuta una función que no está en su lista. Cada función nueva se agrega a esa lista a propósito.
3. **Las reglas que no pueden fallar viven en la base:** los permisos, los choques de citas (restricción de exclusión) y la bitácora. La pantalla avisa antes, pero decide la base.
4. **El expediente se lee solo por funciones.**
   - Son funciones `SECURITY DEFINER` con `search_path` vacío, que revisan el puesto y anotan quién consultó qué.
   - Las tablas clínicas viven fuera de `public`, en un esquema que la API no expone (subfase 1.1).
5. **Migraciones: ya se aplican al proyecto real, así que solo se agregan.** Nunca se edita una que ya está en la nube.
   - El proyecto es `CRM-DENTAL` en Supabase (`<id-del-proyecto-de-desarrollo>`, us-east-1). Lo creó Diego el 7-oct y es de desarrollo, con datos ficticios.
   - Se aplican con el MCP de Supabase (`apply_migration`). La conexión SQL directa da timeout desde esta PC.
   - El MCP les pone su propia versión (la hora en que se aplicaron). Después de aplicarla, el archivo local se renombra a esa versión (`list_migrations`), para que los dos historiales coincidan.
   - Después de cada migración se corre el Asesor de Seguridad (`get_advisors`), y debe salir sin avisos.
6. **Prueba primero.**
   - Cada defecto se reproduce con una prueba que falla antes de arreglarlo.
   - Las de la base son pgTAP: las mismas que algún día correrá `supabase test db` contra la nube.
7. **PGlite no es Supabase.**
   - `pruebas/supabase.sql` emula `auth.uid()`, `auth.jwt()`, los roles `anon`, `authenticated` y `service_role`, y los permisos de fábrica.
   - Lo que depende de Supabase de verdad (Auth, Realtime, Storage) se prueba contra el proyecto de la nube.
   - `000_motor` comprueba que el motor de pruebas siga haciendo lo que necesitamos: si se actualiza PGlite y algo se rompe, ese archivo falla primero.
8. **Datos ficticios y marcados** («ficticia», «ejemplo»).
   - Nunca datos reales de pacientes en el repo, en las pruebas ni en los registros.
   - No se copia `src/datos.ts` del prototipo: trae datos de la visita a Prospecto B.
9. **Dependencias.**
   - pnpm espera 24 h antes de instalar una versión nueva y no corre scripts de instalación, salvo los de la lista de `pnpm-workspace.yaml`.
   - El lockfile va en el repo.
   - Una dependencia entra cuando se usa, no antes.
10. **El diseño es `docs/DISENO.md`**, el del prototipo:
    - un solo acento, el lima;
    - el rojo y el azul solo con significado clínico;
    - nada bajo 11 px;
    - contraste medido;
    - todo se abre desde algo y regresa a ese algo.
11. **Las fechas se guardan con zona** (`timestamptz`) y se muestran en la zona de la sucursal, con `@crm/dominio/tiempo`. Nunca `new Date("…")` sin zona.
12. **Push y publicación.**
    - Commit local, siempre. El push a `github.com/SkyToti/CRM-DENTAL` lo decide Diego.
    - **El repo debe ser privado.** El 7-oct estaba público: hay que cambiarlo antes del primer push.
    - Vercel solo para vistas previas, desde la PC, con el OK de Diego.

## De dónde sale

- **Diseño y piezas de UI:** el prototipo `../clientes/prospecto-b/crm-clinico/` (sus datos son de Prospecto B y no se copian).
- **Arquitectura y stack:** la sección 13 del estudio (`../clientes/prospecto-b/estudio-hermano/fuente/secciones/s13.html`) y `../clientes/prospecto-b/estudio-hermano/notas/REVISION-STACK.md`.
