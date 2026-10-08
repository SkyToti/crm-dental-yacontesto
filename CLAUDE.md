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
| `packages/db/pruebas/` | El arnés: PGlite + `supabase.sql`, que emula lo que Supabase trae de fábrica, y `escenario.sql`: dos empresas ficticias con un usuario de cada puesto, para las pruebas de permisos (`select pruebas.escenario();`, ids por nombre con `pruebas.id('…')`) |
| `packages/db/semilla/` | La semilla «Clínica Dental Ejemplo»: un script que escribe SQL, no una migración |
| `packages/dominio/` | Las reglas compartidas (zona horaria; después, agenda y validaciones). Se importa como `@crm/dominio/<módulo>` |
| `docs/` | `PLAN-FASE-1.md`, `DISENO.md` y `decisiones/` (registros cortos de cada decisión de arquitectura) |
| `scripts/pnpm.mjs` | Deja que los scripts llamen a pnpm sin que pnpm esté en el PATH |

## Comandos

```bash
corepack pnpm install      # pnpm 12.6.0 fijo en package.json; llega por corepack, sin instalar nada global
corepack pnpm check        # LA PUERTA: tipos + pruebas (también las de la base en PGlite) + build
corepack pnpm dev          # la app en http://localhost:5193
node packages/db/semilla/semilla.ts --lunes 2026-10-12 > semilla.sql   # la semilla (sin --lunes: la semana actual)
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
   - **Toda función nuestra fija su `search_path`**, no solo las `SECURITY DEFINER`: el aviso 0011 del Asesor las revisa todas.
   - **Quién ve y quién cambia qué es la matriz de `docs/decisiones/0005-matriz-de-permisos.md`**, aprobada por Diego. Cambiar un permiso es cambiar su prueba primero.
   - **En la nube, cada tabla nueva de `public` le da todo a `service_role`**, también borrar y vaciar (`pg_default_acl`, 7-oct). Donde no debe, se le quita a mano, como en la bitácora.
   - La prueba `002_guardas` falla, y dice cuál, si pasa cualquiera de estas cosas:
     - una tabla de `public` o de `clinico` está sin reglas por fila;
     - `anon` tiene permiso sobre algo, o algún rol de la API entra a `clinico`;
     - una función nuestra no fija su `search_path`;
     - una función no está en ninguna de sus dos listas, que son exactas: la de las que ejecuta `authenticated` y la de las internas. **Cada función nueva se agrega a una de las dos, a propósito**;
     - alguien puede escribir, cambiar, borrar o vaciar la bitácora o las consultas;
     - una tabla no lleva `empresa_id` obligatoria o no tiene su disparador de bitácora.
3. **Las reglas que no pueden fallar viven en la base:** los permisos, los choques de citas (restricción de exclusión) y la bitácora. La pantalla avisa antes, pero decide la base.
   - **La bitácora la escribe un disparador en cada tabla** (`privado.anotar_en_bitacora`), con quién lo hizo. Nadie la cambia ni la borra, ni la llave maestra: también lo impide un disparador.
   - **Lo del expediente se anota sin su contenido:** solo qué fila y qué campos cambiaron. Si no, el dueño leería notas por la bitácora sin dejar su consulta.
   - **El origen de una cita lo pone la base** según el puesto de quien la crea (`privado.sellar_cita`).
4. **El expediente se lee solo por funciones.**
   - Son funciones `SECURITY DEFINER` de `privado`, con `search_path` vacío, que revisan el puesto y anotan cada lectura en `public.consultas`.
   - Las tablas clínicas viven en el esquema `clinico`, que la API no expone y al que ningún rol de la API entra, ni la llave de servicio. Sus reglas por fila niegan todo: son la segunda capa.
   - **Una nota cerrada no cambia ni se borra**, ni con la llave maestra: se corrige con una adenda. La historia clínica, el odontograma y los consentimientos solo crecen: cada cambio es un renglón nuevo.
5. **Migraciones: ya se aplican al proyecto real, así que solo se agregan.** Nunca se edita una que ya está en la nube.
   - El proyecto es `CRM-DENTAL` en Supabase (`<id-del-proyecto-de-desarrollo>`, us-east-1). Lo creó Diego el 7-oct y es de desarrollo, con datos ficticios.
   - Se aplican con el MCP de Supabase (`apply_migration`). La conexión SQL directa da timeout desde esta PC.
   - El MCP les pone su propia versión (la hora en que se aplicaron). Después de aplicarla, el archivo local se renombra a esa versión (`list_migrations`), para que los dos historiales coincidan.
   - **Lo aplicado debe ser idéntico al archivo:** el md5 de `array_to_string(statements, '')` en `supabase_migrations.schema_migrations` es igual al del archivo (comprobado el 7-oct con las 5 migraciones).
     - En la nube van con fin de línea LF. Git en Windows (`core.autocrlf`) les pone `\r` al sacarlas, así que se compara sin ellos: `tr -d '\r' < archivo | md5sum`.
   - Después de cada migración se corre el Asesor de Seguridad (`get_advisors`), y debe salir sin avisos. Las consultas de `002_guardas` también se corren en la nube con `execute_sql`, y deben dar vacío.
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
    - **El repo es privado y debe seguir así.** Diego lo cambió el 7-oct: sin sesión, GitHub da 404 (antes, 200). Ese mismo día salió el primer push, con su OK.
    - Con el remoto, ya corre la revisión automática de cada push a `main`: `pnpm check` y gitleaks (`.github/workflows/check.yml`).
    - Vercel solo para vistas previas, desde la PC, con el OK de Diego.

## De dónde sale

- **Diseño y piezas de UI:** el prototipo `../clientes/prospecto-b/crm-clinico/` (sus datos son de Prospecto B y no se copian).
- **Arquitectura y stack:** la sección 13 del estudio (`../clientes/prospecto-b/estudio-hermano/fuente/secciones/s13.html`) y `../clientes/prospecto-b/estudio-hermano/notas/REVISION-STACK.md`.
