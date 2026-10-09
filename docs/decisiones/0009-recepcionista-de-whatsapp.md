# 0009 · La recepcionista de WhatsApp agenda en el CRM: la llave, la puerta y lo que oye el paciente

**Fecha:** 8-oct-2026 · **Estado:** vigente (Diego aprobó el plan de la subfase 1.5 y sus dos decisiones)

## Contexto

- **El plan pedía** que la recepcionista de WhatsApp (el bot, `../recepcionista-ia-whatsapp`) agendara directo en el CRM.
  - Un contrato HTTP `/api/asistente/v1/` con seis operaciones (ocupados del día, siguiente día con atención, crear, buscar por teléfono, mover y cancelar), que pasan por las funciones de la agenda de 1.4 con la sesión del asistente (aal2): así manda su regla por fila.
  - Cada clínica con su llave, guardada con hash, que el dueño puede revocar desde la app. Solo la agenda; nunca el expediente.
  - El paciente nuevo entra como pre-registro (nombre y teléfono), por una función que devuelve solo lo necesario, y recepción lo completa.
  - En el bot, las 10 funciones de agenda detrás de una interfaz con dos implementaciones: Google por defecto, y el CRM con dos variables opcionales, `CRM_URL` y `CRM_LLAVE`.
- **Datos medidos el 8-oct:**
  - **Supabase Auth acepta 15 retos o verificaciones del segundo factor por minuto por IP** (su documentación, «Rate limits»). Entrar como el asistente en cada mensaje no aguantaría a varios pacientes a la vez.
  - **Supabase Auth aceptó el mismo código del TOTP dos veces dentro de su paso de 30 s** (contra la nube): la puerta no necesita esperar al siguiente código.
  - **Con varios doctores, juntar lo libre de todos da horas que no sirven:** si una doctora está libre de 9 a 10 y otro de 9:30 a 11, juntos se ven libres de 9 a 11, pero una cita de 90 min a las 9 no cabe con ninguno.
  - **El asistente no lee pacientes** (decisión 0005), así que buscar por teléfono y el pre-registro necesitan funciones con privilegios que devuelvan solo lo necesario.
- **Diego decidió, el 8-oct:**
  1. **La llave vive en una tabla nueva, y abre su propia cuenta.** En `llaves_asistente` solo vive su hash y su prefijo; la contraseña y el TOTP de la cuenta viajan dentro de la llave, que solo tiene el bot. Revocar apaga la cuenta en la base. La puerta no usa la llave secreta.
  2. **Lo que oye el paciente cuando el CRM dice que no se distingue** (ver abajo), y siempre se le ofrecen horas reales.

## Decisión

**La base (migración `20261008090004_asistente.sql`):**
- **`public.llaves_asistente`:** id (va dentro de la llave), empresa, la cuenta que abre, prefijo (`crm1.` y 8 caracteres), hash (SHA-256), quién y cuándo la revocó.
  - La ve el dueño de esa empresa; el asistente, solo la suya (con la sesión completa). Nadie la da de alta por la API: la emite YaContesto con la llave secreta (`packages/db/semilla/llave.ts`), como al asistente (0006). La llave de servicio solo da de alta y lee.
  - **Revocar** es un `update` de `revocada_en` que solo el dueño puede hacer. Un disparador (`privado.revocar_llave`) pone la hora y quién, y apaga la cuenta (`miembros.activo = false`): desde ese instante las funciones de permisos no le dan nada, aunque su sesión siga abierta. **Una revocada no revive**, ni con la llave maestra.
  - Su bitácora, como toda tabla.
- **`pacientes.pre_registro`:** el paciente que dio de alta la recepcionista de WhatsApp. Recepción lo completa: al guardar sus datos, la app quita la marca.
- **Lo que el asistente sabe de los pacientes**, con privilegios en `privado` y su envoltura en `public` (la API no alcanza `privado`); las dos revisan que quien llama sea el asistente de esa empresa con la sesión completa:
  - `paciente_del_asistente(empresa, teléfono, nombre)`: el mismo teléfono y el mismo nombre (sin acentos, mayúsculas ni espacios de más) es el mismo paciente, la regla de 1.3; si no lo hay, entra un pre-registro. Devuelve solo el id: así ni siquiera distingue uno que ya existía. Un paciente archivado no se reusa.
  - `citas_del_telefono(empresa, teléfono)`: las agendadas de ahora en adelante de los pacientes con ese teléfono (las familias lo comparten), en sus sucursales. Sin nombres: id, versión, horas y servicio.

**La llave (`@crm/dominio/llave`):** `crm1.<id>.<contraseña>.<clave del TOTP>`. Del id sale el correo de la cuenta, en un dominio reservado que no recibe correo (`asistente.yacontesto.test`). Quien tenga la llave tiene lo que el asistente tiene en la base (la agenda de su sucursal sin nombres, y las dos funciones) hasta que se revoca: por eso la regla por fila del asistente es la frontera.

**La puerta (`apps/web/api/asistente/v1/`, lógica en `servidor/asistente.ts`):**
- Seis funciones de Vercel, todas POST: el teléfono va en el cuerpo, nunca en la URL (las URL quedan en los registros). El contrato está escrito arriba de `servidor/asistente.ts`; lo que llega se valida con Zod (`@crm/dominio/asistente`).
- **Entra como el asistente** con lo que trae la llave (`servidor/sesionAsistente.ts`): sin la llave secreta, ni en su entorno (`entornoPublico`). Guarda la sesión aal2 mientras vive la función y vuelve a entrar 5 minutos antes de que venza; dos peticiones a la vez entran una sola vez; si la base dice que el token venció, vuelve a entrar una vez.
- **Cada petición revisa que la cuenta siga activa:** revocada, la base le daría 0 horarios y la puerta contestaría «cerrado». Nada se da por libre si algo no se pudo leer (502).
- **Ocupados y siguiente día:** lo abierto de la sucursal (la unión de los horarios de sus doctores activos) y lo libre de cada doctor, sin nombres ni ids (`@crm/dominio/asistente`). Las citas se piden por `inicio`, nunca con `&&` sobre el rango (invariante 4e).
- **Crear:** el pre-registro solo si hay doctor con horario y libre; la cita, para el libre con menos citas ese día, sin sillón (recepción se lo pone; va al carril «Sin sillón» con el punto de WhatsApp). Si otra pantalla le gana el hueco a ese doctor, prueba con el siguiente; si el paciente ya tiene cita a esa hora, se detiene. El servicio se liga por nombre; si el catálogo no lo tiene, la cita entra sin él.
- **Mover:** el mismo doctor si está libre; el sillón se queda si sigue libre y, si no, a «Sin sillón». Con `servicio`, además cambia el servicio (con la versión que dejó `mover_cita`).
- **Buscar, mover y cancelar** solo tocan citas de ese teléfono (404 si no). Con una versión vieja, «cambio».
- **El dueño** ve y revoca las llaves en «Personal → Recepcionista de WhatsApp».

**El bot (`recepcionista-ia-whatsapp`, ver su `COMO-FUNCIONA.md`):**
- `src/citas.ts`: la interfaz `AgendaDeCitas` y la de Google, que envuelve tal cual las funciones de `calendar.ts` y `db.ts`. `src/crm.ts`: la del CRM. `brain.ts` solo habla con la interfaz.
- **Con el CRM, el horario del día lo dan los doctores** del CRM, no el `hours` del config; las demás reglas del bot siguen antes de llamar (fecha pasada, anticipación, servicio y nombre). Las horas de inicio se calculan doctor por doctor.
- `arranque.ts`: con las dos variables, Google deja de ser obligatorio en producción; con una sola, no arranca y dice cuál falta.
- **Lo que oye el paciente (decisión 2):**
  - **choque con otra cita:** «esa hora ya está ocupada», nunca «se acaba de ocupar» (es cierto se haya ocupado hace días o hace un segundo), y le ofrece 2 o 3 horas libres;
  - **choque con el mismo paciente:** «ya tienes una cita a esa hora», y le ofrece cambiar esa;
  - **fuera de horario:** «a esa hora no hay atención ese día», con horas dentro del horario;
  - **la cita cambió en la clínica a la vez:** la vuelve a buscar; **ya está en el sillón:** pasa a humano;
  - **el CRM no contesta:** no confirma nada; el equipo le confirmará.

## Consecuencias

- **Pruebas:**
  - **pgTAP:** `013_asistente` (48 aserciones), y `002_guardas` (las 5 funciones nuevas) y `009_doble_factor` (la tabla nueva). La migración se rompió de 25 maneras: cada vez se puso roja alguna prueba; un hueco (la llave de servicio «fallaba» porque la llave ya estaba revocada) se tapó.
  - **Vitest:** `@crm/dominio/asistente` (18), `@crm/dominio/llave` (5) y el contrato con un Supabase falso (26: Auth con contraseña y TOTP, la regla por fila del asistente y las funciones de la agenda). Se rompió el dominio de 10 maneras y la puerta de 15: siempre se puso roja alguna.
  - **La de punta a punta** (`e2e/asistente.e2e.ts`, contra la nube): la llave, las seis operaciones, la llave usada directo como el asistente (ni un paciente), una carrera de 5 rondas con recepción, el punto de WhatsApp y una cita que llega en vivo, el pre-registro completado y la dueña que revoca (401 desde ese instante, y la sesión abierta tampoco ve nada).
  - **Con el bot real** (`e2e/whatsapp.e2e.ts`, aparte porque llama a Anthropic): el bot en local, con un `.env` vacío para que nunca tome el token de WhatsApp de la PC, agenda con `npm run simulate` y la cita aparece en vivo con su punto. Corrió el 8-oct a las 20:00, ya con Haiku 5.5, y salió 7 de 7: un solo mensaje bastó para que el bot agendara en el CRM y la cita llegara en vivo a la agenda de recepción.
- **Lo que queda abierto:**
  - el bot sigue sacando de su config los servicios, los precios y el horario que le dice al paciente: tienen que cuadrar con el CRM (que los lea del CRM, después);
  - las citas del asistente no ocupan sillón hasta que recepción se lo pone: con más doctores que sillones, el CRM aún no lo cuenta;
  - emitir una llave desde la app (hoy, el script de YaContesto) y el límite de peticiones por llave;
  - el pre-registro de un teléfono de otro país entra bien, pero el formulario de recepción solo acepta teléfonos de México (lo abierto de 1.3);
  - decirle al paciente con qué doctor quedó.
