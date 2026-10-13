# 0011 · iPad, en línea y el día completo: la app instalable y sin internet, la bitácora del dueño, la demo que se reinicia y la vista previa

**Fecha:** 9-oct-2026 · **Estado:** vigente (Diego eligió D1, D2 y D6 el 9-oct; D3, D4 y D5 son las recomendaciones del plan de 1.7, que aprobó con «sigue así»)

## Contexto

- **El plan pedía (1.7):**
  - la app instalable (vite-plugin-pwa); sin internet se ve la agenda del día y no se edita, como lo decidió el estudio;
  - la vista previa en Vercel, publicada desde la PC sin push, con la llave de servicio solo en las funciones;
  - reiniciar la «Clínica Dental Ejemplo» con un comando, para las demos de venta;
  - el recorrido en los perfiles del iPad Pro 11 y el iPhone 13, con el contraste, la letra mínima, la fluidez, Lighthouse de accesibilidad y los textos encimados en todas las pantallas;
  - hecho cuando el guion del día pasa en la URL: recepción da de alta, agenda y pasa al sillón; el doctor anota y cierra; el dueño ve la bitácora; un WhatsApp simulado agenda y la cita aparece en vivo.
- **Lo que faltaba al empezar (medido el 9-oct):**
  - la bitácora del dueño no tenía pantalla, y el guion la pide;
  - desde 1.6 la empresa de ejemplo ya no se podía borrar (lo del expediente solo crece), así que `semilla/cargar.ts` ya no la reiniciaba;
  - el JS principal era una sola pieza de 767.3 kB (222.6 kB en gzip): Supabase el 37 %, react-dom el 27 %, las pantallas el 18 %, Zod el 8 % y Motion el 7 %. El iPhone con 4G lenta y la CPU 4× tardaba 2.25 s en enseñar la pantalla de entrar;
  - en 1280 caben 2.06 px por minuto: una cita de 15 min medía 31 px y enseñaba solo «17» y «:00».

## Decisión

**D1 · La demo se reinicia por un sello (opción B).** Se descartaron: A, una empresa nueva en cada reinicio (no cambia ninguna regla, pero se acumulan empresas archivadas con su expediente y unas 40 referencias de scripts y pruebas cambian), y C, reiniciar todo menos el expediente (los pacientes con notas se van juntando en la demo).
- `public.empresas.demostracion`: se pone al crear la empresa y nadie lo cambia, ni la llave maestra (un disparador). Solo puede haber una (índice único parcial). La migración marca la Clínica Dental Ejemplo.
- **La única puerta es `public.reiniciar_la_demostracion()`**: solo la ejecuta la llave secreta (revisa el rol del token), marca dentro de su transacción qué empresa reinicia y la borra entera. Los disparadores del expediente (`privado.solo_crece` en la historia, el odontograma, los consentimientos y las firmas; `privado.cuidar_nota` en las notas) dejan pasar ese borrado y ningún otro. Corren cuando el renglón de la empresa ya se borró: por eso la marca va en la transacción y no se busca la empresa. **Cambiar lo del expediente, nunca, ni en la demo.**
- Storage: solo la llave secreta borra firmas, y solo las de la empresa de demostración.
- La bitácora y las consultas no se borran nunca, tampoco las de la demo.
- El comando: `node packages/db/semilla/reiniciar.ts` (con `--lunes` opcional). Guarda quién trabaja en ella (menos las cuentas de WhatsApp, cuyas llaves se van con la empresa), borra sus firmas, la borra por su puerta, carga la semilla y devuelve a cada quien su renglón, sus sucursales y su ficha de doctor. La semilla sale con los mismos ids, así que la cuenta de dueño de Diego sigue con su mismo factor.

**D2 · La bitácora dice de qué paciente es lo del expediente.** `public.pacientes_de_la_bitacora(empresa, filas)` da, de los ids de filas clínicas que trae la bitácora, el paciente de cada una (notas, historia, odontograma, consentimientos y firmas). Solo ids, nunca el contenido; solo el dueño, con la sesión completa y de su empresa; de 500 en 500. No deja renglón en `consultas`: no es abrir el expediente, y no dice más de lo que ya enseña «Quién lo abrió». Vive en `privado` con su envoltura en `public`.

**D3 · Lo que enseña un bloque de menos de 30 minutos.** El bloque es alto aunque sea angosto:
- el angosto (menos de 56 px) lleva la hora (en dos renglones si no cabe, nunca en vertical) y debajo las iniciales del paciente; debajo de 26 px, una sola inicial;
- debajo de 20 px (15 min en el iPad vertical, 13 px) ni la hora cabe: el bloque va sin texto, y lo dicen su etiqueta, el ratón encima y su ficha. Se agregó el 13-oct, cuando el contraste en el iPad vertical encontró la hora encima del contorno lima, a 1.23:1;
- el mediano parte el nombre en dos renglones en vez de cortarlo;
- el punto de WhatsApp sale también en los angostos, con su lugar abajo;
- en la PC, el ratón encima dice la cita completa («16:00–16:15 · nombre · servicio»).
- Lo deciden `tamDelBloque` e `iniciales` (`src/agenda/logica.ts`).

**D4 · Sin internet: la agenda de hoy, guardada en el aparato, solo para leer.**
- Mientras hay internet, la agenda de hoy de la sucursal activa se guarda en el aparato (`src/sinRed/copia.ts`: las citas, los nombres de sus pacientes, los doctores, los sillones y los horarios). Sirve solo a quien la guardó, solo ese día y solo mientras su sesión siga viva: el cierre por falta de uso y «Cambiar de usuario» la borran.
- Si se va el internet, un aviso lo dice («Sin internet. Ves la agenda como estaba a las…») y nada se edita; Pacientes, Personal y la bitácora se apagan. Si se abre la app sin internet con la sesión viva, se ve la copia (solo el Día); sin copia o con la sesión cerrada, dice que hace falta internet.
- **El service worker no guarda nada de la base**: solo la app (27 archivos, 976 KiB). Ningún dato de pacientes queda en su caché.
- Una versión nueva entra cuando la persona toca «Actualizar» (`registerType: "prompt"`): una recarga sola podría tirar un formulario a medias.

**D5 · El ícono es el logo aprobado de YaContesto** (el globo con palomita), con el nombre «CRM YaContesto». `scripts/iconos.ts` saca del SVG los PNG de 192 y 512, el de máscara de Android y el de iPhone y iPad (180).

**D6 · La vista previa: https://crm-yacontesto.vercel.app, desde la PC.**
- `scripts/vista-previa.ts` arma el paquete ya compilado de Vercel (Build Output API v3) en `.vista-previa/` (git lo ignora) y lo publica con `vercel deploy --prebuilt --prod`: el build de la app con su service worker, cada función de `api/` empaquetada en un archivo detrás de un adaptador, noindex en todo y un `robots.txt` que no deja indexar.
- Las funciones llevan en su configuración solo las dos variables públicas. **La llave secreta la sube Diego** con `scripts/llave-en-vercel.ts`: la lee de `.env.local` y se la pasa a la CLI por la entrada estándar, como secreto («sensitive») y solo para producción. Sin ella funciona todo menos el alta de personal y el cambio de la contraseña temporal.
- La vista previa por rama, después. El proyecto quedó ligado al repo de GitHub (la CLI lo ligó al crearlo), y el push del 13-oct desplegó desde Git un sitio vacío que se quedó con el alias (404): **`vercel.json` apaga los despliegues desde Git** (`git.deploymentEnabled: false`) hasta que la compilación desde Git se configure de verdad.

**La carga.** Pacientes (con Zod), el expediente (con la firma), Importar, Personal, la cita nueva y la bitácora bajan aparte (`src/perezosas.tsx`, el truco del prototipo para que sigan creciendo desde su botón) y se piden en el primer rato libre. React y Supabase van en piezas propias, que no cambian de una versión a otra. Los esquemas de Zod del alta se mudaron a `@crm/dominio/personal`: la pantalla de entrar ya no carga Zod.

**La revisión del prototipo, portada** (`apps/web/scripts/`): el recorrido (18 pantallas en la PC de 1280, el iPad Pro 11 horizontal y vertical y el iPhone 13, con hoja de contacto), el contraste por píxel, la fluidez y Lighthouse de accesibilidad, con la sesión de cada puesto y contra el build o contra la vista previa (`--url`). `medidas()` revisa los textos encimados en toda la pantalla.

**El guion del día** es una prueba de punta a punta (`e2e/dia.e2e.ts`, `e2e:dia`) que corre contra la vista previa con `--url` o contra la app en la PC. Usa el bot de verdad (centavos de Anthropic), así que no va en `e2e`.

## Consecuencias

- **Pruebas:** pgTAP `016_demostracion` (32) y `017_bitacora_del_dueno` (12), escritas antes que sus migraciones y vistas fallar; la de la demo se rompió de 10 maneras y la de la bitácora de 3, y cada vez se puso algo en rojo. Vitest: la bitácora en palabras (9), la copia sin internet (4), el bloque angosto y la pastilla de ahora, y la regla de la contraseña (la pantalla y la función, caso por caso). Playwright: `scripts/sin-red.ts` (32 de 32 contra el build con su service worker) y el guion del día.
- **Las medidas** están en `docs/PLAN-FASE-1.md`, «Lo que encontró 1.7».
- **Lo que queda abierto:**
  - la prueba de Diego en su iPad y su iPhone, con la app instalada (Safari → Compartir → «Agregar a inicio»). La llave secreta ya está en Vercel: la subió Diego el 9-oct;
  - cada corrida del guion del día deja en la demo un paciente con su nota cerrada (lo del expediente no se borra): la limpieza de `pacientes.e2e.ts` los salta, y `semilla/reiniciar.ts` los quita;
  - la vista previa por rama: que Vercel compile el monorepo desde Git (hoy lo apaga `vercel.json`);
  - sin internet solo se ve el Día de hoy: ni la semana, ni los pacientes, ni el expediente;
  - Lighthouse corre aquí solo de accesibilidad (en modo «snapshot», ya con la sesión); la carga se mide con `scripts/carga.ts` y la fluidez con `scripts/fluidez.ts`.
