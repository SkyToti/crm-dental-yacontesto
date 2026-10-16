# 0016 · Los recordatorios y la confirmación: la cita confirmada, la frontera de mañana y el envío del bot

**Fecha:** 16-oct-2026 · **Estado:** vigente (Diego aprobó el plan de F2.3 el 16-oct «tal cual»: el primer nombre del paciente en el recordatorio, botones en la plantilla, no reenviar si Meta no contesta y los corridos a las 10:00 y a las 13:00; encargo CRM-F2.3)

## Contexto

- **El plan de la fase 2 (F2.3):**
  - la cita «confirmada», con quién y cuándo, visible en la agenda;
  - la puerta da las citas de mañana por confirmar y marca la confirmación;
  - la frontera del asistente crece: para mandar el recordatorio necesita el teléfono de quien tiene cita mañana;
  - en el bot: la plantilla de Meta, un cron por instancia, el «SÍ» o el «no puedo» como herramienta, y nunca a un chat en modo humano ni a una cita cancelada, sin duplicar si se reintenta.
- **Antes, dos defectos del bot** (`../AUDITORIA.md`):
  - el 🔴 de `src/reminders.ts:45`: nada lo disparaba, marcaba como enviado lo que había fallado, mandaba a chats en modo humano y daba la hora de CDMX en otras zonas;
  - el 🟢 de `src/messaging.ts:9`: elegía Twilio con solo ver el SID.
- **Datos:**
  - el caso G1 del informe de casos de uso (`../producto/informe-casos-de-uso.html`): lo que más reduce las inasistencias;
  - fuera de la ventana de 24 h desde el último mensaje del paciente, Meta solo deja mandar plantillas aprobadas;
  - un toque en un botón de una plantilla llega al webhook como `type: "button"`, con `button.text`, `button.payload` y `context.id`; el `from` de un mensaje es el mismo valor que se mandó como `input`, y el `wa_id` puede no ser el teléfono (la referencia de Meta, consultada el 16-oct);
  - los horarios de cron de Railway se leen en UTC, y si un corrido sigue vivo, se salta el siguiente (su documentación, 16-oct).

## Decisión

**D1 · La cita confirmada** (migración `20261016215309_confirmacion_y_recordatorio`):
- En `citas`: `confirmacion` (`confirmada` o `no_puede`), `confirmacion_en` y `confirmacion_origen` (`whatsapp`, `recepcion` o `doctor`). Van las tres o ninguna (una restricción).
- **Nadie las escribe directo:** la app solo escribe las columnas de `citas` que se le dan, y estas no.
- Las escribe `confirmar_cita(cita, versión, respuesta)`, en `privado` y con su envoltura en `public`:
  - la usan el dueño, el doctor, recepción y el asistente de la sucursal de la cita, con la sesión completa;
  - solo con una cita agendada que no ha empezado («no_se_puede» si no);
  - con la versión que vio quien confirma: si la movieron, contesta «cambio», porque el paciente confirmó otra hora;
  - **la hora y el origen los pone la base** según el puesto, como el origen de la cita.
- Corre con privilegios porque la regla por fila del asistente solo deja tocar citas dentro del horario, y una urgencia que el personal agendó fuera de horario también se confirma.
- **No sube la versión**, para no estorbarle a otra pantalla. Llega en vivo igual: Realtime publica `citas`, y la agenda aplica un cambio de la misma versión.

**D2 · El recordatorio apartado:**
- `citas.recordatorio_en` dice cuándo apartó la recepcionista de WhatsApp el recordatorio de esa cita.
- `recordatorio_de_cita(cita, versión, apartar)` es solo del asistente de esa sucursal:
  - apartar gana una vez (la segunda contesta «ya»);
  - una cita que no está agendada o ya empezó contesta «no_se_puede»;
  - soltar lo deja libre para el siguiente corrido.
- No sube la versión.

**D3 · Mover o cancelar borra las dos cosas** (`privado.olvidar_confirmacion`, un disparador):
- Aplica a otra hora, otra sucursal o al cancelar: el paciente confirmó otra cosa, y a la hora nueva le toca su recordatorio.
- Cambiarle el sillón o el doctor no las borra: el paciente va a la misma hora.

**D4 · La frontera del asistente crece** (decisión de Diego, 16-oct): `citas_por_recordar(empresa)`, solo para el asistente con la sesión completa.
- **Qué da:** las citas agendadas de **mañana** de su sucursal, sin recordatorio ni respuesta todavía, de pacientes con teléfono.
- **Del paciente, solo el teléfono y el primer nombre.** Las familias comparten teléfono, y sin el nombre a la mamá le llegaría «tu cita» por la del hijo.
- **Cuál es mañana lo decide la base**, en la hora de la sucursal; la operación de la puerta no recibe fecha. Con una llave robada salen los teléfonos de un día a la vez, nunca los de toda la agenda.
- **El asistente sigue sin leer `pacientes`:** `013_asistente` lo fija, y fija también la forma de lo que devuelve la función.

**D5 · La puerta** (`/api/asistente/v1/`; el contrato, estricto en `@crm/dominio/asistente`):
- `por-recordar {}` → `{ fecha, zona, citas: [{ id, version, inicio, fin, telefono, nombre }] }`. El contrato exige un nombre de una sola palabra, así que un apellido o la CURP se ponen en rojo.
- `recordatorio { cita, version, accion: "apartar" | "soltar" }` → `{ resultado }`.
- `confirmar { telefono, cita, version?, respuesta }` → `{ resultado }`. Solo acepta citas de ese teléfono, como `cancelar`; con una versión vieja contesta «cambio» sin tocar la base.
- `buscar`: cada cita trae además `confirmacion` y `recordatorio` (`CITA_BUSCADA`). `crear` y `mover` siguen con la cita de F2.2.

**D6 · La agenda:**
- **La ficha** dice lo que contestó el paciente, con quién y cuándo, en la hora de la sucursal («Confirmó por WhatsApp · mié 21, 10:12», «Avisó que no puede venir (lo anotó recepción)»). Si salió el recordatorio y no ha contestado, lo dice; si no hay nada, «Sin confirmar».
- **Recepción, el dueño y el doctor** anotan lo que el paciente dijo por teléfono: «Confirmó por teléfono» y «Avisó que no puede». No hay «Deshacer»: se cambia con el otro botón.
- **El bloque del día** lleva una palomita si confirmó y una tache si no puede, en el color de su texto (sin rojo: no es clínico). Su etiqueta lo dice en palabras.
- **La copia sin internet** revive esas fechas como fechas.
- **«Personal»** le dice al dueño lo que ve la llave desde F2.3: el teléfono y el primer nombre de quien tiene cita mañana.

**D7 · El bot** (`recepcionista-ia-whatsapp`; su `COMO-FUNCIONA.md` §2 y §5, y `PLANTILLA-RECORDATORIO.md`):
- **El envío:** `src/recordatorios.ts`, con `src/cron-recordatorios.ts` como punto de entrada.
  - Aparta antes de mandar y suelta si Meta dice que no.
  - Si Meta no contesta, no reenvía: queda 🚨 en el registro (decisión de Diego).
  - Nunca a un chat en modo humano vigente. Si la bandera venció, la apaga antes de escribir, porque si no el silencio volvía a correr.
  - La hora sale en la zona del config.
  - El texto que leyó el paciente entra a su conversación como mensaje `user` con prefijo, porque la conversación activa solo empieza en un mensaje del paciente. Se anota con el número al que se mandó.
- **La plantilla:** `recordatorio_de_cita`, de utilidad, en es_MX, con 4 variables (primer nombre, clínica, día y hora) y dos botones: «Sí, ahí estaré» y «No puedo ir». Solo sale por Meta; por Twilio no hay plantillas, así que el demo no manda ninguna.
- **El cron:** un segundo servicio de Railway por instancia, con `npm run recordatorios` a las `0 16,19 * * *` (UTC): las 10:00 y las 13:00 de CDMX.
- **La herramienta `confirmar_cita`**, solo con el CRM; con Google, las 6 herramientas son el mismo objeto de siempre.
  - Sin id, anota en la cita cuyo recordatorio espera respuesta; si hay dos, pregunta cuál.
  - «No puede» no mueve ni cancela: el modelo ofrece hacerlo y lo hace solo con el sí del paciente.
  - `buscar_mis_citas` dice si el recordatorio de cada cita espera respuesta.
- **El candado de «decir ≠ hacer»** cuenta `confirmar_cita` como respaldo. Con Google, contestarle al recordatorio que la cita «queda confirmada» no lo dispara.
- **Un toque en un botón** se lee como el texto del botón; antes el bot habría contestado «solo leo texto».

## Consecuencias

- **Pruebas, escritas antes y vistas fallar:**
  - pgTAP: `013_asistente` (de 50 a 62) y `026_confirmacion_y_recordatorio` (41); `002_guardas` con las 7 funciones en sus listas;
  - del dominio, 6; de la puerta, 8 (46 en total); de la agenda, 3;
  - del bot, 54 (523 en total; antes de F2.3, 469).
- **Rotas a propósito:**
  - la migración, de 14 formas, todas en rojo;
  - la puerta, de 6: la versión fija en 1 no la vio nadie, porque todas las citas falsas nacían en versión 1; la prueba usa ahora otra y se pone roja;
  - el bot, de 11, todas en rojo.
- **En la nube:**
  - la migración, idéntica a su archivo (md5 `7ca2b6bc…`);
  - el Asesor, sin avisos del esquema (solo el de Auth de siempre);
  - las guardas de 002, vacías;
  - los tipos, regenerados;
  - `esquema.ts`, igual: 770 de 770.
- **De punta a punta:**
  - `e2e:asistente` (67 de 67): `por-recordar` trae justo las citas de mañana en Norte que dice la base.
  - Con el bot real, `e2e:whatsapp` (25 de 25): el cron mandó la plantilla una sola vez a cada paciente de mañana (12, al Meta falso), un segundo corrido no mandó nada, el toque en «Sí, ahí estaré» quedó confirmado por WhatsApp y la agenda de recepción lo vio en vivo.
  - La cadena `e2e`, 378 de 378.
  - El recorrido de la agenda y de la ficha, 28 de 28 en los 4 tamaños; el contraste, dentro de la meta (el más bajo 5.92:1).
- **Lo que se acepta:**
  - el cron y el servidor del bot son procesos distintos: si el paciente escribe justo mientras sale su recordatorio, uno de los dos puede pisar el historial del otro (se vuelve a leer justo antes de escribir; la ventana es de milisegundos y lo peor es que el recordatorio no quede en la conversación);
  - si Meta no contesta, ese paciente se queda sin recordatorio: una persona lo ve en el registro;
  - con Google no hay dónde anotar la confirmación;
  - un número sin WhatsApp falla en los dos corridos del día y ahí para.
- **Lo que queda abierto:**
  - **la prueba con Meta de verdad (D7 del plan de la fase 2)**: hasta que pase con un número real, los recordatorios no se mencionan en ventas (regla 2);
  - que Meta la clasifique como utilidad (supuesto) y su precio por mensaje en México (por confirmar);
  - que el dueño vea cuántas citas se confirmaron (F2.5, el tablero);
  - la marca en la Semana y el Mes (hoy solo el Día y la ficha);
  - que la recepcionista se entere cuando un paciente avisa que no puede (hoy, en la agenda, al mirarla).
