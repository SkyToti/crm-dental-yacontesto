# Plan del CRM dental de YaContesto: fase 1 (2 semanas)

> Aprobado por Diego el 7-oct-2026. Es el encargo de cada sesión: la sesión de una subfase lee su sección y la hace. Al cerrar cada subfase se actualiza la tabla «Estado» y se deja el encargo de la siguiente en `../ESTADO.md`. Las rutas que empiezan con `clientes/`, `notas/` o `src/` son de `proyecto/` (la carpeta de arriba), del estudio o del bot, según el renglón.

## Estado

| | Subfase | Estado | Evidencia |
|---|---|---|---|
| 1.0 | Cimientos | **Hecha el 7-oct-2026** | `pnpm check` verde: tipos en 3 paquetes, 19 pruebas de `dominio`, 4 de la app y 3 archivos pgTAP con 23 aserciones de la base, más el build. La app abre en 390 y 1194 px con los tokens del prototipo (fondo `#f6f6f6`, Urbanist cargada, letra mínima 12.5 px, sin desborde horizontal). El ensayo de PGlite pasó entero. La prueba 001 encontró que sin sesión se podía ejecutar una función de `public`: arreglado y vigilado por la 002 (ver «Lo que encontró 1.0») |
| 1.1 | Datos multiempresa y seguridad | **Hecha el 7-oct-2026** | `pnpm check` verde: tipos en 3 paquetes, 19 pruebas de `dominio`, 4 de la app y 11 de la base (9 archivos pgTAP con 233 aserciones en PGlite, más 2 de la semilla), y el build. La matriz de permisos aprobada (`docs/decisiones/0005`) está escrita como pruebas, por puesto, empresa y sucursal. Se rompieron a propósito cinco reglas, una por una, y cada vez se puso roja su prueba. Las 3 migraciones nuevas están en la nube, idénticas a sus archivos (md5), con el Asesor de Seguridad en 0 avisos y las guardas de 002 vacías también allá. La semilla carga 2 sucursales, 4 doctores (uno rota), 5 sillones, 200 pacientes y 303 citas de dos semanas |
| 1.2 | Accesos con doble factor | **Hecha el 7-oct-2026** | `corepack pnpm check` verde: tipos en 3 paquetes (la app y su servidor aparte), 29 pruebas de `dominio`, 32 de la app y 16 de la base (11 archivos pgTAP en PGlite, 4 de la semilla y la de los tipos), y el build. La sesión completa (aal2 y sin contraseña temporal) se rompió de 10 maneras y las funciones de Vercel de 8: cada vez se puso roja su prueba. En la nube: la migración `sesion_completa` (`20261008024950`) idéntica a su archivo (md5), el Asesor en 0 y las 13 guardas de 002 vacías; la semilla y 5 usuarios ficticios, uno de cada puesto. La prueba de punta a punta (`corepack pnpm --filter @crm/web e2e`) salió 38 de 38: con aal1, 0 filas en las 12 tablas para los 5 puestos; Playwright entra, inscribe el factor y ve solo lo de su puesto; el alta con contraseña temporal, el cierre a los 5 minutos y el build sin la llave secreta |
| 1.3 | Pacientes | **Hecha el 7-oct-2026** (y el 8-oct, las fechas a la gringa) | `corepack pnpm check` verde: tipos en 3 paquetes, 71 pruebas de `dominio`, 39 de la app y 21 de la base (12 archivos pgTAP en PGlite; 4 de la semilla; la de los tipos; 3 que comparan la CURP, el nombre y el teléfono contra la base; y la importación completa), y el build. La búsqueda y los duplicados (`011`, 37 aserciones) se rompieron de 12 maneras y la importación de 2: cada vez se puso roja su prueba. En la nube: la migración `pacientes_busqueda` (`20261008045315`) idéntica a su archivo (md5), el Asesor sin avisos del esquema (da uno de Auth, las contraseñas filtradas, que es del plan Pro) y las 13 guardas de 002 vacías; tipos regenerados. La prueba de punta a punta de 1.3 (`e2e:pacientes`) salió 54 de 54: recepción busca con errores («Gonzales» trae a los 14 González), da de alta pasando por el aviso de duplicado, edita y deshace; el asistente no ve la lista; la dueña importa 562 renglones ficticios (500 nuevos, 20 que ya existían, 30 repetidos y 10 sin nombre), cuadra, entran los 500 (201 + 500 = 701) y al repetir el archivo solo saldrían los 2 sin llave; con un archivo de fechas a la gringa que no dicen su orden, pregunta, y con «mes/día» lee 03/05/1985 como 5 de marzo. La de 1.2 sigue 38 de 38 |
| 1.4 | La agenda de verdad | **Hecha el 8-oct-2026** | `corepack pnpm check` verde: tipos en 3 paquetes, 88 pruebas de `dominio`, 50 de la app y 23 de la base (13 archivos pgTAP en PGlite, con `012_agenda` y sus 50 aserciones; la que compara lo abierto de cada doctor contra `privado.en_horario` en 17,280 casos, con el cambio de hora de Tijuana; y la semilla sin citas empalmadas), y el build. La migración se rompió a propósito de 18 maneras, el dominio de 13 y la pantalla de 9: cada vez se puso roja alguna prueba, y los 4 huecos que salieron se taparon. En la nube: la migración `agenda` (`20261008065933`) idéntica a su archivo (md5), el Asesor sin avisos del esquema (solo el de Auth, que es del plan Pro), las 14 guardas de 002 vacías y los tipos regenerados; la única cita empalmada de la semilla se corrigió sin recargarla. La prueba de punta a punta de 1.4 (`e2e:agenda`) salió 52 de 52: en 20 de 20 rondas las dos peticiones estuvieron en vuelo a la vez, ganó una y la otra recibió el choque con la cita de la ganadora (y 3 de 3 al mover); Playwright crea, mueve arrastrando y con el teclado, choca en ámbar antes de soltar, cancela, cambia de estado y deshace; agenda desde la ficha y da de alta desde la cita nueva; la otra pantalla ve cada cambio en 177 a 782 ms y, con solo la contraseña (aal1), no recibe nada; las medidas en verde en 1280, 1194 y 390; 315 citas vivas y 0 empalmadas. Las de 1.2 y 1.3 siguen 38 de 38 y 54 de 54 |
| 1.5 | La recepcionista agenda en el CRM | **Hecha el 8-oct-2026** | `corepack pnpm check` verde: tipos en 3 paquetes, 114 pruebas de `dominio`, 73 de la app (26 de la puerta de la recepcionista, contra su Supabase falso) y 24 de la base (14 archivos pgTAP en PGlite, con `013_asistente` y sus 48 aserciones), y el build. En el bot, `npm run check` verde: 411 pruebas, 410 pasan y 1 omitida (la de siempre); la agenda pasa por una interfaz (`src/citas.ts`) y Google sigue por defecto. Se rompió a propósito la migración de 25 maneras, el dominio de 10, la puerta de 15 y el bot de 31: cada vez se puso roja alguna prueba, y los 3 huecos que salieron se taparon. En la nube: la migración `asistente` (`20261008090004`) idéntica a su archivo (md5), el Asesor sin avisos del esquema (solo el de Auth, que es del plan Pro), las guardas de 002 vacías y los tipos regenerados. El cliente del bot, contra la puerta de verdad (sin el modelo), agenda, detecta los choques, busca, mueve con otro servicio y cancela. La prueba de punta a punta de 1.5 (`e2e:asistente`) salió 43 de 43: con la llave, la puerta entra como el asistente y no ve ni un paciente; en una carrera con recepción por el mismo hueco gana una y la otra recibe el choque; la cita de WhatsApp aparece en vivo con su punto (1,097 ms); recepción completa el pre-registro; la dueña revoca la llave y la puerta contesta 401; 304 citas vivas y 0 empalmadas; la puerta contestó 20 veces, con una mediana de 231 ms. Las de 1.2, 1.3 y 1.4 siguen 38 de 38, 54 de 54 y 52 de 52. **La corrida con el bot real** (`e2e:whatsapp`, el 8-oct a las 20:00) salió 7 de 7 en 30 s: el bot en local, con Haiku 5.5 y `CRM_URL` apuntando al CRM en local; `npm run simulate` pidió una limpieza el jueves 29 de octubre a las 11 en Norte y con un solo mensaje el bot agendó en el CRM; la cita (11:00 a 11:45, con el Dr. Solís, sin sillón, creada por la cuenta del asistente) apareció en vivo en la agenda de recepción, en 1280 px, con el punto de WhatsApp (captura `capturas/1.5/6-whatsapp-simulado.png`) |
| 1.6 | El expediente | **Hecha el 8-oct-2026** | `corepack pnpm check` verde: tipos en 3 paquetes, 148 pruebas de `dominio`, 78 de la app y 29 de la base (16 archivos pgTAP en PGlite, con `014_expediente` y sus 59 aserciones y `015_firmas_y_archivos` y sus 49, escritos antes que la migración y vistos fallar; y la comparación del expediente contra la base: las 11 secciones, las piezas del 0 al 99 y el odontograma de 41 fechas con 500 eventos al azar), y el build. La migración se rompió a propósito de 16 maneras: cada vez se puso roja su prueba. La reconstrucción del odontograma en TypeScript, rota a propósito, dio 39 de 41 fechas distintas contra la de SQL. Los apartados de la historia, la nota y el consentimiento salen del texto oficial de la NOM-004-SSA3-2012 y la NOM-013-SSA2-2015, abiertas en el DOF el 8-oct (`docs/decisiones/0010`). En la nube: la migración `expediente` (`20261009030340`) idéntica a su archivo (md5), el Asesor sin avisos del esquema (solo el de Auth, que es del plan Pro), las guardas de 002 vacías y los tipos regenerados (11 funciones nuevas en `public`); los 15 avisos de llaves foráneas del expediente, revisados con tres años de datos metidos y deshechos: ninguno lleva índice. La prueba de punta a punta de 1.6 (`e2e:expediente`) salió 46 de 46: la doctora guarda una sección de la historia, anota la 16 (roja y luego azul), escribe una nota y la cierra con la firma del paciente y su código, y guarda un consentimiento con dos firmas; las firmas se ven con su huella comprobada; ya cerrada, la nota no se edita ni por la API; en la nube, el código nuevo renueva su hora en el token y con uno de hace más de 2 minutos la base no cierra (28000); Storage no deja sobrescribir, ni bajar a quien no abrió el expediente, ni subir a recepción, y ni la llave secreta borra una firma; la dueña ve en «Quién lo abrió» a la doctora con las cuatro partes; recepción no ve el botón; las medidas en verde en 1280, 1194 y 390, también sin textos encimados (la medida nueva encontró uno en «Quién lo abrió»: se vio fallar y se arregló; ver «Lo que encontró 1.6»). La cadena completa (`e2e`) salió 233 de 233: 38 + 54 + 52 + 43 + 46, con el arreglo |
| 1.7 | iPad, en línea y el día completo | **Hecha el 13-oct-2026** (empezó el 9-oct) | `corepack pnpm check` verde: tipos en 3 paquetes, 150 pruebas de `dominio`, 97 de la app y 31 de la base (18 archivos pgTAP en PGlite, con `016_demostracion` y sus 32 aserciones y `017_bitacora_del_dueno` y sus 12, escritos antes que sus migraciones y vistos fallar), y el build. Las migraciones se rompieron a propósito de 10 y 3 maneras, y las sílabas de 5: cada vez se puso algo en rojo. En la nube: `empresa_de_demostracion` (`20261009223844`) y `bitacora_del_dueno` (`20261009223858`) idénticas a sus archivos (md5 `1c1a275d…` y `543ff93e…`, cotejados otra vez el 13-oct), el Asesor sin avisos del esquema (solo el de Auth, que es del plan Pro), las guardas de 002 vacías y los tipos regenerados. El reinicio de la demo corrió en la nube en 11 s y le devolvió a cada quien su cuenta. La carga: el JS inicial pasó de 1 pieza de 767.3 kB a 5 que suman 563.1 kB (166.0 en gzip), y la pantalla de entrar, en el iPhone con 4G lenta y la CPU 4×, de 2.25 a 1.71 s. La cadena completa (`e2e`) salió 235 de 235 (38 + 54 + 52 + 43 + 48) con el código final, ya con la medida nueva (nada cortado en el borde de la pantalla) y con los tres arreglos de las pruebas; `e2e:whatsapp`, con el bot real, 7 de 7. **El guion del día pasó en la URL de la vista previa** (`e2e:dia --url https://crm-yacontesto.vercel.app`, con la versión final): 35 de 35 en 1 min 21 s. Recepción da de alta a un paciente, lo agenda hoy desde su ficha y lo pasa al sillón; un WhatsApp simulado (el bot real en la PC, contra las funciones de la vista previa) agenda el jueves 5 de noviembre a las 11 y la cita aparece en vivo con su punto; la Dra. Ferrer escribe la nota, el paciente firma y ella la cierra con su código; la dueña ve en la bitácora cada paso en palabras, con quién y de qué paciente es lo del expediente, y la filtra por persona; las medidas de cada pantalla del guion en 1280, 1194 y 390, y sin errores de JavaScript. La revisión del prototipo, contra la vista previa final: el recorrido, 72 de 72 pantallas en verde (18 en la PC de 1280, el iPad Pro 11 horizontal y vertical y el iPhone 13) y 0 errores de la consola; el contraste, todo dentro de la meta en los 4 tamaños (4,973 textos; el más bajo, 5.29:1); Lighthouse de accesibilidad, 36 de 36 en 100; sin internet, 32 de 32; la fluidez, dentro de las metas (230 cuadros por segundo con p99 de 8.4 ms en Edge; en el iPhone con la CPU 4×, la tarea más larga mide 61 ms). Lo que encontró el cierre se vio fallar y se arregló: la bitácora cortada en el iPhone, el bloque de 15 min en el iPad vertical, Lighthouse en 96 y el Mes con tareas de 400 ms (ver «Lo que encontró 1.7»). Falta la prueba de Diego en su iPad y su iPhone |
| H1 | La holgura: recuperar el acceso, el aviso que no tapa y la cita a otra sucursal | **Hecha el 13-oct-2026** (de 17:10 a ~20:30; `docs/decisiones/0012`) | `corepack pnpm check` verde: tipos en 3 paquetes, 153 pruebas de `dominio`, 111 de la app y 33 de la base (20 archivos pgTAP en PGlite, con `018_accesos_del_dueno` y sus 35 aserciones y `019_cita_a_otra_sucursal` y sus 25, escritos antes que sus migraciones y vistos fallar), y el build. Las migraciones se rompieron a propósito de 14 y 8 maneras, y `/api/acceso` de 4: cada vez se puso algo en rojo, salvo el `with check` de la baja, que no se puede observar mientras el puesto y la empresa no se puedan cambiar. En la nube: `accesos_del_dueno` (`20261013233010`) y `cita_a_otra_sucursal` (`20261014004625`) idénticas a sus archivos (md5 `21adfa3c…` y `2d50e919…`), el Asesor sin avisos del esquema (solo el de Auth, que es del plan Pro), las guardas de 002 vacías y los tipos regenerados. La cadena completa (`e2e`) salió 273 de 273 (61 + 57 + 62 + 43 + 50) y, con `cambios_de_sucursal` ya en sus conteos, `e2e:accesos` otra vez 61 de 61. Se vio fallar antes de su arreglo: en la app, las frases de la bitácora, `quitarSiSigueEn`, `opcionesDelLugar` y `/api/acceso`; contra la nube, «Acceso» en «Personal», el aviso sobre «Agendar cita» y sobre «Descartar el borrador», la fecha partida en el iPad vertical, la cita que se quedaba pintada en la sucursal de antes y, de 1.7, el alta a medias que se perdía al volver a la pestaña. La revisión del prototipo, contra la vista previa (publicada con el OK de Diego; es el build del código final: los mismos archivos y el mismo `sw.js`): el recorrido, 80 de 80 pantallas en verde (20 en cada uno de los 4 tamaños, con «Cambiar doctor o sucursal» y «Personal · Acceso») y 0 errores de la consola; el contraste, todo dentro de la meta en los 4 tamaños (5,467 textos; el más bajo, 5.29:1); Lighthouse de accesibilidad, 80 de 80 en 100, esta vez en los 4 tamaños; sin internet, 32 de 32 |
| | Fase 2 | **Plan aprobado el 15-oct-2026:** `docs/PLAN-FASE-2.md` (encargo CRM-F2). Sigue F2.0 | |

### Lo que encontró 1.0

- **El ensayo de PGlite pasó entero** (`000_motor.test.sql`, 9 aserciones). Corren las cuatro cosas: la exclusión con `btree_gist`, la búsqueda con `pg_trgm` + `unaccent`, las reglas por fila al cambiar de rol y pgTAP. No hace falta Docker.
- **Un hueco real, el mismo que tendría Supabase.** PostgreSQL deja ejecutar a `PUBLIC` (a cualquiera, también sin sesión) toda función nueva, y eso no se quita con `alter default privileges in schema public`: solo de forma global.
  - Arreglado en la migración de cimientos.
  - Las guardas de `002_guardas.test.sql` lo vigilan: se comprobó que sin el arreglo fallan.
- **pnpm 12 llega por corepack.** Dentro de los scripts no hay `pnpm` en el PATH, así que `scripts/pnpm.mjs` usa `npm_execpath`.
- **El repo `SkyToti/CRM-DENTAL` estaba público el 7-oct** (sin sesión, HTTP 200). Diego lo cambió a privado ese mismo día (sin sesión, 404), y después salió el primer push.

### Lo que encontró la nube (7-oct, al conectar el proyecto real)

- **La imitación de Supabase en las pruebas es fiel.** `auth.uid()`, `auth.jwt()` y `auth.role()` son idénticas, letra por letra, y los permisos de fábrica en `public` son los mismos.
  - La única diferencia: en la nube los roles heredan (`inherit`). Ya se alineó en `pruebas/supabase.sql`.
- **El hueco de `PUBLIC` también existe en la nube:** no hay una regla global que lo quite. La migración de cimientos lo corrigió ahí también.
- **El Asesor de Seguridad vio algo que las guardas locales no** (aviso 0029): `mis_empresas()` era `SECURITY DEFINER` en `public`, así que cualquier usuario con sesión la podía llamar por `/rest/v1/rpc/`.
  - Se movió a `privado` con una migración nueva, escrita con la prueba primero.
  - `002_guardas` ahora lo vigila.
  - El Asesor quedó en 0 avisos.
- **El asesor de rendimiento solo avisa de los índices sin usar.** Es normal en una base vacía.

### Lo que encontró 1.1

- **En la nube, cada tabla nueva de `public` le da todo a `service_role`**, también borrar y vaciar (`pg_default_acl`). Por eso la bitácora y las consultas le quitan todo menos leer. Un esquema nuevo, como `clinico`, no le da nada a nadie.
- **Una restricción o una columna calculada usan los permisos de quien escribe.** Así que la CURP y el nombre para buscar dependen de dos funciones (`privado.curp_valida` y `privado.normalizar`) que ejecutan `authenticated` y la llave de servicio. En la nube se comprobó que ese rol alcanza `unaccent`.
- **Las guardas de 002 se volvieron exactas.** Toda función está en una de dos listas: 12 que ejecuta `authenticated` y 7 internas. Ninguna nueva entra sin que alguien la ponga a propósito.
- **Lo que queda abierto:**
  - **Un intento de lectura negado no queda en `consultas`.** PostgreSQL deshace todo lo de una función que truena. Es el control P1-9 de REVISION-STACK, para después.
  - **El reinicio de la demo (1.7) chocará con «una nota cerrada no se borra».**
  - **El asesor de rendimiento da 20 avisos informativos de llaves foráneas compuestas sin índice propio**, y 19 de índices sin usar (la base está vacía). Se revisan en 1.4, con las consultas reales de la agenda. **Revisados en 1.4:** ver «Lo que encontró 1.4».

### Lo que encontró 1.2

- **Supabase Auth cierra todas las sesiones de quien cambia su contraseña con la llave secreta.** Sus registros lo dicen: «Session not found» justo después del cambio. La app entra sola con la contraseña recién escrita y pide el código una vez más (`docs/decisiones/0006`).
- **El TOTP es gratis y viene prendido en todo proyecto, y este firma sus tokens con ES256.** Así, `getClaims` valida el token dentro de la función de Vercel, sin preguntarle a Supabase Auth.
  - supabase-js guarda la llave pública en caché por proyecto durante minutos. Por eso las pruebas de las funciones usan una sola llave por archivo.
- **La semilla entró a la nube por la API de datos** (`packages/db/semilla/cargar.ts`, con la llave secreta), no por el MCP: eran 132 KB de SQL para copiar a mano.
  - Son las mismas filas: el SQL salió idéntico byte por byte al separar el generador, y una prueba compara las 303 citas en PGlite.
- **No se probó el pooler de la base** (riesgo 2): pide la contraseña de la base, que no está en `.env.local`. Para la semilla y los usuarios bastó la API.
- **`doctor_en` solo lo vigilan dos pruebas** (editar y cerrar una nota con aal1): las otras rutas del expediente también pasan por `sucursales_como` o `puesto_en`.
- **Supabase acepta los correos `@ejemplo.test`** (dominio reservado, RFC 2606) para los usuarios ficticios.
- **El build trae el texto `sb_secret_`, y no es una fuga:** es supabase-js, que así reconoce el tipo de llave. La prueba de punta a punta busca el valor de la llave secreta en el build: no está.
- **Diego (7-oct): el CRM se usará sobre todo en las PC de las clínicas.** Las pantallas se prueban primero en 1280 px, y también en la tableta (1194) y el teléfono (390).
- **Lo que queda abierto:**
  - **La semilla pone a veces al mismo paciente en dos citas a la misma hora**, con dos doctores (hoy, 12:30 en Centro). La base no lo impide: decidir en 1.4 si un paciente puede tener dos citas empalmadas. **Decidido en 1.4:** no puede (la base lo impide).
  - **Sin el plan Pro:** la sesión no caduca sola en el servidor (un token robado sirve hasta que vence, 1 h) y no hay bloqueo de contraseñas filtradas.
  - **Sumar a una empresa a quien ya tiene cuenta en otra:** hoy el alta responde 409.
  - **Restablecer una contraseña olvidada o un factor perdido, y dar de baja desde la app.** Hecho en la holgura (13-oct; `docs/decisiones/0012`).
  - **El asistente de WhatsApp también necesita aal2:** en 1.5 su función entra con contraseña y TOTP guardados en Vercel.
  - **El JS principal pasó de 254 KB a 580 KB** (167 KB comprimido) con supabase-js y zod, y Vite avisa que pasa de 500 KB. Revisarlo en 1.7: zod/mini, partir el bundle o cargar después lo de adentro.

### Lo que encontró 1.3

- **La nube no deja fijar el umbral de parecido dentro de una función.**
  - `set pg_trgm.word_similarity_threshold = 0.5` en un `create function` da 42501 («permission denied to set parameter»), aunque en PGlite pasa.
  - Se usa el de fábrica (0.6) con su índice: 8 a 26 ms por búsqueda, contra 100 a 210 ms sin él (PGlite, 20,000 nombres).
  - «Jimena» no encuentra a «Ximena» (0.57), y la prueba lo deja escrito (`docs/decisiones/0007`).
- **PGlite corre PostgreSQL 18.3 y la nube 17.11.**
  - Las clases como `[[:alpha:]]` reconocen la ñ y los acentos en los dos: ICU en la nube, C.UTF-8 en PGlite.
  - Lo que toca parámetros o privilegios se ensaya también en la nube, dentro de un `begin … rollback`.
- **El parecido de pg_trgm cruza palabras.** «ruis» da 1.0 contra «luis ruiz», y «Gonzales» pone primero a «Gerardo Flores González» (por el «es» de Flores). No estorba: salen todos.
- **Lo que encontró la prueba de punta a punta, y quedó arreglado:**
  - **La cuenta de la lista mentía mientras la búsqueda viajaba:** decía «50 coinciden con «Gonzales»» con la lista vieja. Ahora la lista sabe para qué búsqueda se cargó.
  - **Con una pantalla abierta, al cambiar el ancho (girar la tableta), el botón de la barra se queda proyectado a escala vieja** y estiraba la página: 813 px en 390. Pasaba también con «Personal» desde 1.2, pero esa prueba no medía Hoy en 390. Se arregló con `overflow-x: clip` en la página de adentro.
  - **Un `<select>` dentro de su `<label>` mete la opción elegida en su nombre accesible:** los de «Importar» usan `Campo`, con `htmlFor`.
  - **La prueba de 1.2 suponía un equipo de 5**, y Diego ya tiene su cuenta de dueño en la empresa de ejemplo (7-oct, 22:12): ahora el equipo se cuenta con la llave secreta.
- **Las fechas a la gringa entraban volteadas sin aviso** (lo encontró Diego el 8-oct, al preguntar cómo entiende cada Excel). Si una clínica usa un sistema que guarda mes/día, «03/05/1985» (su 5 de marzo) entraba como 3 de mayo, y solo las de día mayor a 12 se rechazaban.
  - **Arreglado el mismo día:** el orden lo dice la columna entera, y si ninguna fecha lo dice, la pantalla pregunta antes del ensayo.
  - El CSV de ejemplo trae 161 fechas que se habrían volteado con el orden equivocado.
- **Quien no trae teléfono ni CURP no se puede deduplicar:** si se importa otra vez, entra otra vez. El ensayo los cuenta y lo dice.
- **En esta PC no hay Excel ni LibreOffice:** los `.xlsx` de las pruebas los escribe el código (`escribirXlsx`). Falta probar con uno guardado por Excel de verdad.
- **El JS principal pasó de 594 a 631 KB** con Pacientes e «Importar». El lector de hojas baja aparte (4.6 KB). Sigue para 1.7.
- **Lo que queda abierto:**
  - archivar pacientes y fusionar duplicados;
  - una llave por nombre y fecha de nacimiento para quien no trae teléfono ni CURP (decisión aparte);
  - la búsqueda fonética que junte «Ximena» y «Jimena»;
  - el teléfono de otro país;
  - recepción ve en la ficha solo las citas de sus sucursales: que vea todas sería cambio de permiso.

### Lo que encontró 1.4

- **Un paciente estaba en dos citas a la vez** en la semilla: 1 caso de 282 citas vivas en la nube (el 7-oct, 12:30 a 13:00 en Centro, con dos doctores). Era azar del generador.
  - Diego decidió que la base no lo deje: es la tercera restricción de exclusión.
  - El generador ahora toma al siguiente paciente libre, sin otra llamada al azar: el SQL de la semilla cambió en un solo renglón. En la nube se corrigió esa misma fila, sin recargar la semilla (así no se perdieron la cuenta de dueño de Diego ni los 501 pacientes de 1.3).
- **Los 20 avisos de llaves foráneas sin índice, revisados con las consultas reales** (un año de citas, 14,551, metidas y deshechas en una transacción en la nube):
  - **ninguna consulta de la agenda pasa por esas llaves.** PostgreSQL solo las revisa al borrar un doctor, un sillón, un servicio o una sucursal, y aquí eso pasa solo al borrar una empresa entera: unos 3 ms por fila borrada;
  - la de `horarios_doctor` ya la cubre el índice de su restricción de exclusión;
  - **no se agregaron:** cada una sería una escritura más en cada cita que se crea o se mueve. Los 15 del expediente se revisan en 1.6.
- **Lo que sí estaba lento, y no salía en los avisos:** con las reglas por fila, la consulta del día recorría la tabla entera (12.7 ms con 14.5 mil citas, y crece con la historia).
  - La causa: `&&` (`range_overlaps`) no es *leakproof*, y PostgreSQL no deja que un filtro así entre al índice antes de la regla por fila (verificado en `pg_proc`).
  - El arreglo, medido en la nube: la columna `inicio` con su índice. El recorrido pasa de unos 6 ms a menos de 1 ms y ya no crece. El índice de rangos se quitó: ya no lo usaba nadie con sesión.
- **Realtime y el segundo factor (reproducido contra la nube):** supabase-js le da el token a Realtime al entrar y al renovarlo, pero no al pasar el segundo factor.
  - Un canal suscrito con el token aal1 recibe 0 cambios, porque las reglas por fila exigen la sesión completa. Aun así, Realtime confirma «Subscribed to PostgreSQL».
  - **Darle después el token aal2 con `setAuth` no lo arregla:** Realtime se queda con las credenciales con que se suscribió el canal.
  - Por eso el token se fija antes de suscribirse (`useSesion` y `escucharCitas`), y «En vivo» se dice cuando Postgres confirma.
- **El tiempo real, medido** (dos navegadores, la dueña con la computadora en UTC): los cambios llegan en 177 a 782 ms. Salen en dos grupos, de ~280 y de ~780 ms: es el ritmo con que Realtime lee los cambios.
- **La concurrencia contra la nube:** en 20 de 20 rondas las dos peticiones estuvieron en vuelo a la vez. En cada una ganó una sola, y la otra recibió el choque con la cita de la ganadora.
- **Romper a propósito encontró 4 huecos de las pruebas, y se taparon:**
  - una prueba del horario la corría alguien que no veía los horarios de la otra sucursal: las reglas por fila tapaban el error;
  - otra no distinguía una versión vieja de un lugar fuera de horario;
  - en el dominio, faltaba el empalme simétrico (la que termina justo cuando empieza la otra);
  - y una rotura del script estaba mal escrita.
- **Las pruebas de punta a punta se cruzaron por primera vez:** la de 1.3 borraba los pacientes que da de alta recepción, y la de 1.4 le agenda una cita a uno de ellos. Ahora la de 1.3 borra primero las citas de los usuarios de ejemplo.
- **El JS principal pasó de 634 a 685 kB** con la agenda. Sigue para 1.7.
- **Lo que queda abierto:**
  - mover una cita a otra sucursal y cambiarle el doctor desde la ficha: hechos en la holgura (13-oct; `docs/decisiones/0012`). En el teléfono, el mismo formulario cambia la hora del mismo día; arrastrar sigue sin estar;
  - abrir horario por fecha (el sábado de una campaña) sin cambiar el de la semana;
  - el motivo de una cancelación;
  - las rutas dibujadas de la Semana (el doctor que rota);
  - con muchas clínicas en la misma base, Broadcast en vez de Postgres Changes, y revisar otra vez los índices de las llaves foráneas;
  - una cita de menos de 30 minutos es tan angosta en 1280 que la hora se parte en dos renglones («16» y «:00»). La semilla no tiene servicios así, pero la prueba sí (15 minutos) y una clínica puede tenerlos: decidir en 1.7 qué enseña un bloque angosto.

### Lo que encontró 1.5

- **Diego decidió (8-oct):**
  - la llave vive en una tabla nueva (`llaves_asistente`, con su hash, su regla por fila y su bitácora) y abre su propia cuenta de asistente: la contraseña y el TOTP viajan dentro de la llave; revocar apaga la cuenta en la base;
  - lo que oye el paciente cuando el CRM dice que no se distingue: «esa hora ya está ocupada» (nunca «se acaba de ocupar»), «ya tienes una cita a esa hora» y «a esa hora no hay atención ese día», siempre con horas reales (`docs/decisiones/0009`).
- **Supabase Auth acepta 15 retos o verificaciones del segundo factor por minuto por IP** (su documentación). Si la puerta entrara en cada mensaje, no aguantaría a varios pacientes a la vez: guarda la sesión aal2 mientras vive la función (~55 min) y entra una sola vez aunque lleguen dos peticiones juntas.
- **Supabase Auth aceptó el mismo código del TOTP dos veces dentro de su paso de 30 s** (medido contra la nube el 8-oct): la puerta no necesita esperar al siguiente código. La espera de `codigoDe` en las pruebas no hacía falta, pero no estorba.
- **Con varios doctores, juntar lo libre de todos da horas que no sirven:** si una doctora está libre de 9 a 10 y otro de 9:30 a 11, juntos se ven libres de 9 a 11, pero una cita de 90 min a las 9 no cabe con ninguno. Por eso la puerta devuelve lo libre de cada doctor (sin nombres) y el bot calcula las horas de inicio doctor por doctor.
- **Una cuenta revocada recibe 0 horarios, y la puerta habría contestado «cerrado»:** la base no da error, da nada. Por eso cada petición revisa primero que la cuenta siga activa (su propio renglón de miembros sí lo ve) y contesta 401.
- **Romper a propósito encontró 3 huecos de las pruebas, y se taparon:**
  - en la base, «la llave de servicio no cambia llaves» pasaba por la razón equivocada: la llave de la prueba ya estaba revocada y lo que tronaba era «no revive»;
  - en la base, «la dueña no da de alta llaves» pasaba con permiso de alta, porque sin regla de alta también truena: ahora la prueba exige el error del permiso;
  - en el bot, el cableado de Google que se mudó de `brain.ts` a `citas.ts` (si Google no borró el evento, la fila no se borra) nunca tuvo prueba: ahora la tiene, con las funciones de Google falsas.
- **Las pruebas de punta a punta se cruzaron otra vez:** la de 1.2 cuenta la lista del equipo por `.equipo`, y la lista de llaves usaba esa clase. Ahora es `.llaves-lista`.
- **En el formulario de 1.3, completar un pre-registro cuyo teléfono comparte la familia pide confirmar «Es otra persona»** al guardar: es el aviso de duplicado de siempre, y está bien.
- **El cliente del bot (`src/crm.ts`), contra la puerta de verdad** (el CRM en local con la nube detrás, sin el modelo): agenda, detecta el choque del mismo paciente y el fuera de horario, busca, mueve con cambio de servicio (versión 3) y cancela.
- **La corrida con el bot real** (`corepack pnpm --filter @crm/web e2e:whatsapp`, en `apps/web/e2e/whatsapp.e2e.ts`) **corrió el 8-oct a las 20:00 y salió en verde**, con el bot ya en Haiku 5.5 y una llave de Anthropic que funciona (revisada antes con `GET /v1/models`, que es gratis; la anterior daba 401):
  - levanta el bot en local con un `.env` vacío (`DOTENV_CONFIG_PATH`), así nunca toma el token de WhatsApp que trae el `.env` de la PC; le pasa `CRM_URL`, una llave nueva de Norte y un config armado con los servicios del CRM;
  - manda hasta 3 mensajes con `npm run simulate` y espera la cita en la agenda de recepción, en vivo y con el punto de WhatsApp;
  - **bastó el primero:** el paciente dio nombre, servicio, día y hora, y el prompt del bot agenda en cuanto los tiene (paso 4; la confirmación previa solo la pide para cambiar o cancelar). El modelo hizo 3 llamadas;
  - en la base quedó la cita de 11:00 a 11:45 (los 45 min de Limpieza en el catálogo del CRM), con el Dr. Solís, sin sillón, y el pre-registro «Ana Simulación», los dos creados por la cuenta del asistente. El teléfono que manda WhatsApp (`521` y 10 dígitos, el número falso de `simulate`) quedó en su forma de 10 dígitos (`+52`), como lo normaliza `@crm/dominio/pacientes`;
  - la corrida completa (Vite, el bot, la entrada de recepción con su TOTP y la cita en vivo) tardó 30 s.
- **Lo que queda abierto:**
  - el bot sigue sacando de su config los servicios, los precios y el horario que le dice al paciente: tienen que cuadrar con el CRM (que los lea del CRM, después);
  - las citas del asistente no ocupan sillón hasta que recepción se lo pone: con más doctores que sillones, el CRM aún no lo cuenta;
  - emitir una llave desde la app y un límite de peticiones por llave;
  - el pre-registro de un teléfono de otro país entra bien, pero el formulario de recepción solo acepta teléfonos de México (lo abierto de 1.3);
  - decirle al paciente con qué doctor quedó;
  - quien tenga la llave tiene lo que el asistente tiene en la base (la agenda de su sucursal sin nombres): es la frontera que se aceptó, y se revoca desde la app.

### Lo que encontró 1.6

- **Las normas, abiertas en dof.gob.mx el 8-oct** (`docs/decisiones/0010`): la NOM-004-SSA3-2012 (5.15) manda el expediente de un consultorio dental independiente a la NOM-013-SSA2-2015, cuyo capítulo 9 da la historia (9.2), la nota (9.3) y el consentimiento (9.6). La norma pide más de lo que decía el encargo:
  - la firma del paciente en la nota (9.3.7), en la historia (9.2.2.14) y en el alta del odontograma (9.2.2.9);
  - un periodontograma (9.2.2.8);
  - un testigo en el consentimiento (9.6.9.11).
  - **Diego decidió (8-oct):** la firma del paciente va en el consentimiento y, opcional, en la nota; las otras dos y el periodontograma, después (mientras, la exploración trae el estado periodontal en texto).
  - Por confirmar: si la NOM-013 alcanzó la cancelación de normas de salud que se discutió en 2023 (PLATIICA la da por vigente).
- **Diego decidió también (8-oct):** la app llega a las funciones del expediente por envolturas en `public` (como en 1.5), y el doctor se vuelve a identificar con su código de 6 dígitos.
- **El `amr` del token de Supabase sí sirve para pedir un código reciente**, y en la nube se comprobó lo que PGlite no puede:
  - volver a teclear el código renueva su hora en el token (en la corrida, de 1791516871 a 1791516902: 31 s después);
  - con un código de hace más de 2 minutos, la base no cierra (28000).
- **Storage:**
  - Una migración sí crea la cubeta, sus reglas y un disparador en `storage.objects`: se ensayó en la nube con `begin … rollback` antes de aplicarla.
  - Supabase ya trae un disparador que impide borrar renglones de Storage por SQL (`storage.protect_delete`), pero su servidor sí borra. Con el disparador nuestro, ni la llave secreta borra una firma: Storage contestó 400 y la imagen siguió ahí.
  - Que solo baje quien abrió ese expediente hace menos de 10 minutos ata cada archivo visto a su renglón en `consultas`. Quien sube necesita ver su archivo unos minutos (`insert … returning` pasa por la regla de leer): por eso la regla le da 5 minutos a quien lo subió.
- **Los 15 avisos de llaves foráneas del expediente (y los 2 nuevos de `firmas`) no llevan índice.** Medido en la nube con tres años de expediente para los 703 pacientes (10 mil notas, 30 mil eventos, 12 mil versiones, 2,100 consentimientos, 11 mil firmas y 50 mil consultas, metidos en 14.7 s y deshechos):
  - cada lectura real va por el índice del paciente: las notas con sus firmas en 1.3 ms, el odontograma en 0.2, los consentimientos en 0.15, la regla de Storage en 0.03 y las consultas de la dueña, con sus reglas por fila, en 1.3; la historia, 14.6 ms en frío (su recorrido del índice, 0.16);
  - la única revisión de llaves que pasa en la práctica, al descartar un borrador, tardó 0.36 ms (las adendas) y 0.28 ms (las firmas);
  - las demás solo se revisan al borrar pacientes, doctores, sucursales o empresas, y nadie los borra.
- **Romper a propósito:** la migración, de 16 maneras, y cada vez se puso roja su prueba. La reconstrucción del odontograma en TypeScript, rota a propósito, dio 39 de 41 fechas distintas contra la de SQL.
- **Trampas que costaron una vuelta:**
  - en una prueba que es toda una transacción, `truncate` choca con la revisión diferida de las firmas (55006): `set constraints all immediate` antes;
  - `pg_policy.polcmd` es de tipo `"char"` y no se concatena con texto sin convertirlo;
  - `gen_random_uuid()` dentro de un `lateral` que no depende del renglón se calcula una sola vez: para un id por renglón va en la lista del `select`.
- **La medida de ancho no ve textos encimados.** Con las medidas en verde, las capturas enseñaban dos:
  - en 390, la nota al pie encima del expediente (arreglado antes del cierre);
  - en «Quién lo abrió», en las tres anchuras, la nota «Solo tú, como dueño…» encima de la lista. La lista heredaba de `.exp-lista` el `min-height: 0` (y en el teléfono el tope de 40vh) sin su desplazamiento, y la rejilla le daba menos alto que su contenido.
  - Desde el cierre, `medidas(…, { encimados })` revisa que dentro de un contenedor no haya dos textos visibles uno encima del otro. Lo que corta un contenedor no cuenta, salvo que los dos textos se desplacen juntos.
  - Se vio fallar justo en esas 3 medidas y en ninguna otra: las 12 de la doctora salieron limpias, con 37 a 84 textos cada una. Con el arreglo, las 15 en verde.
  - En 1.6 solo la usa el expediente; en 1.7 se prende en todas las pantallas, con los scripts del prototipo.
- **Las firmas de un consentimiento salían en un orden al azar** (en la captura de una corrida, el testigo antes que el paciente).
  - La base las da por hora y por id. Las de un consentimiento se guardan en la misma transacción y llevan la misma hora, así que decidía el id, que es al azar.
  - Ahora la pantalla las pone como en el papel (el modelo del apéndice B de la NOM-013): primero el paciente o su representante, luego los testigos. Lo hace `firmasEnOrden`, con su prueba vista fallar antes.
  - La prueba de punta a punta lo revisa.
- **El JS principal pasó de 689 a 767 kB** con el expediente y Signature Pad. Sigue para 1.7.
- **Lo que queda abierto:** lo de la decisión 0010 (el periodontograma, las otras firmas del paciente, el catálogo de la CIE, revocar un consentimiento, el domicilio de la sucursal, ligar la nota a su cita y la revisión legal de la firma con el dedo y de las cláusulas), y el reinicio de la demo con expediente (1.7).

### Lo que encontró 1.7

- **Al empezar (9-oct), medido** (`docs/decisiones/0011`):
  - la bitácora del dueño no tenía pantalla, y el guion del día la pide;
  - desde 1.6, la empresa de ejemplo ya no se podía borrar (lo del expediente solo crece), así que `semilla/cargar.ts` ya no la reiniciaba;
  - el JS principal era una sola pieza de 767.3 kB (222.6 kB en gzip): Supabase el 37 %, react-dom el 27 %, las pantallas el 18 %, Zod el 8 % y Motion el 7 %;
  - en 1280 caben 2.06 px por minuto: una cita de 15 min medía 31 px y enseñaba solo «17» y «:00».
- **Diego decidió (9-oct):**
  - D1, la demo se reinicia por un sello: se descartaron una empresa nueva en cada reinicio (se juntarían empresas archivadas con su expediente) y reiniciar todo menos el expediente (los pacientes con notas se irían juntando en la demo);
  - D2, la bitácora dice de qué paciente es lo del expediente, sin su contenido;
  - D6, la vista previa se publica desde la PC.
  - D3, D4 y D5 (el bloque angosto, sin internet y el ícono) son las recomendaciones del plan de 1.7, que aprobó con «sigue así».
- **La carga, medida con `scripts/carga.ts`** (mediana de 3, con la caché vacía; el iPhone 13 con 4G lenta y la CPU 4× más lenta):
  - antes (9-oct): 1 pieza inicial de 767.3 kB (222.6 en gzip); la pantalla de entrar se veía a los 2.25 s, con 251.3 kB de JS bajado (gzip);
  - después (9-oct): 5 piezas iniciales que suman 555.1 kB (163.4 en gzip), la mayor la de React (218.8 kB); entrar, a los 1.62 s, con 164.9 kB. En la PC sin frenos, de 0.14 a 0.07 s;
  - al cerrar (13-oct, con la bitácora, sin internet y el bloque angosto ya adentro): 563.1 kB iniciales en 5 piezas de JS (166.0 en gzip; la mayor, React, 218.8 kB); entrar, a los 1.71 s en el iPhone (corridas de 1.82, 1.71 y 1.67 s, con 169.9 kB de JS) y a los 0.13 s en la PC;
  - lo que no se ve al entrar (Pacientes con Zod, el expediente con la firma, Importar, Personal, la cita nueva y la bitácora) baja aparte y se pide en el primer rato libre. Si una pieza no baja, lo dice en su lugar y deja intentar otra vez, en vez de tumbar la app.
- **El reinicio de la demo, en la nube (9-oct):** tardó 11 s. Borró 32 firmas de Storage, cargó la semilla completa (cuadra cada tabla) y devolvió a sus 5 personas, con sus 4 sucursales y 2 fichas de doctor. La bitácora siguió creciendo (de 14,509 a 16,218 renglones) y las 160 consultas se quedaron.
- **Romper a propósito:**
  - `016_demostracion`, de 10 maneras, y `017_bitacora_del_dueno`, de 3: cada vez se puso algo en rojo;
  - la rotura «la marca sin el rol» no ponía nada en rojo hasta que se agregó la aserción de la marca puesta a mano sin el token de la llave secreta: era un hueco de la prueba;
  - las sílabas, de 5 maneras.
- **Lo que encontró el recorrido, y quedó arreglado:**
  - la pastilla de la hora de ahora («12:53») se pintaba encima de la etiqueta «13:00» de la regla;
  - en «Personal», en 834 px, un puesto largo en un solo renglón dejaba al nombre sin lugar y se le encimaba;
  - en «Personal», en el iPhone, la nota del pie se encimaba a la lista (el mismo caso del expediente en 1.6).
- **Lo que encontró el guion del día contra la vista previa (9-oct, con la red de verdad), y quedó arreglado:**
  - **el expediente perdía lo que la doctora hacía mientras llegaba la lista de notas** (defecto de 1.6). Al guardar por primera vez, la lista se vuelve a leer y, al llegar, React cambiaba un editor por otro: se perdían el panel de cerrar, la firma a medio trazo y lo tecleado. La prueba de 1.6 lo tapaba porque esperaba la lista antes de seguir. Ahora `e2e:expediente` entrega la lista tarde a propósito, en tres casos, cada uno visto fallar antes de su parte del arreglo;
  - en 1280, un nombre que no cabía en su renglón se partía donde cayera y sin guion («Gerard» y «o V.»). Ahora se parte por sílabas y con guion.
- **Lo que encontró la cadena `e2e` el 13-oct: tres defectos de las pruebas, no de la app, y quedaron arreglados:**
  - **el guion deja a su paciente con la nota cerrada**, y la limpieza de `pacientes.e2e.ts` (1.3) borra los pacientes que dieron de alta recepción y la dueña: la base no la dejó (23503, el paciente sigue en `notas`) y la cadena tronó en su paso 0. Ahora la limpieza salta a los que tienen expediente: la base dice cuál, uno por vez, y solo si la tabla es del expediente. Es la misma lección de 1.6: lo del expediente no se borra, así que ninguna limpieza puede contar con borrarlo;
  - **ir a un día del mes siguiente se pasaba de largo hasta enero.** Al cambiar de mes la agenda se vuelve a leer y, mientras, dice «Cargando la agenda…» sin rejilla; la prueba contaba las celdas en ese rato, no encontraba el día y volvía a tocar «Siguiente». Del 7 al 9-oct, «dentro de 3 semanas» caía en el mismo mes y nunca hubo que cambiar de mes; el 13-oct cae en noviembre. Ahora `irAlDia` (en `e2e/comun.ts`, y `asistente.e2e.ts` ya no tiene su copia) espera a que cambie el título y regrese la rejilla antes de volver a contar. La usan las pruebas de la agenda, de la recepcionista, de WhatsApp y el guion del día;
  - **el aviso de duplicado se revisaba a los 800 ms fijos:** al cambiar el teléfono, el aviso viejo se queda hasta que contesta la base, y con la base lenta la prueba lo encontraba todavía (53 de 54 en la cadena, 54 de 54 sola). Ahora la respuesta llega 1.5 s tarde a propósito (con los 800 ms fijos falla siempre) y la prueba espera a que el aviso se vaya, hasta 5 s.
- **Lo que encontraron las capturas del guion del día (13-oct), y quedó arreglado: en el iPhone, la bitácora se cortaba a la derecha**, con los dos filtros y los renglones fuera de la pantalla y «sin desborde» en verde. La captura del iPhone del recorrido del 9-oct ya lo enseñaba (72 de 72 en verde).
  - **La medida tenía un hueco:** solo comparaba el ancho de la página, y la página recorta lo que se sale (`overflow-x: clip` en `.inicio`). Ahora `medidas()` revisa también que nada visible se corte en el borde de la ventana (los textos por sus renglones, los campos y botones por su caja) y que ningún contenedor que se desplaza sea más angosto que lo que lleva. En la app nada se desplaza a lo ancho a propósito: con `overflow-y: auto`, el navegador también deja desplazar a lo ancho (`visible` se vuelve `auto`), y por ahí se escapaba. Lo que tapa otra capa no cuenta. Si algo se desplaza a lo ancho, dice qué se sale y hasta dónde.
  - **Vista fallar en tres pantallas, antes de cada arreglo:** la bitácora en el iPhone, 418 de 390 px (el filtro «Quién» es un `<select>` y mide lo que su opción más larga, «Recepcionista de WhatsApp de Norte (guion del día)»; la columna de la pantalla crecía con él); «¿Dónde trabajas hoy?», en los 4 tamaños, 568 de 560 px (el fondo de cada sucursal sale 8 px a cada lado, a propósito); e «Importar» en el iPhone, 368 de 358 px (el campo del archivo ensanchaba su columna). En la tableta, eso es una hoja que se mueve de lado con el dedo.
  - La primera versión de la medida marcó también el expediente: era la ficha de Pacientes, debajo, con su botón «Expediente» proyectado a pantalla completa mientras el expediente está abierto. No se ve: la medida ya no cuenta lo que tapa otra capa.
- **Lo que encontró el contraste contra la vista previa (13-oct), y quedó arreglado:** 4 textos fuera de la meta, los 4 en el iPad vertical: la hora y la inicial de una cita de 15 min, a 1.23:1. En 834 px caben 0.87 px por minuto y el bloque mide 13 px. Ni la hora en dos renglones cabe (con la letra de la app, «:00» mide 14.4 px), así que se salía del bloque y quedaba encima de su contorno lima. El 9-oct el contraste se midió solo en la PC y el iPhone. D3 suma un escalón: debajo de 20 px, el bloque va sin texto (prueba primero, con `tamDelBloque`).
- **Lo que encontraron Lighthouse y la fluidez contra la vista previa (13-oct), y quedó arreglado:**
  - Lighthouse de accesibilidad dio 96 en 4 pantallas, en la PC y en el iPad vertical. En la Semana, «no atiende» iba como `aria-label` en un `span` sin rol, y ahí no vale (aria-prohibited-attr); ahora es texto solo para el lector de pantalla. Los títulos de la ficha de una cita, la cita nueva y la historia clínica eran `h3` directo bajo el `h1` (heading-order); ahora son `h2`. Las 8 auditorías: 100;
  - la fluidez en el iPhone con la CPU 4× dio tareas de 255 a 400 ms, contra una meta de ninguna de más de 100. Una copia de la parte B que anota cada acción dijo dónde: todas al cambiar al Mes. El Mes convertía cada cita a la hora de la sucursal por cada día que pintaba (42 días × cientos de citas × 2, cada una con `formatToParts` de Intl). Ahora `citasPorDia` convierte cada cita una vez, con los mismos minutos: se probó con 300 citas al azar, también en Tijuana con su cambio de horario. El Mes bajó a 60–73 ms.
- **El push del 13-oct (15:59) tumbó la vista previa, y quedó arreglado:** el proyecto de Vercel estaba ligado al repo de GitHub (casi seguro lo ligó la CLI al crearlo el 9-oct, con `vercel link --yes` desde dentro del repo). El push desplegó desde Git y, sin la configuración del monorepo, el despliegue salió vacío (3 s de build, sin archivos) y se quedó con `crm-yacontesto.vercel.app`: 404. El alias regresó a la versión final, y `vercel.json` apaga los despliegues desde Git (`git.deploymentEnabled: false`, documentado por Vercel).
- **La revisión contra la vista previa con la versión final (13-oct, `08af7eb`, de 15:52 a 16:53):**
  - el guion del día, 35 de 35;
  - el recorrido, 72 de 72 pantallas en verde y 0 errores de la consola;
  - el contraste, todo dentro de la meta en los 4 tamaños: 4,973 textos, y el más bajo, 5.29:1 en el iPhone;
  - Lighthouse de accesibilidad, 36 de 36 en 100 (la PC y el iPad vertical);
  - sin internet, 32 de 32 (en la PC y el iPhone, con su service worker);
  - la fluidez, dentro de las metas: en Edge, 230 cuadros por segundo con p99 de 8.4 ms en 1280 y en 1194; en el iPhone con la CPU 4×, la tarea más larga mide 61 ms.
  - Una corrida se cruzó con otra que había quedado viva (el proceso de Git Bash siguió aunque se detuvo su tarea): las dos se cambiaban las contraseñas de los usuarios ficticios. Lighthouse, sin internet y la fluidez se repitieron solos. **Nunca dos scripts de revisión a la vez**, y antes de lanzar uno, revisar que no quede otro corriendo.
- **Lo que hay que saber de cómo quedó:**
  - los disparadores del expediente corren cuando el renglón de la empresa ya se borró: por eso la marca del reinicio va en la transacción y no se busca la empresa;
  - el generador de tipos de Supabase incluye las funciones de `public` que solo ejecuta la llave secreta: la prueba de los tipos las cuenta también;
  - la app vive detrás de la sesión y casi todas sus pantallas se abren encima de la agenda, sin cambiar la dirección: Lighthouse corre en modo «snapshot», con Playwright llegando a cada pantalla con su sesión y Puppeteer conectado al mismo Chromium;
  - el service worker solo se registra en un contexto seguro (localhost o HTTPS);
  - Vercel les da a las funciones el `req` y el `res` de Node, y las nuestras esperan un `Request` web (como en la PC): la vista previa va como paquete ya compilado (Build Output API v3), con un adaptador por función.
- **Lo que queda abierto:**
  - la vista previa por rama: el repo ya está ligado a Vercel, pero falta que compile el monorepo desde Git (el directorio, pnpm y las variables públicas en el proyecto); mientras, `vercel.json` apaga esos despliegues;
  - sin internet solo se ve el Día de hoy: ni la semana, ni los pacientes, ni el expediente;
  - Lighthouse corre aquí solo de accesibilidad; la carga y la fluidez tienen sus propios scripts;
  - la pieza de React (218.8 kB) es la mayor de las iniciales;
  - cada corrida del guion del día deja un paciente con su nota cerrada en la demo: `semilla/reiniciar.ts` los quita;
  - en la bitácora: con varios cambios en el mismo minuto, el renglón agrupado dice «de las 13:20 a las 13:20»; y en el iPad vertical la fecha de su cabeza se parte en dos renglones («martes 13 de» y «octubre»). Arreglados en la holgura (13-oct);
  - **el aviso flotante tapa a medias el botón que sigue** durante sus 6 s, en 1280 × 800: «Se dio de alta a…» sobre «Agendar cita» en la ficha, y «Se guardó el borrador…» sobre «Cerrar la nota…» en el expediente. Viene de 1.3 y 1.6 (el aviso va abajo, sobre la nota al pie) y la medida de encimados no lo cuenta a propósito. Decidido y arreglado en la holgura (13-oct; `0012`, D1): abajo a la derecha, en la franja de la nota al pie.

### Lo que encontró la holgura (CRM-H1, 13-oct)

- **Diego decidió (13-oct; `docs/decisiones/0012`), las cuatro recomendadas:**
  - D1, el aviso va abajo a la derecha;
  - D2, el dueño restablece a todos (menos a sí mismo y al asistente) y da de baja a doctores y recepción;
  - D3, dos dueños al instalar y, si queda uno, el script de YaContesto;
  - D4, la cita que cambia de sucursal es la misma cita.
- **Medido en la nube antes de escribir la parte 3:** al pasar una cita de Norte a Centro con la llave secreta, la pantalla de recepción de Norte, suscrita como la app, no recibió nada; al regresarla, sí. Realtime revisa cada cambio contra la cita como quedó. De ahí `cambios_de_sucursal`.
- **Un defecto de 1.7 que encontró `e2e:accesos`, arreglado:** un aviso que desaparecía de su renglón en «Personal». La causa, en `src/perezosas.tsx`: si una pantalla se abría antes de terminar de bajar, se dibujaba por React.lazy y, a la siguiente vez que la app se volvía a dibujar, cambiaba a su versión ya bajada, otro árbol, y React la desmontaba. Al volver a la pestaña, supabase-js avisa `SIGNED_IN` y la app se vuelve a dibujar: en el iPad, cada vez que se cambia de app, el alta a medias se vaciaba.
  - Se reprodujo con la descarga de «Personal» retrasada a propósito y un `visibilitychange` como el del navegador. El primero que se probó no subía hasta `window`, donde escucha supabase-js, y daba verde: era un hueco de la prueba.
  - Se vio fallar antes del arreglo.
- **Las medidas tenían dos huecos, y se taparon:**
  - la primera versión de `avisoSinTapar` dio verde con «Agendar cita» tapado: medía mientras la ficha todavía crecía desde su renglón. Ahora espera lo mismo que las capturas;
  - `medidas()` no veía una fecha partida en dos renglones; ahora la exige en un renglón en la PC y la tableta.
- **Abajo a la derecha a 60 px no bastó:** ya no tapaba «Agendar cita», pero en el expediente tapaba «Descartar el borrador», el tercer botón de su fila (llega hasta x ≈ 915). Se bajó a la franja de la nota al pie.
- **Romper a propósito:** `accesos_del_dueno` de 14 maneras (todas en rojo salvo el `with check` de la baja, que no se puede observar mientras el puesto y la empresa no se puedan cambiar; la de «cambiar el puesto» no se veía hasta que la prueba usó `doctor` en vez de `dueno`: era un hueco de la prueba); `cita_a_otra_sucursal` de 8; la función `/api/acceso` de 4. Cada vez, algo en rojo.
- **Lo que queda abierto:**
  - en el teléfono, el aviso abajo a todo lo ancho tapa los botones de una hoja abierta mientras dura (la captura del formulario nuevo en 390). **Decidido el 15-oct:** va arriba en el teléfono (D1 de `docs/PLAN-FASE-2.md`); se hace en F2.1;
  - el bot de cada sucursal solo ve sus citas: una cita de WhatsApp que pasa a otra sucursal ya no la encuentra ese bot;
  - un dueño que restablece contraseña y código de un doctor podría firmar como él: lo deja ver la bitácora; a la lista del abogado;
  - cambiar a una sucursal con otra zona horaria (no hay clínicas así todavía);
  - `e2e:accesos` cuenta 14 de las 15 tablas de `public`: le falta `llaves_asistente`, desde 1.5. `009_doble_factor` sí revisa las 15, en PGlite.

## Contexto

- **Tu decisión (7-oct-2026):** el CRM se construye y es **de YaContesto**. Si Prospecto B entra después, entra como socio comercial (como la opción B del estudio). Si no entra, no cambia nada.
- **Por qué el orden:** te quedan unas 2 semanas de suscripción. Por eso va primero lo que más pide a Claude (arquitectura, base de datos, seguridad y la agenda). Todo queda escrito para seguir después: pruebas, `CLAUDE.md` del repo y decisiones.
- **No se empieza de cero:**
  - **El prototipo `clientes/prospecto-b/crm-clinico/`:** 10,770 líneas de TS/TSX. Trae el sistema de diseño (`DISENO.md`), la agenda Día/Semana/Mes con arrastrar y Deshacer (`src/agenda/Agenda.tsx`, 1,067 líneas), el odontograma FDI (`src/expedientes/Odontograma.tsx`) y los scripts de verificación (recorrido, contraste, letra mínima y fluidez). Todo es de ejemplo y vive en memoria.
  - **La arquitectura ya investigada y endurecida:** la sección 13 del estudio (`clientes/prospecto-b/estudio-hermano/fuente/secciones/s13.html`) y `notas/REVISION-STACK.md` (67 fuentes, 3-oct). No se reabre.
  - **El bot:** agenda en Google Calendar con 5 funciones de `src/calendar.ts` y guarda sus citas con 5 de `src/db.ts`. Las dos las usa `src/brain.ts`.
- **Meta de la fase 1:** una clínica dental de 1 a 3 sucursales opera su día completo en el CRM:
  - agenda por doctor y sillón, sin choques;
  - pacientes;
  - expediente con odontograma y notas;
  - accesos por puesto, con doble factor y bitácora.

  Además, la recepcionista de WhatsApp agenda directo en el CRM. Todo con datos ficticios y listo para una prueba piloto.
- **«Mejor que los de México», sin humo:**
  - **En número de funciones no ganamos en 2 semanas.** La matriz del 3-oct revisa 9 funciones: Dentalink publica 8 y Dentis 7, y nosotros saldríamos con 4.
  - **Ganamos en lo que se puede medir:**
    - cero citas empalmadas por construcción, también con la recepcionista;
    - la cita de WhatsApp aparece en vivo en el iPad;
    - doble factor obligatorio y registro de quién abrió cada expediente;
    - una búsqueda que perdona errores;
    - el diseño del prototipo, medido: contraste, objetivos de 44 px y nada bajo 11 px.

## Decisiones de arranque

1. **Un repo nuevo:** `proyecto/CRM-DENTAL/`, con remoto `github.com/SkyToti/CRM-DENTAL` (lo creó Diego el 7-oct).
   - Lleva su propio git y va privado en GitHub. Entra al `.gitignore` de `proyecto`, igual que el bot y la landing.
   - El prototipo se queda como está; del prototipo se **copia** lo que sirve.
   - **No se copia `src/datos.ts`:** trae datos de la visita a Prospecto B.
2. **Multiempresa desde el día 1:** cada fila lleva `empresa_id`, con reglas por fila.
   - Es la lección del bot (CLAUDE.md §4): sin `clinica_id`, dos clínicas en la misma base se ven entre sí.
   - El estudio lo dejaba para la fase 4; como producto, va primero.
3. **El stack del estudio, endurecido:**
   - Vite + React 19, sin React en el servidor;
   - TypeScript estricto, Tailwind 4 y Motion;
   - TanStack Router y Query, React Hook Form + Zod;
   - Supabase (PostgreSQL 17) y funciones de Vercel;
   - pnpm, con 24 h de espera para versiones nuevas.

   Los datos clínicos se leen solo por funciones que registran la consulta.
4. **Las pruebas de la base no necesitan Docker.** No tienes Docker ni WSL: lo verifiqué hoy.
   - **Dato (registro de npm, 7-oct):** PGlite 0.5.8 trae `btree_gist`, `pg_trgm`, `unaccent` y `pgcrypto`, y pgTAP viene en `@electric-sql/pglite-pgtap`.
   - Corren dentro de `pnpm check`.
   - La app corre contra un **proyecto gratis de Supabase**. **Dato (MCP, 7-oct):** hay lugar, porque Clínica A está pausado (`INACTIVE`) y solo el demo está activo.
5. **El diseño es el del prototipo, tal cual** (`DISENO.md`).
   - La marca (logo y nombre del producto) entra cuando cierres la ruta del logo.
   - Nombre de trabajo: «CRM YaContesto».
6. **En la fase 1 solo hay datos ficticios.** Meter pacientes reales es decisión aparte, porque pide tres cosas:
   - Supabase Pro con PITR, unos 167 USD al mes (REVISION-STACK §11);
   - el aviso de privacidad;
   - el contrato de encargado.
7. **Una subfase por sesión.** Cada una lleva su encargo listo para pegar. Al cerrarla se actualizan `ESTADO.md`, el estado en `docs/PLAN-FASE-1.md` y la memoria.
8. **El push es con tu orden (tu decisión del 7-oct).**
   - Commit local, siempre. El repo ya es privado (lo cambiaste el 7-oct) y ese día diste el primer push.
   - Cada push sigue siendo con tu orden, igual que en el bot y la landing.
9. **Dónde vive el CRM: en Vercel, y Railway entra en la fase 2.**
   - El CRM no es un servidor encendido. Es una app que se compila a archivos (HTML, JS y CSS) que corren en el iPad, y su «servidor» es Supabase: la base, los accesos y el tiempo real.
   - Vercel sirve esos archivos desde su red, con HTTPS y una vista previa por rama. También corre las funciones cortas que necesitan llave secreta: dar de alta al personal y la puerta de la recepcionista.
   - Railway es para procesos que viven encendidos, como el bot, que espera los mensajes de WhatsApp. Ahí entra el CRM en la fase 2, con el conector a Dentis, las colas y el servidor de imagen.
   - Así lo dejó la sección 13 del estudio.
   - **Para probar no hace falta push:** la CLI de Vercel publica la vista previa desde tu PC, como `scripts/vista-previa.mjs` de la landing.

## Las subfases

| | Subfase | Días | Se comprueba con |
|---|---|---|---|
| 1.0 | Cimientos | 1 | `pnpm check` verde, con una prueba de aislamiento entre empresas |
| 1.1 | Datos multiempresa y seguridad | 2 | la matriz de pruebas de permisos y choques, en verde |
| 1.2 | Accesos con doble factor | 1 | sin el segundo factor, la base devuelve 0 filas |
| 1.3 | Pacientes | 1 | búsqueda con errores e importación cuyos conteos cuadran |
| 1.4 | La agenda de verdad | 2 | prueba de concurrencia: 0 citas empalmadas |
| 1.5 | La recepcionista agenda en el CRM | 1.5 | WhatsApp simulado → la cita aparece en el iPad |
| 1.6 | El expediente | 2 | nota cerrada inalterable y cada lectura registrada |
| 1.7 | iPad, en línea y el día completo | 1 | el guion del día en verde en la URL y en tu iPad |
| | Holgura | 2.5 | |

### 1.0 Cimientos (1 día)

- **El repo:** pnpm con workspaces, por corepack (ya lo tienes, 0.35), con espera de 1,440 min y scripts de instalación autorizados uno por uno. Tres paquetes:
  - `apps/web`: la app;
  - `packages/db`: las migraciones SQL, las pruebas de la base y la semilla;
  - `packages/dominio`: Zod, las reglas de agenda y la zona horaria. La zona horaria se copia de `src/tiempo.ts` del bot.
- **La puerta:** `pnpm check` = tipos + pruebas + pruebas de la base + build.
- **Primera hora: el ensayo de PGlite.** Se prueba que corran en él cuatro cosas:
  - las reglas por fila con `SET ROLE`;
  - la exclusión con `btree_gist`;
  - la búsqueda con `pg_trgm` y `unaccent`;
  - pgTAP.

  Antes, se emula lo de Supabase que usan las reglas: `auth.uid()`, `auth.jwt()` y los roles `anon`, `authenticated` y `service_role`, con las mismas definiciones de Supabase. Si algo no corre, plan B (ver Riesgos) y te aviso antes de seguir.
- **El diseño, portado del prototipo:** `estilos.css` (los tokens), `color.ts`, `ui/*` (Aviso, PantallaCompleta, Cifra, iconos y el grano), `motor/*` y Urbanist local. La app abre vacía con su cabeza.
- **La documentación:**
  - un `CLAUDE.md` del repo con las invariantes: multiempresa; prohibido un `if` por clínica; el expediente solo por funciones; la base decide los choques; prueba primero; nada de datos reales en el repo ni en los registros; y lo que no es dato va marcado;
  - `docs/PLAN-FASE-1.md`;
  - `docs/decisiones/` con 4 registros de decisión.
- **La revisión automática:** CI de GitHub con las acciones fijadas por SHA, gitleaks y Dependabot. Se activa cuando exista el remoto.
- **Hecho cuando:**
  - `pnpm check` está verde, con una prueba en la que la empresa A no ve filas de la B;
  - la app abre en 390 y 1194 px con los tokens del prototipo.

### 1.1 Datos multiempresa y seguridad (2 días)

- **Quién y dónde:**
  - `empresas`;
  - `sucursales`, con su zona horaria IANA;
  - `miembros`, con el puesto: dueño, doctor, recepción o asistente de WhatsApp (la máquina);
  - `miembro_sucursales`;
  - `doctores`, con su cédula;
  - `sillones`;
  - `horarios_doctor`, por doctor, sucursal y día. Así se ve al que rota.
- **El catálogo:** `servicios`, con duración y precio en `numeric`.
- **Los pacientes:** CURP opcional y validada, teléfono E.164 e índice de trigramas sobre el nombre normalizado.
- **Las citas:**
  - cada cita tiene un rango `tstzrange`, un estado y su origen (recepción, doctor o WhatsApp);
  - **dos restricciones de exclusión, una por doctor y otra por sillón**, sobre las citas vivas.
- **Lo clínico, en el esquema `clinico`, que la API no expone:**
  - historia clínica;
  - notas: borrador → cerrada; cerrada = inalterable, y se corrige con una adenda;
  - el odontograma como eventos (pieza FDI, cara, estado, quién y cuándo);
  - los consentimientos.
- **La bitácora:**
  - `bitacora`: cada alta, cambio o baja, escrita por un trigger; nadie la cambia ni la borra;
  - `consultas`: cada lectura de un expediente.
- **Las reglas:**
  - por empresa y sucursal, con funciones `STABLE` envueltas en `select` y las columnas indexadas;
  - los permisos por defecto, revocados;
  - el expediente, solo por funciones `SECURITY DEFINER` con `search_path` fijo.
- **La semilla «Clínica Dental Ejemplo»:** ficticia y marcada. Trae 2 sucursales, 4 doctores (uno rota), 5 sillones, unos 200 pacientes y dos semanas de citas.
- **Hecho cuando** pasan las pruebas en PGlite:
  - el aislamiento entre empresas y entre sucursales, para cada puesto;
  - recepción no lee notas;
  - el asistente no ve el expediente;
  - una nota cerrada no cambia;
  - dos citas empalmadas del mismo doctor o del mismo sillón no se guardan (en PGlite van en secuencia, porque tiene una sola conexión; la prueba en paralelo va contra la nube, en 1.4);
  - la bitácora no se borra;
  - cada lectura queda en `consultas`.

### 1.2 Accesos con doble factor (1 día)

- **El proyecto de Supabase (`CRM-DENTAL`, `<id-del-proyecto-de-desarrollo>`; lo creó Diego el 7-oct, ya con las migraciones de 1.0):**
  - las migraciones entran por el MCP (`apply_migration`);
  - los tipos de TypeScript se generan del esquema;
  - el Asesor de Seguridad, sin hallazgos.
- **Entrar:** correo y contraseña, con **TOTP obligatorio**. Las reglas de la base exigen `aal2`, el patrón que documenta Supabase: sin el segundo factor no se lee nada, aunque la pantalla falle.
  - **Desde 1.1, casi todas las reglas pasan por pocas funciones de `privado`:** `mis_empresas`, `empresas_como`, `sucursales_como`, `puesto_en` y `doctor_en`. Si ellas exigen `aal2`, se exige en todas las reglas a la vez.
  - Las dos reglas de «solo su renglón» (`miembros` y `miembro_sucursales`) no pasan por ellas: hay que cubrirlas aparte.
  - La prueba primero: `pruebas.como(usuario, 'aal1')` ya existe en el arnés.
- **La semilla en la nube:** se carga con `node packages/db/semilla/semilla.ts` y el MCP (`execute_sql`). Después se le dan usuarios de prueba de cada puesto: miembros, sus sucursales y la ficha de doctor ligada (`doctores.usuario_id`).
- **Alta de personal:** la hace el dueño con una función de Vercel, que es el único lugar con la llave de servicio. El usuario recibe una contraseña temporal que cambia al entrar.
  - Sin correo en la fase 1: el correo @yacontesto.com sigue pendiente.
- **El iPad compartido:**
  - se cierra solo tras unos minutos sin uso (la caducidad nativa es del plan Pro, así que va en la app);
  - «cambiar de usuario» es rápido;
  - se eligen la empresa y la sucursal activas.
- **Hecho cuando:**
  - Playwright entra, inscribe el factor y ve solo lo de su puesto;
  - sin el factor, la API devuelve 0 filas.

### 1.3 Pacientes (1 día)

- **La lista y la ficha:**
  - la lista va en renglones (DISENO §3), con la búsqueda que perdona errores: «Gonzales» encuentra a «González»;
  - alta y edición validadas con Zod (CURP con su dígito verificador y teléfono de México);
  - aviso de duplicado por teléfono o CURP;
  - la ficha muestra las citas pasadas y las próximas.
- **Se reutilizan** `pacientes/Pacientes.tsx` y `buscar/Buscar.tsx`.
- **Importar desde CSV o Excel** (lo «hecho por ti»):
  1. se mapean las columnas;
  2. un ensayo sin guardar muestra los conteos;
  3. se deduplica;
  4. el reporte final cuadra.
- **Hecho cuando:**
  - pasan las pruebas de CURP, teléfono y búsqueda;
  - 500 pacientes ficticios se importan con conteos que cuadran.

### 1.4 La agenda de verdad (2 días)

- **Se porta `Agenda.tsx` a datos reales**, por funciones: crear, mover, cancelar y cambiar de estado (en sillón, atendida, no llegó).
  - Se conservan la sombra, el choque en ámbar antes de soltar y el Deshacer.
- **El choque lo decide la base:** si dos personas agendan en el mismo segundo, gana una, y la otra ve el ámbar con la cita contra la que chocó.
- **Los horarios:** la agenda solo ofrece lo abierto de cada doctor en cada sucursal.
- **Tiempo real:** si recepción mueve una cita, los otros iPads la ven moverse. Va con Supabase Realtime, que respeta las reglas por fila.
- **Hecho cuando:**
  - Playwright crea, mueve, cancela y deshace;
  - en la prueba de concurrencia, dos sesiones van por el mismo hueco: gana una y no queda ninguna cita empalmada;
  - dos navegadores ven el cambio en menos de 2 s (**supuesto**: se mide);
  - el contraste y la letra mínima siguen en verde.

### 1.5 La recepcionista agenda en el CRM (1.5 días)

- **En el CRM: el contrato HTTP `/api/asistente/v1/`.**
  - Hace seis cosas: ocupados del día, siguiente día con atención, crear, buscar por teléfono, mover y cancelar.
  - Cada clínica tiene su llave, guardada con hash, y el dueño la puede revocar.
  - Solo toca la agenda; nunca el expediente.
  - El paciente nuevo entra como «pre-registro», con nombre y teléfono, y recepción lo completa.
- **En el bot:** las 10 funciones de agenda de `calendar.ts` y `db.ts` pasan detrás de una interfaz con dos implementaciones.
  - Google es la de hoy y queda por defecto.
  - CRM se activa con dos variables opcionales, `CRM_URL` y `CRM_LLAVE`; sin ellas, nada cambia (la regla del config opcional).
  - Se escribe primero la prueba.
- **Hecho cuando:**
  - `npm run check` del bot está verde, con todas sus pruebas;
  - de punta a punta, `npm run simulate` hace aparecer la cita en la agenda, con el punto de WhatsApp (captura de Playwright).

### 1.6 El expediente (2 días)

- **La historia clínica odontológica:**
  - antes de escribir el formulario, los apartados se cotejan con el texto oficial de la NOM-004 y la NOM-013 (regla 5);
  - se guarda por secciones, en el iPad.
- **El odontograma FDI, permanente y temporal:**
  - se porta `Odontograma.tsx` con los colores de `clinica.ts`;
  - cada cambio es un evento, y se puede ver cómo estaba en una fecha.
- **Las notas de evolución:**
  - el doctor la cierra volviéndose a identificar, y cerrada no cambia;
  - no se llama «firma electrónica avanzada»: la e.firma va después.
- **El consentimiento:** se firma con el dedo (Signature Pad, MIT) y se guarda en Storage con las mismas reglas del expediente.
- **El dueño ve quién abrió cada expediente.**
- **Hecho cuando:**
  - pasan las pruebas: la nota cerrada no cambia ni por SQL, cada lectura deja su renglón y el odontograma se reconstruye en una fecha;
  - en Playwright, el doctor anota y cierra, y el dueño ve la consulta.

### 1.7 iPad, en línea y el día completo (1 día)

- **Instalable** (vite-plugin-pwa). Sin internet se ve la agenda del día, pero no se edita: así lo decidió el estudio.
- **Vercel:** la vista previa se publica desde tu PC con la CLI, sin push. La vista previa por rama llega cuando conectes el repo. La llave de servicio vive solo en las funciones.
- **La «Clínica Dental Ejemplo»** se reinicia con un comando, para las demos de venta.
- **El recorrido** corre en los perfiles de tu iPad Pro 11 y tu iPhone 13, junto con el contraste, la letra mínima, la fluidez y Lighthouse de accesibilidad. Los textos encimados, que en 1.6 solo revisa el expediente, se revisan en todas las pantallas.
- **Hecho cuando** el guion del día pasa en la URL:
  1. recepción da de alta a un paciente;
  2. lo agenda;
  3. lo pasa al sillón;
  4. el doctor anota y cierra;
  5. el dueño ve la bitácora;
  6. un WhatsApp simulado agenda y la cita aparece en vivo.

  Después, tú lo instalas en tu iPad.

## Calendario (supuesto)

La base es la velocidad medida en el git del bot: unas 1,600 líneas con pruebas por jornada (memoria `estimaciones-con-ia`). La fase suma unas 14,500 líneas: es otro supuesto.

| Días | Subfase |
|---|---|
| 1 (mié 7-oct) | 1.0 |
| 2–3 | 1.1 |
| 4 | 1.2 |
| 5 | 1.3 |
| 6–7 | 1.4 |
| 8–9 | 1.5 + medio día de holgura |
| 10–11 | 1.6 |
| 12 | 1.7 |
| 13–14 (hasta el mar 20-oct) | holgura o arranque de la fase 2 |

**Si nos atrasamos, se recorta en este orden:**
1. sin internet (1.7);
2. el consentimiento con firma (1.6);
3. la historia clínica completa: se quedan las notas y el odontograma;
4. la importación (1.3).

**Lo que no se recorta nunca:** los datos y la seguridad (1.1 y 1.2) y la agenda (1.4).

## Lo que necesito de ti

- **Hecho el 7-oct:** `SkyToti/CRM-DENTAL` ya es privado (sin sesión, GitHub da 404), y ese día salió el primer push. Los siguientes también los decides tú.
- **Hecho para 1.2 (7-oct):** la llave secreta en `.env.local` y el registro abierto apagado.
- **Cuando quieras entrar tú:** tu cuenta de dueño de la clínica de ejemplo la creas con `node packages/db/semilla/usuarios.ts --dueno tu@correo --nombre "Tu nombre"`. Te da una contraseña temporal; al entrar inscribes la app de códigos de tu celular.
- **Opcional:** subir a 10 el largo mínimo de contraseña en el panel de Supabase (Authentication → Email). Las funciones ya lo piden.
- **Hecho el 7-oct:** el proyecto gratis de Supabase (`CRM-DENTAL`, `<id-del-proyecto-de-desarrollo>`), creado por Diego.
  - Hoy hay dos proyectos activos en el plan gratis: este y el demo. Si hiciera falta un tercero, el plan gratis no alcanza.
- **Días 8–9:** el push del bot, que despliega el demo. Y, cuando quieras que el demo agende en el CRM, sus variables en Railway.
- **Día 12:** tu OK para publicar la vista previa en Vercel desde tu PC (la CLI ya tiene tu sesión; no hace falta push) y la prueba en tu iPad y tu iPhone.

## Riesgos

1. **PGlite no es Supabase.**
   - Por eso las reglas se vuelven a comprobar en el proyecto real, con el Asesor de Seguridad y los recorridos contra la URL.
   - Si el ensayo de 1.0 falla, hay dos salidas: probar contra el proyecto de la nube, o instalar WSL + Docker (tu clic, ~1 h con reinicio).
2. **La conexión SQL directa a Supabase da timeout desde tu PC** (CLAUDE.md §4).
   - Las migraciones van por el MCP. El pooler no se probó en 1.2: pide la contraseña de la base. La semilla y los usuarios entran por la API de datos con la llave secreta.
3. **El tiempo:** son 11.5 días de trabajo en 14 (supuesto).
   - Si la landing o los videos también usan sesiones, el calendario se recorre.
   - Manda el orden de recorte.
4. **Lo legal:**
   - no se dice «NOM-024» ni «firma electrónica avanzada» hasta tenerlas;
   - los apartados del expediente salen del texto de la norma, no de memoria.

## Verificación de la fase

- **Cada commit:** `pnpm check` verde, con la salida pegada.
- **La seguridad:**
  - la matriz de permisos (puesto × empresa × sucursal) en PGlite;
  - el Asesor de Seguridad sin hallazgos en el proyecto real;
  - sin el segundo factor, 0 filas.
- **Los choques:** la prueba de concurrencia, con 0 citas empalmadas.
- **El bot:** su `npm run check` verde y `npm run simulate` de punta a punta.
- **Lo visual:**
  - contraste de al menos 4.5:1, medido;
  - nada bajo 11 px;
  - el iPad Pro 11 y el iPhone 13 en Playwright.
- **El cierre:** el guion del día en la URL publicada, y tu prueba en los aparatos reales.

## Después de la fase 1 (no entra ahora)

- Presupuestos, cobros y caja por sucursal.
- Recordatorios por WhatsApp (plantillas de Meta).
- El tablero del dueño, con los mosaicos del prototipo y datos reales.
- Laboratorio y centro de imagen (el caso de Prospecto B).
- La importación por la API de Dentis.
- La factura CFDI.
- La e.firma.
- La IA de apoyo al diagnóstico, con la consulta a COFEPRIS antes.
- La certificación NOM-024.
- Los pacientes reales.

## Cómo se trabaja cada subfase

1. **Sesión nueva** con el encargo de `../ESTADO.md`, que apunta a la sección de su subfase aquí.
2. **Plan antes del código.** Si la subfase toca varias capas, se dice el plan antes de escribir.
3. **Prueba primero:** pgTAP para la base, Vitest para la lógica y Playwright para los flujos.
4. **`corepack pnpm check` verde y pegado.** Commit local de un solo tema, con el porqué en el mensaje.
5. **Al cerrar:**
   - la tabla «Estado» de arriba, con su evidencia;
   - `../ESTADO.md`, con el encargo de la siguiente subfase;
   - la memoria;
   - `CLAUDE.md`, si cambió una invariante.
