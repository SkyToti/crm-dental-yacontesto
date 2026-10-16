# 0015 · El bot lee al CRM: el catálogo, el horario y el doctor de la cita

**Fecha:** 16-oct-2026 · **Estado:** vigente (Diego aprobó el plan de F2.2 el 16-oct «tal cual», con la copia de 24 h; encargo CRM-F2.2)

## Contexto

- **Con F2.1 la clínica cambia sus precios y sus horarios en «Clínica»**, pero la recepcionista de WhatsApp seguía diciendo los de su config (lo abierto de 0009 y de 0014). Cambiar el config del bot es commit, push y el redespliegue de todas las instancias (`../CLAUDE.md` §4).
- **Lo abierto de 1.5:** decirle al paciente con qué doctor quedó su cita.
- **Dato:** el asistente ya leía, con su regla por fila, el catálogo de su empresa con su precio y su duración, los doctores con su nombre, y los horarios y lo de por fecha de su sucursal (la matriz 0005 y `003_lecturas_por_puesto`). La puerta solo tenía que dejar ver una parte de eso.

## Decisión

**D1 · La puerta da `clinica`** (`POST /api/asistente/v1/clinica`, como las otras seis): recibe `{ desde, dias }` (de 1 a 60; 30 por omisión, los de la tabla de días del bot) y contesta:
- `servicios`: los activos, por nombre, con `duracion_min` y `precio` como texto exacto (`precio::text`, «650.00»: el `numeric` no pasa por un número de JavaScript);
- `semana`: lo abierto de la sucursal cada día (1 = lunes … 7 = domingo), la unión de los turnos de sus doctores activos, en «HH:MM» de la sucursal («24:00» si cierra a medianoche);
- `fechas`: los días de la ventana en que lo abierto no es el de la semana, con la regla de `ocupados` (`bloquesDeLaFecha`): un festivo sale cerrado, una apertura con su horario, y las vacaciones de un doctor solo si cambian lo abierto;
- `zona`.
- **No da** los motivos de los cierres (ahí el dueño escribe lo que quiera, como «vacaciones de la Dra. …»), la lista de doctores (el bot no puede elegir doctor: decirlos sería prometer lo que no hace), ids ni nada de pacientes.

**D2 · La cita trae `doctor`:** `crear`, `mover` y `buscar` devuelven el nombre de la ficha del doctor («Dr. Andrés Solís Mora»), o null. El de `buscar` se lee de `citas` (su doctor) y de `doctores` con la regla del asistente, también el de uno que ya no está activo: `citas_del_telefono` no cambia.

**D3 · Lo que contesta se describe en Zod, estricto** (`RESPUESTA_CLINICA` y `CITA_DEL_ASISTENTE`, en `@crm/dominio/asistente`): las pruebas pasan cada respuesta por él, y un campo de más (un motivo, un nombre) se pone en rojo. Es aditivo: lo que ya existía en v1 no cambia, y un bot de antes ignora `doctor`.

**D4 · La frontera de la llave no cambia, y no hay migración.** `013_asistente` fija ahora el precio, la duración y el nombre del doctor (de 48 a 50 aserciones): si D6 del plan de la fase 2 (quién ve los precios) los cierra, se pone en rojo y se decide a propósito.

**D5 · El bot** (`recepcionista-ia-whatsapp`; su `COMO-FUNCIONA.md` §2): la agenda gana `configDelTurno`, el config con que se contesta un mensaje.
- Google (sin `CRM_URL` y `CRM_LLAVE`): el mismo objeto. Nada cambia.
- El CRM: pide `clinica` una vez por mensaje del paciente (el system no cambia entre vueltas) y toma de ahí los servicios con su precio en pesos («$1,250.50 MXN») y su duración, y el horario en renglones («lunes a viernes: 9:00 - 18:00», «viernes 20 de noviembre: cerrado»). La `nota` del config se queda para el servicio que se llame igual: es una instrucción para el bot, no un dato del catálogo. El prompt, la revisión del servicio al agendar y la duración al reagendar usan ese catálogo sin cambiar su código.

**D6 · Si el CRM no contesta** (5 s) **o contesta algo que no cumple el contrato** (decisión de Diego, 16-oct): la última copia buena de ese proceso, de hasta 24 h. Sin copia, el prompt dice que no tiene a la mano los servicios, los precios ni el horario y que el equipo los confirma: sin cifras, y **nunca los del config**, que pueden ser viejos. Agendar sigue como en 0009 (no confirma nada; el equipo le confirmará); sin catálogo, el servicio lo liga el CRM por nombre.

**D7 · El doctor se nombra en el resultado de la herramienta, no en el prompt:** `agendar_cita` y `reagendar_cita` le dicen al modelo con quién quedó la cita y que se lo confirme; `buscar_mis_citas` dice el doctor de cada una. Con Google no cambia ni una línea.

## Consecuencias

- **Pruebas, escritas antes y vistas fallar:** del dominio, la semana, los días distintos y el contrato (10); de la puerta, `clinica` y el doctor (13; 38 en total); `013_asistente` (+2); del bot, 24 (469 en total). Rotas a propósito: la puerta y el dominio de 15 formas (la que no se puso roja era el Supabase falso, que filtraba siempre los servicios archivados: ahora filtra solo si se le pide, como la base); los dos permisos de la base, y el bot de 21. Cada rotura puso algo en rojo.
- **Sin el CRM, nada cambia:** el prompt del demo (11,996 caracteres) y el de Clínica A, y los textos de `buscar_mis_citas` y `reagendar_cita`, salieron idénticos, comparados carácter por carácter contra los de antes.
- **De punta a punta:** `e2e:asistente` 53 de 53 (`clinica` es lo que dice la base, con un cierre y una apertura de prueba que se quitan enseguida, y el doctor de cada cita); `e2e:whatsapp` 11 de 11 con el bot real: su config decía la limpieza a $555 y el bot dijo $600 (el CRM); la dueña la cambió a $683 en «Clínica» y otro paciente oyó $683 sin reiniciar el bot; la confirmación nombró al «Dr. Andrés Solís Mora». La cadena `e2e`, 363 de 363.
- **«Clínica» decía que había que avisarle a YaContesto** al cambiar un precio (texto de F2.1): ahora dice que la recepcionista de WhatsApp lo dice desde el siguiente mensaje, y `e2e:clinica` lo revisa (57 de 57).
- **`@crm/dominio/asistente` importa a sus hermanos con `.ts`**, como `plantilla.ts`: `e2e:asistente` lo usa en Node sin empaquetar.
- **Lo que se acepta:**
  - las preguntas frecuentes y la política del config siguen siendo del config: si traen precios, esos no se actualizan (en una clínica con CRM, sin precios ahí);
  - un pedido más por mensaje (supuesto: unos 230 ms, la mediana de la puerta medida en 1.5);
  - con el CRM caído, cada mensaje espera hasta 5 s antes de usar la copia;
  - la ubicación sigue saliendo del config: el domicilio de la sucursal del CRM no se usa todavía.
- **Lo que queda abierto:**
  - el domicilio de la sucursal desde el CRM;
  - que el paciente pida un doctor;
  - que alguien se entere cuando el bot usa la copia o no tiene catálogo (hoy, solo el registro: `🔴 [CRM] clinica`).
