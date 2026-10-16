# 0014 · La clínica se configura sola: «Clínica», los días cerrados y abiertos por fecha, el motivo de una cancelación y el aviso arriba en el teléfono

**Fecha:** 16-oct-2026 · **Estado:** vigente (Diego aprobó el plan de F2.1 el 16-oct, con las cuatro decisiones de abajo marcadas como suyas; encargo CRM-F2.1)

## Contexto

- **La app no escribía en sucursales, horarios, servicios ni sillones** (`docs/PLAN-FASE-2.md`, «De dónde parte»): la base ya se lo dejaba al dueño (la matriz 0005), pero faltaba la pantalla. Una clínica nueva no podía cambiar un precio, un horario ni un sillón sin llamar a YaContesto.
- **Lo abierto de 1.4:** cerrar o abrir un horario por fecha (un festivo, unas vacaciones, el sábado de una campaña) sin tocar el de la semana, y el motivo de una cancelación.
- **Lo abierto de 0010:** el domicilio de la sucursal, que pide el lugar del consentimiento (9.6.9.9 de la NOM-013).
- **Lo abierto de 0013:** que el dueño cambie el enlace de su aviso de privacidad.
- **D1 del plan de la fase 2** (Diego, 15-oct): en el teléfono el aviso va arriba; abajo tapaba los botones de la hoja abierta.

## Decisión

**D1 · Lo de por fecha son dos tablas de cada sucursal, y la regla vive en la base.**
- `dias_cerrados`: la sucursal, el doctor (vacío = toda la sucursal), desde y hasta (fechas de la sucursal, incluidas) y un motivo opcional. `dias_abiertos`: la sucursal, el doctor, una fecha, a qué hora abre y cierra, y el motivo. Un doctor no tiene dos aperturas empalmadas el mismo día, ni en dos sucursales (una restricción de exclusión).
- **La regla** (`privado.en_horario`, reescrita con la misma firma): un día vale el horario de la semana del doctor si ni su sucursal ni él cerraron esa fecha, y además sus aperturas de esa fecha. Lo cerrado le gana a la semana; lo abierto por fecha le gana a lo cerrado. `agendar_cita`, `mover_cita` y la regla por fila del asistente la heredan sin cambiar.
- **Los permisos, como `horarios_doctor`:** las leen los de cada sucursal (el asistente también: `en_horario` corre con los permisos de quien llama, y sin leerlas el asistente agendaría en un día cerrado: lo prueba una rotura); las da de alta, cambia y quita el dueño. La bitácora lo anota todo, también lo que se quita.
- **`@crm/dominio/agenda` tiene la misma regla** (`horariosDeLaFecha`, `bloquesDeLaFecha`, `cierreDe`), y `pruebas/agenda.test.ts` las compara en los mismos 17,280 casos de 1.4 con cierres y aperturas en esas fechas: el festivo con urgencias, las vacaciones de un doctor con el otro abierto, una apertura en un día sin horario, otra que cierra a medianoche, el día del cambio de hora de Tijuana cerrado y abierto desde la hora que se repite, y un cierre de varios días que cruza el de marzo.
- **La puerta del asistente** lee lo de su sucursal: `ocupados` no da nada abierto en un día cerrado, `siguiente-dia` se lo salta y `crear` y `mover` contestan `fuera_de_horario`. Sin cambiar el bot ni el contrato v1.

**D2 · «Clínica», solo para el dueño, con seis pestañas** (`apps/web/src/configuracion/`): Sucursales (nombre, domicilio y zona), Horarios (la semana de cada doctor, con turnos partidos), Días cerrados y abiertos, Servicios (duración y precio), Sillones y Aviso de privacidad. Cada formulario se revisa con `@crm/dominio/clinica` (Zod), con las reglas de la plantilla de Excel y de la base, y dice todo lo que falta por campo. Cada cambio deja su aviso, con «Deshacer» donde se puede, y la agenda vuelve a leer sus horarios.
- **Las cuatro que decidí yo y que Diego aprobó con el plan:**
  1. la zona horaria se elige al dar de alta la sucursal y después solo se ve: cambiarla movería a la vista las citas ya agendadas y los horarios; si hace falta, la cambia YaContesto;
  2. una sucursal no se archiva todavía (no tiene `activo`, y archivarla pide reglas para sus citas y la llave del bot);
  3. se puede cerrar un día con citas: la pantalla dice cuántas hay, y no se cancelan solas;
  4. el motivo de una cancelación es opcional.
- **El nombre de una sucursal no se repite en su empresa** (sin importar mayúsculas ni espacios): es lo que se elige al entrar y lo que dice el bot.
- **La agenda** dice «cerrado» con su motivo en el Día, la Semana y el Mes, y quién no viene; la cita nueva muestra el precio de cada servicio y el cierre. Los horarios se vuelven a leer al volver a la pestaña, cuando el dueño cambia algo en «Clínica» y cuando la base contesta «fuera de horario». No viaja en vivo (supuesto: a la piloto no le hace falta).

**D3 · El motivo de una cancelación es `citas.motivo_cancelacion`**, solo en una cita cancelada (una restricción). `cambiar_estado_cita(…, p_motivo default null)` lo guarda al cancelar (uno en blanco cuenta como ninguno) y lo borra al reactivar; cambiarlo sube la versión. En la ficha, «Cancelar la cita» pregunta el motivo (de un toque, «Otro…» o ninguno), y la ficha de una cancelada lo dice. La recepcionista de WhatsApp cancela con «El paciente la canceló por WhatsApp».

**D4 · El dueño cambia `empresas.aviso_de_privacidad`, sin quitarlo:** una regla por fila de cambio solo para el dueño de esa empresa (que pide el aviso no vacío) y el permiso de esa columna nada más, ni el nombre ni el sello de la demostración.

**D5 · En el teléfono el aviso va arriba** (D1 del plan): en la agenda, arriba de la hoja abierta (que empieza en el 12 % del alto); en una pantalla completa, en el renglón de «Regresar», a su derecha. Conserva «Deshacer».

## Consecuencias

- **Pruebas, escritas antes y vistas fallar:** pgTAP `023_por_fecha` (54), `024_motivo_de_cancelacion` (21) y `025_sucursales` (13), y `020_aviso_de_privacidad` con el permiso del dueño (de 20 a 30); `009_doble_factor` cuenta 17 tablas. Del dominio, lo de por fecha en la agenda (4) y en el asistente (3), y los formularios de «Clínica» (13). De la puerta, el día cerrado, la apertura y el motivo (3). De la app, la copia sin internet de antes de F2.1 y «Cambiar lugar» con lo de por fecha. La comparación con el dominio vio 194 diferencias antes y ninguna después.
- **Rota a propósito de 8 formas**, y cada una puso algo en rojo: `en_horario` sin los cierres, la apertura que no le gana al cierre, el asistente que no lee los cierres, la regla del aviso abierta a todos, el aviso que se puede quitar, el motivo sin su restricción, el motivo que no se borra al reactivar y el nombre de sucursal que se repite.
- **`e2e:clinica`** (en la cadena `e2e`, antes de `e2e:piloto`): la dueña cierra un viernes y ni la agenda, ni la cita nueva, ni la puerta lo ofrecen; le abre el viernes a una doctora y solo eso se ofrece; cambia un precio y la cita nueva lo muestra; recepción y la doctora no ven «Clínica»; recepción cancela con motivo y, en 390 con la hoja abierta, el aviso no tapa nada.
- **La bitácora lo dice en palabras:** «Cerró Norte el viernes 20 de noviembre: Día festivo», «Cerró Norte para la Dra. Ruiz del lunes 21 al jueves 24 de diciembre», «Abrió Norte para la Dra. Ruiz el sábado 21 de noviembre, de 10:00 a 12:00», «Cambió el precio de Limpieza: de $600.00 a $650.00», «Cambió el enlace del aviso de privacidad» y «Canceló la cita de … (cita de las 10:00): el paciente avisó que no viene»; lo de por fecha va en el tema «Equipo».
- **El lugar de un consentimiento nuevo** propone la sucursal con su domicilio, si el dueño ya lo puso (lo abierto de 0010); quien lo llena lo puede cambiar.
- **La revisión de 1.7** (`apps/web/scripts/pantallas.ts`) crece de 20 a 27 pantallas: las seis pestañas de «Clínica» y la pregunta del motivo al cancelar.
- **Lo que encontraron las capturas, y se arregló:** en 390 la cita nueva se salía por la derecha (un `<select>` mide su opción más larga, y los servicios empezaron a llevar su precio: la hoja llegaba a 396 de 390 px). Su medida en `e2e:clinica` se vio en rojo con el arreglo quitado, y fue lo único en rojo de las 56; «Miércoles» se partía a media palabra en Horarios, en 390 y, en el recorrido de las 27 pantallas, también en el iPad vertical (la lista va al lado del formulario: ahora el día va a su ancho y sus turnos bajan a dos renglones si no caben); el día cerrado sin aperturas lo decía dos veces; dos textos de «Clínica» se leían al revés («Sin domicilio: el consentimiento lo propone como lugar», y «Toda la sucursal» con todas las sucursales elegidas); y los días abiertos decían «Abre Dra. Ferrer en Norte» (ahora, como la bitácora: «Abre Norte para la Dra. Ferrer»). Ninguna medida ve una palabra partida, porque no se sale de nada: lo vieron las capturas (una medida para eso queda en H2).
- **Lo que se acepta:**
  - otra pantalla abierta ve un cambio de «Clínica» al volver a la pestaña o cuando la base le contesta «fuera de horario», no al instante;
  - en la PC, un día cerrado sin aperturas no tiene rejilla (como un día sin horario): una urgencia ese día se agenda abriendo el día en «Clínica» o desde el teléfono, marcándola fuera de horario;
  - la recepcionista de WhatsApp todavía dice los precios de su configuración (F2.2).
- **Lo que queda abierto:**
  - que el bot lea del CRM los servicios, los precios y el horario (F2.2);
  - archivar una sucursal;
  - el domicilio en la plantilla de Excel (hoy se pone en «Clínica»), y en la hoja impresa del consentimiento, que hoy lo lleva solo si quien lo llenó lo dejó en el lugar;
  - que lo de «Clínica» viaje en vivo a las otras pantallas.
