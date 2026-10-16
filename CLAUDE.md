# CLAUDE.md: el CRM dental de YaContesto

Las reglas e invariantes de este repo. Se carga sola en las sesiones que trabajan aquí dentro.

- **En qué subfase vamos y qué sigue:** `docs/PLAN-FASE-2.md` (aprobado el 15-oct-2026). La fase 1, con la evidencia de cada subfase y lo que encontró, está en `docs/PLAN-FASE-1.md`.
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
- **Dónde se usa:** sobre todo en las PC de las clínicas (Diego, 7-oct-2026); también en la tableta y el teléfono. Cada pantalla se prueba primero en 1280 px, y también en 1194 y 390.

## Estructura

| Ruta | Qué es |
|---|---|
| `apps/web/` | La app: Vite + React 19 de una sola página, sin React en el servidor. Pensada primero para la PC de la clínica |
| `apps/web/api/` | Las funciones de Vercel (firma web estándar): `personal.ts` (el alta), `contrasena.ts` (cambiar la temporal), desde 1.5 `asistente/v1/` (las de la recepcionista de WhatsApp: seis desde 1.5 y `clinica` desde F2.2) y, desde la holgura (CRM-H1), `acceso.ts` (el dueño restablece la contraseña o el código de alguien de su equipo). En la PC corren dentro de `vite dev` con el plugin de `vite.config.ts`, también las que van en carpetas |
| `apps/web/servidor/` | El código de esas funciones y sus pruebas, con un Supabase falso que firma ES256 como el real. La puerta de la recepcionista de WhatsApp (1.5): `asistente.ts` (el contrato v1 está escrito arriba), `sesionAsistente.ts` (entra con lo que trae la llave) y su Supabase falso, `asistenteFalso.ts` |
| `apps/web/src/agenda/` | La agenda (1.4), lo primero que se ve al entrar: Día, Semana y Mes, la ficha de una cita (desde la holgura, con `CambiarLugar.tsx`: otro doctor u otra sucursal), la cita nueva, `datos.ts` (lo que pide a la base y el canal en vivo), `useAgenda.ts` y `logica.ts` (lo que se prueba sin React) |
| `apps/web/src/pacientes/` | Pacientes (1.3): la lista, la búsqueda, la ficha (con «Agendar cita» desde 1.4 y «Expediente» desde 1.6), el alta y la edición, e «Importar» (solo el dueño). `logica.ts` es lo que se prueba sin React |
| `apps/web/src/expediente/` | El expediente (1.6), que crece desde la ficha: `Expediente.tsx` (las pestañas; cada una lee su parte al abrirse), `Notas.tsx` (el borrador y el cierre con la firma y el código), `Historia.tsx`, `PanelOdontograma.tsx` con `OdontogramaDibujo.tsx` (el del prototipo, con los temporales), `Consentimientos.tsx`, `Consultas.tsx` (quién lo abrió, solo el dueño), `datos.ts` (las envolturas, Storage e `identificarse`) y `logica.ts`. La firma con el dedo es `src/ui/Firma.tsx` (Signature Pad) |
| `apps/web/e2e/` | Las pruebas de punta a punta contra la nube: `accesos.e2e.ts` (1.2), `pacientes.e2e.ts` (1.3) y `agenda.e2e.ts` (1.4: concurrencia, la pantalla, el tiempo real medido y las medidas), `asistente.e2e.ts` (1.5: la llave, la puerta, una carrera con recepción, el punto de WhatsApp en vivo y la llave revocada), `expediente.e2e.ts` (1.6: la doctora anota, firma y cierra con su código; la dueña ve quién lo abrió; el `amr`, el código vencido y las reglas de Storage contra la nube; las medidas; desde 1.7, la lista de notas que llega tarde), `clinica.e2e.ts` (F2.1: la dueña cierra un viernes en «Clínica» y ni la agenda, ni la cita nueva, ni la puerta del asistente lo ofrecen; le abre ese día a una doctora y solo eso se ofrece; cambia un precio y la cita nueva lo muestra; recepción y la doctora no ven «Clínica»; recepción cancela con motivo y, en 390 con la hoja abierta, el aviso de arriba no tapa nada; las medidas de las seis pestañas en 1280, 1194 y 390) y `piloto.e2e.ts` (F2.0: la Clínica Piloto Ficticia que dio de alta el comando; sus cuentas, como recién instaladas, entran con su temporal y su factor; recepción da de alta a un paciente viendo el aviso de privacidad y le agenda; la doctora ve la cita; nada del expediente). Aparte, con el bot real (pide la llave de Anthropic del `.env` del bot y cuesta centavos, así que no van en `e2e`): `whatsapp.e2e.ts` (1.5: agenda con `npm run simulate` y espera la cita en vivo; desde F2.2, el config del bot trae a propósito otro precio y el bot dice el del CRM, la dueña lo cambia en «Clínica» y otro paciente oye el nuevo sin reiniciar el bot, y la confirmación nombra al doctor) y `dia.e2e.ts` (1.7, el guion del día: recepción, el WhatsApp, la doctora y la bitácora de la dueña, contra la vista previa con `--url` o contra la app en la PC). Cómo se levanta el bot, en `bot.ts`. Desde F2.2, `asistente.e2e.ts` coteja `clinica` contra la base (con un cierre y una apertura de prueba que se quitan enseguida) y el doctor de cada cita. Lo que comparten está en `comun.ts` (desde F2.2, también `enClinica` y `salirDeClinica`): las medidas (sin desborde a lo ancho, nada escrito bajo 11 px ni en vertical y, desde 1.7 en toda la pantalla, sin dos textos visibles uno encima del otro ni nada cortado en el borde de la ventana; en la app nada se desplaza a lo ancho a propósito, así que tampoco lo hace ningún contenedor), la firma con el ratón y cómo se mueve una persona por la agenda (`alMesDe` e `irAlDia` leen el mes del título y pasan justo los meses que faltan, esperando el título de cada uno: contar celdas y avanzar se pasaba de largo cuando la agenda estaba un instante en «Cargando», F2.1). El TOTP (RFC 6238), en `@crm/dominio/totp` |
| `apps/web/scripts/` | La revisión de 1.7, portada del prototipo, sobre el build o contra la vista previa (`--url`), con la sesión de cada puesto (`sesiones.ts`): `recorrido.ts` (las 27 pantallas de `pantallas.ts` en los 4 tamaños de `perfiles.ts`, con su hoja de contacto; desde F2.1, las seis pestañas de «Clínica» y el motivo de una cancelación), `contraste.ts`, `fluidez.ts`, `lighthouse.ts` (accesibilidad; por omisión en la PC y el iPad vertical, y con `--perfil pc-1280,ipad-horizontal,ipad-vertical,iphone13` en los 4), `carga.ts` (el JS y el tiempo hasta entrar) y `sin-red.ts` (la app sin internet, con su service worker). Además `iconos.ts` (los íconos de la app), `vista-previa.ts` (publica la vista previa) y `llave-en-vercel.ts` (lo corre Diego). Salen en `capturas/1.7/` |
| `apps/web/src/bitacora/` | La bitácora del dueño (1.7): `Bitacora.tsx`, `datos.ts` y `logica.ts` (cada renglón en palabras, sin React) |
| `apps/web/src/configuracion/` | «Clínica» (F2.1; `docs/decisiones/0014`), solo para el dueño: `Configuracion.tsx` (las pestañas y el aviso de cada cambio, con «Deshacer» donde se puede), `Sucursales.tsx`, `Horarios.tsx`, `PorFecha.tsx` (los días cerrados y abiertos), `Servicios.tsx`, `Sillones.tsx`, `AvisoDePrivacidad.tsx`, `comun.tsx` y `datos.ts` (lo que lee y escribe, con el token del dueño; los errores de la base en palabras). Sus estilos, en `estilos/configuracion.css` |
| `apps/web/src/sinRed/` | Sin internet (1.7): `copia.ts` (la agenda de hoy guardada en el aparato), `useEnLinea.ts` y `VersionNueva.tsx` (el aviso «Actualizar» de una versión nueva). Las pantallas que no se ven al entrar bajan aparte: `src/perezosas.tsx` |
| `packages/db/supabase/migrations/` | El esquema, en SQL con fecha (el formato de la CLI de Supabase) |
| `packages/db/supabase/tests/` | Las pruebas de la base, en pgTAP (`NNN_tema.test.sql`) |
| `packages/db/pruebas/` | El arnés: PGlite + `supabase.sql`, que emula lo que Supabase trae de fábrica, y `escenario.sql`: dos empresas ficticias con un usuario de cada puesto, para las pruebas de permisos (`select pruebas.escenario();`, ids por nombre con `pruebas.id('…')`) |
| `packages/db/tipos.ts` | Los tipos de TypeScript de `public`, generados con el MCP (`generate_typescript_types`). La app los importa como `@crm/db/tipos` |
| `packages/db/semilla/` | La semilla «Clínica Dental Ejemplo» (`semilla.ts`: el SQL para PGlite y las filas para la nube), `cargar.ts` (la sube a la nube), `reiniciar.ts` (1.7: reinicia la empresa de demostración por su puerta y le devuelve a cada quien su cuenta), `usuarios.ts` (uno de cada puesto, o `--dueno` para una persona real), `restablecer.ts` (la holgura: YaContesto restablece a quien no tiene otro dueño en su clínica, con su renglón a nombre del sistema), `nube.ts` (la API con la llave secreta; a qué proyecto apunta cada script, F2.0), `importacion.ts` (el archivo de ejemplo de la importación: 562 renglones ficticios, 500 nuevos, en CSV o `.xlsx`) y `llave.ts` (1.5: emite la llave de la recepcionista de WhatsApp de una sucursal). Desde F2.0 (`docs/decisiones/0013`): `plantilla.ts` (la hoja de Excel de una clínica nueva, en blanco o la Clínica Piloto Ficticia), `alta.ts` (el alta de una clínica con un comando: ensayo, `--si` y cuadre), `esquema.ts` (el esquema desde cero contra el de la nube, renglón por renglón) y `firmas.ts` (la copia de las firmas fuera de Supabase, con su huella) |
| `packages/dominio/` | Las reglas compartidas: la zona horaria (`tiempo`), los accesos, los pacientes (CURP, teléfono, el alta con Zod), la lectura de CSV y `.xlsx` sin dependencias (`hojas`), la importación (`importar`), la agenda (`agenda`: empalmes, choques, lo abierto de cada doctor, el calendario local); desde 1.5, lo de la recepcionista de WhatsApp: `asistente` (lo libre de cada doctor, a quién le toca la cita y el contrato con Zod; desde F2.2, la semana de la sucursal, sus días distintos y lo que contesta la puerta, estricto; importa a sus hermanos con `.ts` porque `e2e:asistente` lo carga en Node), `llave` y `totp` (estos dos usan node:crypto: solo servidor, scripts y pruebas); y desde 1.6, el expediente: `odontograma` (FDI, el odontograma de una fecha y el evento contrario), `historia` (los apartados de la NOM-013, 9.2) y `expediente` (la nota, el consentimiento, la huella de las firmas y las consultas en visitas). Desde F2.0, `plantilla` (la hoja de una clínica nueva: la lee, la revisa con Zod y dice todos sus errores de un jalón; importa `./hojas.ts` con su extensión porque el alta corre en Node sin empaquetar, así que el tsconfig de la app permite esa extensión). Desde F2.1, `clinica` (los formularios de «Clínica», con las reglas de la plantilla y de la base) y, en `agenda`, lo de por fecha (`horariosDeLaFecha`, `bloquesDeLaFecha` y `cierreDe`). Se importa como `@crm/dominio/<módulo>` |
| `docs/` | `PLAN-FASE-1.md` (hecha), `PLAN-FASE-2.md` (la que sigue), `PRODUCCION.md` (F2.0: el paso a paso de producción, lo de Diego y lo de YaContesto), `DISENO.md` y `decisiones/` (registros cortos de cada decisión de arquitectura) |
| `scripts/pnpm.mjs` | Deja que los scripts llamen a pnpm sin que pnpm esté en el PATH |
| `.env.local` | Lo pega Diego y git lo ignora: `SUPABASE_URL` y `SUPABASE_SECRET_KEY` (para las funciones y los scripts), y `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (las públicas, para la app). Los nombres están en `.env.example` |
| `.pruebas/` | Git lo ignora: las contraseñas y las claves TOTP de los usuarios ficticios (`usuarios.json`), y el build de la prueba de punta a punta |
| `.vista-previa/` | Git lo ignora: el paquete ya compilado de Vercel que arma `vista-previa.ts`, y el proyecto ligado (`crm-yacontesto`) |

## Comandos

```bash
corepack pnpm install      # pnpm 12.6.0 fijo en package.json; llega por corepack, sin instalar nada global
corepack pnpm check        # LA PUERTA: tipos + pruebas (también las de la base en PGlite) + build
corepack pnpm dev          # la app en http://localhost:5193
node packages/db/semilla/semilla.ts --lunes 2026-10-12 > semilla.sql   # la semilla (sin --lunes: la semana actual)
node packages/db/semilla/reiniciar.ts       # 1.7: reinicia la demo antes de una venta (por su puerta; cada quien conserva su cuenta y su factor)
node packages/db/semilla/cargar.ts          # la semilla, a la nube (borra la empresa de ejemplo por su puerta, con sus miembros: mejor reiniciar.ts)
node packages/db/semilla/usuarios.ts        # después de cargar: uno de cada puesto, sin factor, contraseñas en .pruebas/
corepack pnpm --filter @crm/web e2e         # las pruebas de punta a punta contra la nube (fuera de check): accesos, pacientes, agenda, asistente y expediente
corepack pnpm --filter @crm/web e2e:expediente  # solo la de 1.6 (e2e:asistente, la de 1.5; e2e:agenda, la de 1.4; e2e:pacientes, la de 1.3; e2e:accesos, la de 1.2)
corepack pnpm --filter @crm/web e2e:whatsapp    # 1.5 con el bot real (cuesta centavos de Anthropic): WhatsApp simulado → la cita en vivo con su punto; F2.2: el precio que cambia la dueña y el doctor al confirmar
corepack pnpm --filter @crm/web e2e:dia --url https://crm-yacontesto.vercel.app   # 1.7, el guion del día contra la vista previa (con el bot real; sin --url, en la PC)
node packages/db/semilla/llave.ts --sucursal Norte   # YaContesto emite la llave del bot de una sucursal (la muestra una vez; va en CRM_LLAVE)
node packages/db/semilla/restablecer.ts --correo <correo> --que contrasena|codigo   # la holgura: dice a quién; con --si, lo restablece (solo si no hay otro dueño)
node packages/db/semilla/plantilla.ts --vacia <ruta>.xlsx   # F2.0: la plantilla en blanco que llena la clínica (--piloto: la Clínica Piloto Ficticia)
node packages/db/semilla/alta.ts <plantilla>.xlsx          # F2.0: el ensayo del alta; con --si la crea (en producción lo corre Diego) y cuadra tabla por tabla
node packages/db/semilla/esquema.ts                        # F2.0: el esquema desde cero (PGlite) contra el de la nube, renglón por renglón
node packages/db/semilla/firmas.ts                         # F2.0: la copia de las firmas a .pruebas/copia-de-firmas/, cuadrada en número y en huella
corepack pnpm --filter @crm/web e2e:clinica                # F2.1: «Clínica», los días cerrados y abiertos, el precio, el motivo y el aviso arriba en 390 (también va en e2e)
corepack pnpm --filter @crm/web e2e:piloto                 # F2.0: la clínica ficticia de punta a punta (también va al final de e2e)
# CRM_NUBE=produccion antes de alta, esquema, firmas, restablecer o llave: apuntan a producción (.env.produccion). Los demás se niegan
corepack pnpm --filter @crm/web build && node apps/web/scripts/vista-previa.ts   # publica la vista previa (con el OK de Diego)
node apps/web/scripts/llave-en-vercel.ts    # la llave secreta, a las variables de Vercel: lo corre Diego, no Claude
corepack pnpm --filter @crm/web build && node apps/web/scripts/recorrido.ts      # la revisión de 1.7 (también contraste.ts, fluidez.ts, lighthouse.ts, carga.ts y sin-red.ts); --url para la vista previa
```

- **`corepack pnpm check` verde antes de cada commit, con la salida pegada.** Sin evidencia no está hecho.
- En la PowerShell de Diego funciona igual: Node no instala `corepack.ps1`, así que no lo bloquea la política de ejecución.
- **Para verla en el panel del navegador:** `preview_start` con `crm-dental` (puerto 5193), que está en `../.claude/launch.json` y corre Vite directo con node. Si otra sesión ya tiene ese puerto, `crm-dental-2` (5196).
- **La prueba de punta a punta no va en `check`:** pide la nube y la llave secreta. Se corre al cerrar cada subfase que toque accesos, y su salida se pega.
- **Las pruebas de la base corren con 4 procesos** (`packages/db/vitest.config.ts`): cada uno levanta su PGlite, y con un proceso por archivo la PC de Diego se quedó sin memoria el 16-oct («Fatal process out of memory: Zone»).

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
   - **El origen de una cita lo pone la base** según el puesto de quien la crea (`privado.sellar_cita`), y también su versión.
   - **Dos citas vivas no se empalman por doctor, por sillón ni por paciente** (tres restricciones de exclusión; la del paciente es de 1.4, decisión de Diego).
4. **El expediente se lee y se escribe solo por funciones** (subfases 1.1 y 1.6; `docs/decisiones/0010`).
   - Son funciones `SECURITY DEFINER` de `privado`, con `search_path` vacío, que revisan el puesto y anotan cada lectura en `public.consultas`. **La app llega a ellas por envolturas en `public`** (`security invoker`, el mismo nombre, una línea), como las de 1.5: la API no alcanza `privado`. Cada función nueva del expediente lleva su envoltura, y las dos van en la lista de `002_guardas`.
   - Las tablas clínicas viven en el esquema `clinico`, que la API no expone y al que ningún rol de la API entra, ni la llave de servicio. Sus reglas por fila niegan todo: son la segunda capa.
   - **Una nota cerrada no cambia ni se borra**, ni con la llave maestra: se corrige con una adenda. La historia clínica, el odontograma, los consentimientos y las firmas solo crecen: cada cambio es un renglón nuevo.
   - **Cerrar una nota o guardar un consentimiento pide el código del doctor tecleado hace menos de 2 minutos** (`privado.identificado_hace_poco` lee el `amr` del token de Supabase; si no, 28000). No es firma electrónica avanzada y no se le llama así.
   - **Los apartados de la historia son los de la NOM-013-SSA2-2015 (9.2)**: la base solo acepta esas claves (`historia_clinica_seccion_de_la_nom`), y `@crm/dominio/historia` las tiene en el mismo orden (`pruebas/expediente.test.ts` las compara). Cambiar un apartado es cambiar las dos y su prueba.
   - **Las firmas son PNG en la cubeta privada `expediente` de Storage**, en `<empresa>/<paciente>/<firma>.png`, con su huella SHA-256 en `clinico.firmas`. Sube un doctor de esa empresa; baja quien abrió ese expediente hace menos de 10 minutos o quien lo acaba de subir; nadie cambia ni borra, ni la llave maestra (un disparador en `storage.objects`). `002_guardas` revisa que las reglas de Storage sean justo esas dos.
   - **Lo que se escribe en el expediente de la nube ya no se borra**, salvo el de la empresa de demostración, entera y por su puerta (4g). La prueba de punta a punta usa su propio paciente. El guion del día (1.7) deja el suyo, dado de alta por recepción, así que **ninguna limpieza de las pruebas puede contar con borrar un paciente con expediente**: la de `pacientes.e2e.ts` los salta (la base dice cuál con el 23503).
4b. **Sin la sesión completa, la base no da nada** (subfase 1.2; `docs/decisiones/0006`).
   - La sesión está completa con el segundo factor (`aal2`) y sin la contraseña temporal (`app_metadata.contrasena_temporal`). Lo dice `privado.sesion_completa()`.
   - **La exigen las cinco funciones de permisos de `privado`** (`mis_empresas`, `empresas_como`, `sucursales_como`, `puesto_en` y `doctor_en`) **y las dos reglas de «solo su renglón»**. Una regla nueva pasa por esas funciones, o llama a `privado.sesion_completa()`.
   - `009_doble_factor` revisa las tablas de `public` (17 desde F2.1) con `aal1`, sin `aal` y con la contraseña temporal: su lista de tablas se compara exacta contra el catálogo, así que una tabla nueva obliga a agregarla.
4d. **Buscar pacientes y avisar de duplicados lo hace la base** (subfase 1.3; `docs/decisiones/0007`): `public.buscar_pacientes` y `public.posibles_duplicados`, con los permisos de quien llama (`SECURITY INVOKER`), así que deciden las reglas por fila y la sesión completa. La pantalla y la importación validan antes con `@crm/dominio/pacientes`, que `pruebas/pacientes.test.ts` compara caso por caso contra la base.
   - **El umbral de parecido es el de fábrica (0.6).** La nube no deja fijar otro dentro de una función: `set pg_trgm.…` da 42501, aunque en PGlite pasa.
   - **Es el mismo paciente** si tiene la misma CURP, o el mismo teléfono y el mismo nombre. El teléfono solo no basta: las familias lo comparten.
   - **El dueño da de alta doctores y recepción** (`public.alta_de_personal`, con sus permisos). Otro dueño y el asistente los da de alta YaContesto con la llave secreta.
   - **Desde la holgura (CRM-H1; `docs/decisiones/0012`), el dueño recupera el acceso de su equipo sin llamar a YaContesto.** Da de baja y reactiva a doctores y recepción (`miembros.activo`: desde ese instante no ven nada, aunque su sesión siga abierta). Restablece la contraseña o el código de la app de doctores, recepción y otros dueños activos de su empresa, nunca a sí mismo, al asistente ni a quien trabaja en otra clínica: `POST /api/acceso` escribe primero su renglón en `public.restablecimientos` con el token del dueño (lo decide la regla por fila, con `privado.se_puede_restablecer`, y lo anota la bitácora) y solo después toca Auth con la llave secreta. Al instalar, cada clínica lleva dos dueños; si queda uno solo, `semilla/restablecer.ts`.
   - La sesión se cierra sola a los `MINUTOS_SIN_USO` (5) de `@crm/dominio/accesos`, y «Cambiar de usuario» cierra solo la de esa pantalla.
4e. **La agenda la decide la base** (subfase 1.4; `docs/decisiones/0008`).
   - Crear, mover y cambiar de estado son `public.agendar_cita`, `mover_cita` y `cambiar_estado_cita`, con los permisos de quien llama. Si chocan no truenan: contestan con qué chocó y la cita, si se ve. Con una versión vieja contestan «cambio» y no pisan a otra pantalla.
   - **`mover_cita` cambia también la sucursal** (la holgura, CRM-H1; `docs/decisiones/0012`, D4): es la misma cita. La sucursal es opcional (el bot no la manda); la mueve quien agenda en las dos, el doctor tiene que atender ahí (o se marca) y el sillón tiene que ser de ella. **La sucursal de antes se entera por `public.cambios_de_sucursal`**: Realtime revisa cada cambio contra la cita como quedó, así que sin ese renglón la cita se le quedaba pintada.
   - **Lo abierto de cada doctor es `privado.en_horario`**, en la hora de la sucursal. El asistente de WhatsApp no agenda ni mueve fuera de horario (su regla por fila); el personal sí, marcándolo. `@crm/dominio/agenda` tiene la misma regla y `pruebas/agenda.test.ts` las compara.
   - **Desde F2.1 (`docs/decisiones/0014`), con los días cerrados y abiertos por fecha** (`dias_cerrados`, de toda la sucursal o de un doctor, de una fecha a otra; `dias_abiertos`, de un doctor una fecha): un día vale el horario de la semana del doctor si ni su sucursal ni él cerraron esa fecha, y además sus aperturas de esa fecha. **Lo cerrado le gana a la semana y lo abierto por fecha le gana a lo cerrado.** Los leen los de cada sucursal, también el asistente: `en_horario` corre con los permisos de quien llama, y si el asistente no los viera, agendaría en un día cerrado. Los cambia el dueño, desde «Clínica». La puerta del asistente los lee de su sucursal y no ofrece un día cerrado.
   - **El motivo de una cancelación** (`citas.motivo_cancelacion`, F2.1) solo existe en una cita cancelada: `cambiar_estado_cita(…, p_motivo)` lo guarda al cancelar y lo borra con cualquier otro estado. Es opcional, y cambiarlo sube la versión. La puerta del asistente cancela con «El paciente la canceló por WhatsApp».
   - **Las citas se piden por `inicio`, nunca con `&&` sobre `rango`:** con las reglas por fila, `&&` no es leakproof y no entra al índice (la consulta recorría la tabla entera). Ninguna cita dura más de 12 h: las de un día empiezan desde 12 h antes de su medianoche.
   - **Solo viajan en vivo las citas y de qué sucursal salió cada una** (la publicación `supabase_realtime`: `public.citas` y `public.cambios_de_sucursal`; `002_guardas` revisa la lista exacta). **El token de Realtime se fija antes de suscribirse:** supabase-js no se lo da al pasar el segundo factor, y Realtime se queda con las credenciales con que se suscribió el canal (con el token aal1, 0 cambios aunque después se le dé el aal2). Lo hacen `useSesion` y `escucharCitas`.
4f. **La recepcionista de WhatsApp entra por la puerta `/api/asistente/v1/`** (subfase 1.5; `docs/decisiones/0009`).
   - **Cada llave abre su propia cuenta de asistente:** lleva el id (de él sale el correo), la contraseña y la clave del TOTP. En la base (`llaves_asistente`) solo vive su hash. La emite YaContesto con la llave secreta (`semilla/llave.ts`); el dueño la ve y la revoca en «Personal».
   - **Revocar apaga la cuenta en la base** (`miembros.activo = false`, por el disparador `privado.revocar_llave`): desde ese instante no ve ni agenda nada, aunque su sesión siga abierta. Una revocada no revive.
   - **La puerta entra como el asistente (aal2), sin la llave secreta** (`entornoPublico`): manda su regla por fila. Guarda la sesión mientras vive (Supabase Auth acepta 15 retos o verificaciones del segundo factor por minuto por IP) y revisa en cada petición que la cuenta siga activa: revocada, la base le daría 0 horarios y contestaría «cerrado».
   - **Lo que el asistente sabe de los pacientes** son dos funciones de `privado` con su envoltura en `public`, solo para el asistente con la sesión completa: `paciente_del_asistente` (el mismo teléfono y el mismo nombre es el mismo paciente; si no, un pre-registro) y `citas_del_telefono`. Devuelven ids y citas, nunca nombres.
   - **Quien tenga la llave tiene lo que el asistente tiene en la base:** la regla por fila del asistente es la frontera. Cambiarla es cambiar `013_asistente` primero.
   - **El teléfono nunca va en la URL** (las URL quedan en los registros): las siete operaciones son POST.
   - **Desde F2.2 (`docs/decisiones/0015`), la puerta también da lo que el bot le dice al paciente:** `clinica` (los servicios activos con su duración y su precio como texto exacto, la semana de la sucursal y sus días distintos de una ventana; sin motivos de cierre, sin doctores, sin ids) y el `doctor` de cada cita en `crear`, `mover` y `buscar` (el nombre de su ficha; nunca el de un paciente). Lo que contesta está en Zod y es estricto (`RESPUESTA_CLINICA` y `CITA_DEL_ASISTENTE`): un campo de más se pone en rojo. La frontera no cambió; `013_asistente` fija el precio, la duración y el nombre del doctor que el asistente lee, así que cerrarlos (D6 de la fase 2) es una decisión a propósito.
4g. **La empresa de demostración se reinicia por una sola puerta** (subfase 1.7; `docs/decisiones/0011`, D1).
   - `empresas.demostracion` se pone al crear la empresa y nadie lo cambia, ni la llave maestra (un disparador). Solo puede haber una: la Clínica Dental Ejemplo.
   - **`public.reiniciar_la_demostracion()` es la única forma de borrar lo del expediente:** solo la ejecuta la llave secreta y borra entera la empresa de demostración. Los disparadores del expediente dejan pasar ese borrado y ningún otro: lo revisa `privado.se_borra_la_demostracion` (el token es de la llave secreta y la marca `crm.borrando_demostracion` va dentro de la misma transacción). Cambiar lo del expediente, nunca, ni en la demo. `016_demostracion` lo vigila.
   - En Storage, solo la llave secreta borra firmas, y solo las de la empresa de demostración.
   - La bitácora y las consultas no se borran nunca, tampoco las de la demo.
   - Para las demos de venta: `semilla/reiniciar.ts`, que le devuelve a cada quien su cuenta.
4h. **La app es instalable, y sin internet solo se lee** (subfase 1.7; `docs/decisiones/0011`, D4 y D5).
   - **El service worker guarda solo la app** (Workbox, en `vite.config.ts`): nada de la base pasa por él, así que ningún dato de pacientes queda en su caché. `runtimeCaching` va vacío a propósito.
   - La agenda de hoy de la sucursal activa se guarda en el aparato (`sinRed/copia.ts`) para verla sin internet: solo para quien la guardó, ese día y con su sesión viva. El cierre por falta de uso y «Cambiar de usuario» la borran. Sin internet nada se edita.
   - Una versión nueva entra cuando la persona toca «Actualizar» (`registerType: "prompt"`), nunca con una recarga sola: tiraría un formulario a medias.
   - **Una pantalla diferida (`src/perezosas.tsx`) se queda con el árbol con que se montó.** Si bajó tarde y luego se cambiaba a su versión ya bajada, React la desmontaba con lo que tuviera a medias cada vez que la app se volvía a dibujar (al volver a la pestaña, supabase-js avisa `SIGNED_IN`): lo encontró la holgura y lo vigila `e2e:accesos`.
4c. **La llave secreta vive solo en el servidor**: las funciones de Vercel y, en la PC, `.env.local` para los scripts (y `.env.produccion` para los de producción, desde F2.0).
   - Solo se usa para Supabase Auth (crear cuentas y cambiar contraseñas) y para la semilla, los usuarios de ejemplo y las llaves del asistente; desde F2.0, también para el alta de una clínica (`alta.ts`), la foto del esquema (`public.catalogo_del_esquema()`) y la copia de las firmas (`public.huellas_de_las_firmas()`). Esas dos funciones solo las ejecuta ella, como `reiniciar_la_demostracion()`, y van en la lista de internas de `002_guardas`. Los datos se tocan con el token de quien llama: deciden las reglas por fila y la bitácora anota a la persona. La puerta del asistente ni siquiera la tiene en su entorno.
   - **Nunca lleva el prefijo `VITE_`**: Vite le pasa a la app todo lo que lo lleva. La prueba de punta a punta busca su valor en el build.
   - **A qué proyecto apunta cada script** (F2.0; `docs/PRODUCCION.md`): sin nada, al de desarrollo; con `CRM_NUBE=produccion`, al de producción, y solo `alta.ts`, `esquema.ts`, `firmas.ts`, `restablecer.ts` y `llave.ts`. La demo, la semilla, los usuarios de ejemplo, las e2e y la revisión se niegan (lo vigila `pruebas/nube.test.ts`): en producción nunca se crea la empresa de demostración.
4i. **Producción queda igual que el código, y se comprueba** (F2.0; `docs/decisiones/0013`).
   - Una clínica se da de alta con `alta.ts` y su plantilla de Excel, nunca con SQL a mano. Con dos dueños (0012, D3) y el enlace a su aviso de privacidad (`empresas.aviso_de_privacidad`, https; obligatorio en la plantilla y vacío en la demo), que recepción ve arriba del alta de un paciente. **Desde F2.1 el dueño lo cambia en «Clínica», pero no lo quita** (la regla por fila de cambio pide el aviso no vacío) y no cambia nada más de `empresas`: solo esa columna.
   - **Después del alta, la clínica se configura sola** (F2.1, `docs/decisiones/0014`): en «Clínica», el dueño da de alta y cambia sus sucursales (con su domicilio, el lugar del consentimiento; la zona solo al darla de alta), los turnos de cada doctor, los días cerrados y abiertos, los servicios con su precio (`numeric`, enviado como texto) y los sillones; nada se borra, se archiva con `activo`, salvo los turnos y lo de por fecha, que se quitan (la bitácora guarda lo que había). **El nombre de una sucursal no se repite en su empresa**, sin importar mayúsculas ni espacios.
   - Después de aplicar migraciones, `esquema.ts` compara la foto del esquema desde cero (PGlite, en UTC) con la de la nube, renglón por renglón: debe decir «Igual». Lo que difiera solo por la versión de PostgreSQL va en `POR_LA_VERSION`, con su razón; hoy no hay nada (las NOT NULL de PostgreSQL 18 se comparan por columna).
   - La copia de las firmas cuadra en número y en huella con `clinico.firmas` (`firmas.ts`): los respaldos de la base no traen Storage.
5. **Migraciones: ya se aplican al proyecto real, así que solo se agregan.** Nunca se edita una que ya está en la nube.
   - **Después de cada migración se vuelven a generar los tipos** (`generate_typescript_types` → `packages/db/tipos.ts`). `pruebas/tipos.test.ts` falla si falta una tabla, una columna, una función o un valor de enum.
   - El proyecto es `CRM-DENTAL` en Supabase (`<id-del-proyecto-de-desarrollo>`, us-east-1). Lo creó Diego el 7-oct y es de desarrollo, con datos ficticios.
   - Se aplican con el MCP de Supabase (`apply_migration`). La conexión SQL directa da timeout desde esta PC.
   - El MCP les pone su propia versión (la hora en que se aplicaron). Después de aplicarla, el archivo local se renombra a esa versión (`list_migrations`), para que los dos historiales coincidan.
   - **Lo aplicado debe ser idéntico al archivo:** el md5 de `array_to_string(statements, '')` en `supabase_migrations.schema_migrations` es igual al del archivo (comprobado el 7-oct con las 5 migraciones).
     - En la nube van con fin de línea LF. Git en Windows (`core.autocrlf`) les pone `\r` al sacarlas, así que se compara sin ellos: `tr -d '\r' < archivo | md5sum`. Por lo mismo, PGlite las aplica en LF (`pruebas/entorno.ts`, desde F2.0): con el `\r`, el cuerpo de una función de varios renglones no era el de la nube.
   - Después de cada migración se corre el Asesor de Seguridad (`get_advisors`), y debe salir sin avisos. Las consultas de `002_guardas` también se corren en la nube con `execute_sql`, y deben dar vacío.
6. **Prueba primero.**
   - Cada defecto se reproduce con una prueba que falla antes de arreglarlo.
   - Las de la base son pgTAP: las mismas que algún día correrá `supabase test db` contra la nube.
7. **PGlite no es Supabase.**
   - Auth y el doble factor se prueban contra la nube, con `apps/web/e2e/accesos.e2e.ts`.
   - `pruebas/supabase.sql` emula `auth.uid()`, `auth.jwt()`, los roles `anon`, `authenticated` y `service_role`, y los permisos de fábrica.
   - Lo que depende de Supabase de verdad (Auth, Realtime, Storage) se prueba contra el proyecto de la nube.
   - `000_motor` comprueba que el motor de pruebas siga haciendo lo que necesitamos: si se actualiza PGlite y algo se rompe, ese archivo falla primero.
   - **PGlite corre PostgreSQL 18.3 y la nube 17.11** (7-oct), y en la nube las migraciones no corren como superusuario: lo que toca parámetros o privilegios se ensaya también allá, dentro de un `begin … rollback` con `execute_sql`.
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
    - **Vercel solo para vistas previas, desde la PC, con el OK de Diego** (D6, 9-oct): `apps/web/scripts/vista-previa.ts` publica el build en https://crm-yacontesto.vercel.app, con noindex y sin push. Las funciones llevan solo las variables públicas; la llave secreta vive en las variables del proyecto de Vercel y la sube Diego con `llave-en-vercel.ts`.
    - **El proyecto de Vercel quedó ligado al repo de GitHub** (la CLI lo ligó sola al crearlo, el 9-oct), y desde Git no sabe compilar el monorepo: el push de Diego del 13-oct (15:59) desplegó un sitio vacío y movió `crm-yacontesto.vercel.app` a él (404). Por eso **`vercel.json` (en la raíz) apaga los despliegues desde Git** (`git.deploymentEnabled: false`); la vista previa sale solo de `vista-previa.ts`. La vista previa por rama, cuando se configure de verdad la compilación desde Git.

## De dónde sale

- **Diseño y piezas de UI:** el prototipo `../clientes/prospecto-b/crm-clinico/` (sus datos son de Prospecto B y no se copian).
- **Arquitectura y stack:** la sección 13 del estudio (`../clientes/prospecto-b/estudio-hermano/fuente/secciones/s13.html`) y `../clientes/prospecto-b/estudio-hermano/notas/REVISION-STACK.md`.
