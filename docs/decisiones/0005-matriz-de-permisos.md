# 0005 · La matriz de permisos: quién ve y quién cambia qué

**Fecha:** 7-oct-2026 · **Estado:** vigente (la aprobó Diego antes de escribir la subfase 1.1; el alta de personal entró en 1.2, también aprobada por él; desde F2.1, el aviso de privacidad del dueño y los días cerrados y abiertos, con el plan de F2.1 que aprobó Diego el 16-oct: `docs/decisiones/0014`; desde F2.4, el dinero, con D6 de Diego del 16-oct, la opción A: `docs/decisiones/0017`)

## Contexto

- **El encargo de la subfase 1.1 fijó los puestos:**
  - el dueño, todo;
  - el doctor, la agenda y los expedientes;
  - recepción, la agenda y el contacto, sin notas;
  - el asistente de WhatsApp, solo la agenda.
- **Faltaba bajarlo a tablas y acciones** antes de escribir las reglas por fila.
- **Dato de la nube (7-oct, `pg_default_acl` del proyecto `CRM-DENTAL`):**
  - un esquema nuevo no le da permisos a nadie;
  - cada tabla nueva de `public` le da todo a `service_role`, también borrar y vaciar.

## Decisión

**Cómo leer las tablas:**
- **L** lee · **A** da de alta · **C** cambia · **—** nada.
- **(E)**: toda su empresa. **(S)**: solo las sucursales donde trabaja (el dueño, todas).

**Agenda, pacientes y bitácora** (en `public`, con reglas por fila):

| Tabla | Dueño | Doctor | Recepción | Asistente (WhatsApp) |
|---|---|---|---|---|
| empresas | L, y C solo del aviso de privacidad, sin quitarlo (F2.1) | L | L | L |
| sucursales | L A C (E) | L (E) | L (E) | L (E) |
| miembros | L, y A solo de doctores y recepción (E) | solo su renglón | solo su renglón | solo su renglón |
| miembro_sucursales | L A, quita (E) | los suyos | los suyos | los suyos |
| doctores | L A C (E) | L (E) | L (E) | L (E) |
| sillones | L A C (S) | L (S) | L (S) | L (S) |
| horarios_doctor | L A C, quita (S) | L (S) | L (S) | L (S) |
| dias_cerrados, dias_abiertos (F2.1) | L A C, quita (S) | L (S) | L (S) | L (S): los necesita para no ofrecer un día cerrado |
| servicios | L A C (E) | L (E) | L (E) | L (E) |
| pacientes | L A C (E) | L A C (E) | L A C (E) | — |
| citas | L A C (S) | L A C (S) | L A C (S) | L A C (S): agenda, mueve y cancela, solo dentro del horario del doctor (desde 1.4); no puede marcar «en sillón», «atendida» ni «no llegó» |
| bitácora | L (E) | — | — | — |
| consultas | L (E) | — | — | — |

**El dinero** (F2.4, D6; en `public`, con reglas por fila de lectura; nadie de la API escribe, ni la llave secreta: solo las funciones, `docs/decisiones/0017`):

| | Dueño | Doctor | Recepción | Asistente |
|---|---|---|---|---|
| presupuestos, partidas, presupuesto_firmas y pagos | L (E) | L (E) | L (E) | — |
| cortes (la caja) | L (S) | — | L (S) | — |
| armar un presupuesto y dar descuento (`guardar_presupuesto`) | sí | sí, en sus sucursales | no | no |
| registrar que el paciente lo acepta, con su firma (`aceptar_presupuesto`) | sí | sí | sí | no |
| descartar uno propuesto / cancelar uno aceptado (`cancelar_presupuesto`) | los dos, el aceptado con su motivo | el propuesto, en sus sucursales | no | no |
| cobrar (`registrar_pago`) | sí | no | sí, en sus sucursales | no |
| cancelar un cobro, con su motivo, mientras su corte siga abierto (`cancelar_pago`) | sí | no | sí, en sus sucursales | no |
| cerrar el corte (`cerrar_corte`) | sí | no | sí, en sus sucursales | no |

**Expediente** (esquema `clinico`; la API no lo ve y solo se entra por funciones de `privado`):

| | Dueño | Doctor | Recepción | Asistente |
|---|---|---|---|---|
| historia clínica, odontograma, consentimientos | L* | L* | — | — |
| notas | L* (las cerradas y sus borradores); escribe solo si es doctor | L*, escribe, cierra, adenda | — | — |

\* Cada lectura deja un renglón en `consultas`.

**Las cinco decisiones de esta matriz** (Diego las aprobó tal como venían recomendadas):

1. **Los pacientes y el expediente son de la empresa; las citas, los sillones y los horarios, de cada sucursal.** Un paciente puede ir a cualquier sucursal.
2. **El dueño lee todo, pero solo escribe en el expediente si también está dado de alta como doctor, con su cédula** (`doctores.usuario_id`). Así cada nota queda ligada a un profesional.
3. **El asistente no lee la lista de pacientes.**
   - En sus citas ve el id del paciente, no el nombre.
   - En la subfase 1.5, buscar por teléfono y el pre-registro van por funciones que devuelven solo lo necesario.
   - Así, aunque alguien le meta instrucciones al bot, no puede sacar la lista.
4. **`miembros`: el dueño ve a todos y los demás solo su propio renglón.** En 1.0, todos veían a todos.
5. **Un borrador de nota solo lo ve su autor** hasta que la cierra, ni siquiera el dueño.

**Reglas que van con la matriz:**
- **Todo pide la sesión completa** (subfase 1.2, `docs/decisiones/0006`): el segundo factor (`aal2`) y sin la contraseña temporal. Sin ella, cada puesto ve 0 filas en cada tabla y no abre el expediente.
- **El alta de personal** es `public.alta_de_personal`, que corre con los permisos del dueño: su renglón en `miembros` (con su nombre), sus sucursales y, si es doctor, su ficha. A otro dueño y al asistente de WhatsApp los da de alta YaContesto con la llave secreta.
- **Buscar pacientes y avisar de duplicados** (subfase 1.3, `docs/decisiones/0007`): `public.buscar_pacientes` y `public.posibles_duplicados` corren con los permisos de quien llama, así que no cambian la matriz. El asistente no encuentra a nadie, ni buscando por teléfono.
  - **La ficha de un paciente muestra las citas de las sucursales que ve quien la abre**: las citas son de cada sucursal. La dueña ve todas.
  - **«Importar» solo lo ve el dueño en la app.** La base deja dar de alta pacientes también a doctor y recepción, como dice la matriz.
- **Nadie borra** pacientes, citas, doctores, sillones ni servicios: la cita se cancela y lo demás se archiva con `activo`.
- **Desde F2.1** (`docs/decisiones/0014`): el dueño cambia desde «Clínica» lo que esta matriz ya le dejaba (sucursales con su domicilio, horarios, servicios y sillones), quita turnos y días cerrados o abiertos (la bitácora guarda lo que había), y cambia el enlace del aviso de privacidad de su empresa sin poder quitarlo: de `empresas`, solo esa columna. El motivo de una cancelación (`citas.motivo_cancelacion`) lo pone quien cancela, con el mismo permiso con que cancela.
- **La base pone el origen de la cita** según el puesto de quien la crea (`privado.sellar_cita`). Nadie lo elige: ni siquiera tiene permiso sobre esa columna.
- **Las llaves foráneas llevan la empresa o la sucursal.** Una cita no puede apuntar a un paciente, doctor o sillón de otra empresa.
- **Choques:** cuentan las citas vivas (agendada, en sillón y atendida). Una cancelada o una de «no llegó» libera el hueco. Desde 1.4 no se empalman por doctor, por sillón ni por paciente (`docs/decisiones/0008`).
- **La agenda (subfase 1.4; `docs/decisiones/0008`):** `public.agendar_cita`, `mover_cita` y `cambiar_estado_cita` corren con los permisos de quien llama, así que no cambian la matriz. Lo único nuevo: **el asistente agenda y mueve solo dentro del horario del doctor** (`privado.en_horario`, en su regla por fila), ni marcándolo; el personal puede agendar fuera de horario si lo marca.
- **La llave de servicio:**
  - no entra al expediente;
  - no puede cambiar, borrar ni vaciar la bitácora ni las consultas;
  - el resto de `public` lo tiene como viene de Supabase.
- **Quien entra al panel como `postgres` lo ve todo**, y esas lecturas no quedan en `consultas`: es la llave maestra. En la fase 1 solo hay datos ficticios.

## Consecuencias

- **La matriz está escrita como pruebas pgTAP:** `003_lecturas_por_puesto`, `004_escrituras_por_puesto`, `006_expediente`, `007_bitacora_y_consultas`; desde 1.2, `009_doble_factor` y `010_alta_de_personal`; desde 1.3, `011_busqueda_y_duplicados`; desde 1.4, `012_agenda`; y desde F2.1, `020_aviso_de_privacidad` (el permiso del dueño), `023_por_fecha`, `024_motivo_de_cancelacion` y `025_sucursales`; desde F2.4, `027_presupuestos_y_cobros` (lo de D6, puesto por puesto) y `013_asistente` (el asistente no ve dinero).
  - Cambiar un permiso es cambiar su prueba primero.
  - El 7-oct se comprobó que las pruebas vigilan de verdad: se rompieron a propósito cinco reglas, una por una, y cada vez se puso roja la prueba que le tocaba.
- **Un intento de lectura negado no queda en `consultas`:** PostgreSQL deshace todo lo que hizo una función que truena. Anotar los intentos y avisar de las lecturas masivas es el control P1-9 de REVISION-STACK, para después.
- **El reinicio de la demo (subfase 1.7) choca con «una nota cerrada no se borra».** Se resuelve en 1.7.
