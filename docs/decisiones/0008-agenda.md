# 0008 · La agenda de verdad: los choques en la base, los horarios, la versión y el tiempo real

**Fecha:** 8-oct-2026 · **Estado:** vigente (Diego aprobó el plan de la subfase 1.4 y sus dos decisiones)

## Contexto

- **El plan pedía** portar la agenda del prototipo (Día, Semana y Mes; arrastrar con la sombra, el choque en ámbar antes de soltar y Deshacer) a datos reales, y que reemplazara a «Hoy».
  - Crear, mover, cancelar y cambiar de estado, por funciones de la base con los permisos de quien llama.
  - El choque lo deciden las restricciones de exclusión: si dos personas van por el mismo hueco en el mismo segundo, gana una y la otra ve el ámbar con la cita contra la que chocó.
  - Solo se ofrece lo abierto de cada doctor en cada sucursal.
  - Tiempo real con Supabase Realtime, que respeta las reglas por fila.
- **La base ya traía desde 1.1** las restricciones de exclusión por doctor y por sillón, sobre las citas vivas (agendada, en sillón y atendida).
- **Datos medidos el 8-oct, en la nube:**
  - **Un paciente estaba en dos citas a la vez** en la semilla: 1 caso de 282 citas vivas (el 7-oct, 12:30 a 13:00 en Centro, con dos doctores). Era azar del generador.
  - **Los 20 avisos de llaves foráneas sin índice:** 5 de la agenda y 15 del expediente. Con un año de citas (14,551, metidas y deshechas en una transacción), ninguna consulta de la agenda pasa por esas llaves. PostgreSQL solo las revisa al borrar un doctor, un sillón, un servicio o una sucursal, y aquí eso pasa solo al borrar una empresa entera. Cuesta unos 3 ms por fila borrada (recorre la tabla). La de `horarios_doctor` ya la cubre el índice de su restricción de exclusión.
  - **Con las reglas por fila, la consulta del día no usaba el índice de la agenda:** recorría la tabla entera (12.7 ms con 14.5 mil citas, y crece con la historia). El operador de rangos `&&` no es *leakproof* (`range_overlaps` y `lower(anyrange)` no lo son; `timestamptz_ge` y `uuid_eq` sí), y PostgreSQL no deja que un filtro así entre al índice antes de aplicar la regla por fila.
  - **Realtime y el segundo factor:** supabase-js le da el token a Realtime al entrar y al renovarlo, pero no al pasar el segundo factor. Un canal suscrito con el token aal1 recibe 0 cambios (las reglas por fila exigen la sesión completa), y darle después el token aal2 con `setAuth` no lo arregla: Realtime se queda con las credenciales con que se suscribió el canal. Aun así, Realtime confirma la suscripción («Subscribed to PostgreSQL»).
- **Diego decidió, el 8-oct:**
  1. **Un paciente no puede tener dos citas empalmadas:** lo decide la base, como el doctor y el sillón.
  2. **Fuera del horario del doctor:** la agenda solo ofrece lo abierto, y arrastrar nunca saca una cita del horario. Dueño, doctor y recepción pueden agendar fuera de horario desde la cita nueva, marcándolo. El asistente de WhatsApp, nunca.

## Decisión

**La base (migración `20261008065933_agenda.sql`):**
- **La tercera restricción de exclusión:** `citas_sin_choque_de_paciente`, por paciente y rango, sobre las citas vivas.
  - El generador de la semilla toma al siguiente paciente libre, sin otra llamada al azar: solo cambia la cita que se empalmaba. En la nube se corrigió esa misma fila, sin recargar la semilla (así no se perdieron la cuenta de dueño de Diego ni los pacientes de 1.3).
- **`inicio`, una columna calculada (`lower(rango)`) con su índice `(sucursal_id, inicio)`.** La agenda pide las citas por `inicio`, que sí entra al índice con las reglas por fila: medido, el recorrido pasa de unos 6 ms a menos de 1 ms con 14.5 mil citas, y deja de crecer con la historia.
  - Ninguna cita dura más de 12 h (lo dice su restricción), así que «las citas de un día» son las que empiezan desde 12 h antes de su medianoche hasta la siguiente.
  - El índice de rangos (`citas_sucursal_rango_idx`) ya no lo usaba ninguna consulta con sesión: se quitó.
- **La versión de cada cita:** nace en 1 y la sube la base (`privado.sellar_cita`) solo si algo cambió de verdad. Nadie la escribe.
- **`privado.en_horario(doctor, sucursal, rango)`:** la cita cabe entera en un horario del doctor, en esa sucursal, el día de la semana en que empieza, todo en la hora de la sucursal. Puede terminar justo al cerrar; si pasa de medianoche, no cabe.
  - **La usa la regla por fila del asistente:** al agendar y al mover, solo dentro del horario (cancelar, sí). Es lo único que cambió de la matriz (0005).
  - La pantalla tiene la misma regla en `@crm/dominio/agenda`, y `packages/db/pruebas/agenda.test.ts` las compara en 17,280 casos (cuatro sucursales, tres zonas, el cambio de hora de Tijuana y lo que cruza la medianoche).
- **Tres funciones con los permisos de quien llama (`SECURITY INVOKER`):** `public.agendar_cita`, `public.mover_cita` y `public.cambiar_estado_cita`.
  - Contestan un renglón: `listo` (con la versión nueva), `fuera_de_horario`, `cambio` (otra pantalla la cambió: con la versión de ahora) o `choque` (con qué chocó, `doctor`, `sillon` o `paciente`, y la cita, si quien llama la ve).
  - **No truenan por un choque:** atrapan la violación de exclusión y buscan la cita contra la que chocó. Si dos personas van por el mismo hueco a la vez, la restricción hace esperar a la segunda hasta que la primera termina, y la segunda recibe el choque con la cita de la primera.
  - Si quien llama no puede (no trabaja en esa sucursal, no ve la cita, o es el asistente con una cita que ya está en el sillón), truenan con 42501.
  - Las reglas que no pueden fallar siguen en la base (las restricciones y las reglas por fila). Las funciones agregan el choque con su cita, la versión, el horario con su marca para el personal y la respuesta de un jalón.
- **Las citas entran a la publicación de Realtime (`supabase_realtime`), y son lo único que viaja en vivo.** `002_guardas` revisa la lista exacta de tablas de la publicación.
  - Realtime revisa cada cambio con el token completo de quien escucha (`realtime.apply_rls`, verificado en la nube): cada pantalla recibe lo que sus reglas por fila le dejan ver, y sin la sesión completa, nada.
  - **Los borrados no pasan por las reglas** (Realtime manda solo el id). En la app nadie borra citas; solo la limpieza de las pruebas, con la llave secreta.

**La pantalla (`apps/web/src/agenda/`):**
- **La agenda reemplaza a «Hoy»:** es lo primero que se ve al entrar, en el Día de hoy.
  - **Día:** los sillones por hora; lo que no atiende nadie (o el doctor del filtro) va apagado, con trama, y no se agenda ahí sin marcar «fuera de horario». Si alguna cita no tiene sillón (las del asistente, en 1.5), va en el carril «Sin sillón».
  - **Semana:** dónde está cada doctor cada día, con sus horas y cuántas citas tiene. Quien no es dueño ve los horarios de sus sucursales, y la nota lo dice.
  - **Mes:** cuánto se llena cada día, por sillón, sobre lo que atiende la sucursal ese día; un día sin horarios dice «cerrado».
- **Del prototipo:**
  - arrastrar con la sombra, que se pone en ámbar antes de soltar si chocaría;
  - mover con el teclado;
  - las teclas D, S y M;
  - el filtro único por doctor (`.agenda-doctor`), con sus horas de ese día; el doctor que entra lo trae puesto;
  - el aviso con «Deshacer». Deshacer una cita nueva la cancela (nadie borra citas); deshacer un movimiento o un estado lo regresa, con la versión, así que no deshace lo que hizo otra persona.
- **La cita nueva:** el paciente se busca con la búsqueda de 1.3, o se da de alta ahí mismo con el formulario de 1.3. Solo se ofrecen los doctores que atienden a esa hora.
- **Desde la ficha del paciente:** «Agendar cita» regresa a la agenda en modo «agendando a…», y el hueco que se toque ya lo trae.
- **En vivo:**
  - **El token de Realtime se fija antes de suscribirse:** `useSesion` se lo da en cada aviso de Supabase Auth, también al pasar el segundo factor, y `escucharCitas` lo vuelve a fijar justo antes de suscribirse.
  - **«En vivo» se dice cuando Postgres confirma la suscripción.** Si el canal se cae y vuelve, se vuelve a leer todo.
  - Lo que llega se aplica con su versión: el eco de un cambio propio no regresa una versión vieja.
- **La hora es la de la sucursal** aunque la computadora esté en otra zona: la prueba de punta a punta pone a la dueña en UTC y ve las mismas horas.

**Los avisos de llaves foráneas sin índice:** los 5 de la agenda se quedan sin índice. Cada uno sería una escritura más en cada cita que se crea o se mueve, para acelerar el borrado de una empresa entera. Se revisan otra vez cuando haya muchas clínicas en la misma base, o si algún día se borra un doctor, un sillón o un servicio sin borrar la empresa. Los 15 del expediente se revisan en 1.6, con las consultas reales del expediente.

## Consecuencias

- **Pruebas:**
  - **pgTAP:** `012_agenda` (50 aserciones), y cambios en `002_guardas` (las 5 funciones nuevas y la publicación), `004` (el asistente y el horario), `005` (el choque por paciente) y `007` (la bitácora anota también `inicio` y `version` al mover).
  - La migración se rompió de 18 maneras y cada vez se puso roja alguna prueba. Dos huecos de las pruebas salieron así y se taparon: una prueba la corría alguien que no veía los horarios de la otra sucursal, y otra no distinguía una versión vieja de un lugar fuera de horario.
  - **Vitest:** `@crm/dominio/agenda` (empalmes, choques, calendario, horarios, ocupación) y la lógica de la pantalla (`apps/web/src/agenda/agenda.test.ts`). Se rompieron de 13 y de 9 maneras, y siempre se puso roja alguna.
  - **La de punta a punta** (`apps/web/e2e/agenda.e2e.ts`), contra la nube:
    - 20 rondas de dos sesiones por el mismo hueco, con las dos peticiones en vuelo a la vez en las 20;
    - lo de la pantalla, cotejado contra la base;
    - el tiempo real medido;
    - las medidas en 1280, 1194 y 390;
    - 0 citas vivas empalmadas en toda la empresa.
- **Lo que queda abierto:**
  - mover una cita a otra sucursal, cambiarle el doctor desde la ficha y mover en el teléfono;
  - abrir horario por fecha (el sábado de una campaña) sin cambiar el de la semana;
  - el motivo de una cancelación;
  - con muchas clínicas, Broadcast en vez de Postgres Changes (Supabase lo recomienda a escala: cada cambio cuesta una lectura por cada pantalla suscrita, en un solo hilo);
  - el JS principal pasó de 634 a 685 kB (sigue para 1.7).
