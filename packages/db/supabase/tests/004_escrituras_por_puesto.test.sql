-- Quién da de alta y cambia qué (docs/decisiones/0005-matriz-de-permisos.md). Nadie borra citas ni
-- pacientes: la cita se cancela y el paciente se archiva. El origen de la cita lo pone la base según el
-- puesto de quien la crea. Datos ficticios (pruebas/escenario.sql); las horas son de Cuernavaca.
begin;
select plan(43);
select pruebas.escenario();

-- ── Recepción de Norte: agenda y da de alta pacientes, solo en lo suyo ───────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select lives_ok(
  $$select pruebas.nombrar('cita_recepcion',
      pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-14 12:00', '2026-10-14 13:00', 'a_norte'))$$,
  'recepción agenda en su sucursal');
select results_eq(
  $$select origen::text, creada_por from public.citas where id = pruebas.id('cita_recepcion')$$,
  $$values ('recepcion'::text, pruebas.id('recepcion_a_norte'))$$,
  'la base anota el origen (recepción) y quién la creó');
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-12 12:00', '2026-10-12 13:00', 'a_centro')$$,
  '42501', null, 'recepción de Norte no agenda en Centro');
select throws_ok(
  $$select pruebas.agendar('dr_b', 'sillon_b_sur_1', '2026-10-12 12:00', '2026-10-12 13:00', 'b_sur', 'paciente_b_1')$$,
  '42501', null, 'ni en otra empresa');
select is_empty(
  $$update public.citas set estado = 'cancelada' where id = pruebas.id('cita_a_centro') returning id$$,
  'las citas de Centro, para recepción de Norte, no existen: no las cancela');
select throws_ok(
  $$insert into public.citas (empresa_id, sucursal_id, doctor_id, paciente_id, rango, origen)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'), pruebas.id('paciente_a_1'),
            tstzrange('2026-10-14 15:00-06', '2026-10-14 16:00-06'), 'whatsapp')$$,
  '42501', null, 'nadie elige el origen: recepción no hace pasar su cita por una de WhatsApp');
select throws_ok($$delete from public.citas where id = pruebas.id('cita_a_norte')$$,
  '42501', null, 'las citas no se borran: se cancelan');
select lives_ok(
  $$insert into public.pacientes (empresa_id, nombre, telefono)
    values (pruebas.id('empresa_a'), 'Paciente nuevo (ficticio)', '+520000000010')$$,
  'recepción da de alta a un paciente');
select isnt_empty(
  $$update public.pacientes set telefono = '+520000000011' where id = pruebas.id('paciente_a_2') returning id$$,
  'y corrige su teléfono');
select throws_ok($$delete from public.pacientes where id = pruebas.id('paciente_a_2')$$,
  '42501', null, 'los pacientes no se borran: se archivan');
select throws_ok($$update public.pacientes set empresa_id = pruebas.id('empresa_b') where id = pruebas.id('paciente_a_2')$$,
  '42501', null, 'nadie cambia de empresa a un paciente');
select throws_ok(
  $$insert into public.sillones (empresa_id, sucursal_id, nombre) values (pruebas.id('empresa_a'), pruebas.id('a_norte'), 'Sillón 9')$$,
  '42501', null, 'recepción no da de alta sillones');
select throws_ok(
  $$insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_norte'), 5, '09:00', '14:00')$$,
  '42501', null, 'ni horarios');

-- ── El doctor de Centro: agenda en Centro y cambia el estado de las citas; el catálogo no ────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok(
  $$select pruebas.nombrar('cita_doctor',
      pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-12 11:00', '2026-10-12 12:00'))$$,
  'el doctor agenda en su sucursal');
select is((select origen::text from public.citas where id = pruebas.id('cita_doctor')), 'doctor',
  'la base anota el origen: doctor');
select isnt_empty($$update public.citas set estado = 'en_sillon' where id = pruebas.id('cita_a_centro') returning id$$,
  'el doctor pasa a su paciente al sillón');
select throws_ok(
  $$insert into public.servicios (empresa_id, nombre, duracion_min, precio) values (pruebas.id('empresa_a'), 'Resina', 45, 800)$$,
  '42501', null, 'el doctor no cambia el catálogo');
select throws_ok(
  $$insert into public.doctores (empresa_id, nombre) values (pruebas.id('empresa_a'), 'Dr. Nuevo (ficticio)')$$,
  '42501', null, 'ni da de alta doctores');

-- ── El asistente de WhatsApp: agenda, mueve y cancela; nada más ──────────────────────────────────────
select pruebas.como(pruebas.id('asistente_a_centro'));
select lives_ok(
  $$select pruebas.nombrar('cita_whatsapp',
      pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-13 12:00', '2026-10-13 13:00'))$$,
  'el asistente agenda en su sucursal');
select is((select origen::text from public.citas where id = pruebas.id('cita_whatsapp')), 'whatsapp',
  'la base anota el origen: WhatsApp');
select isnt_empty(
  $$update public.citas set rango = tstzrange('2026-10-13 13:00-06', '2026-10-13 14:00-06')
    where id = pruebas.id('cita_whatsapp') returning id$$,
  'el asistente mueve una cita');
select throws_ok(
  $$update public.citas set rango = tstzrange('2026-10-13 14:00-06', '2026-10-13 15:00-06') where id = pruebas.id('cita_whatsapp')$$,
  '42501', null, 'pero no fuera del horario de la doctora (cierra a las 14:00): lo impide su regla por fila');
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-12 12:00', '2026-10-12 13:00')$$,
  '42501', null, 'ni agenda un día que la doctora no atiende en Centro (el lunes), aunque escriba directo en la tabla');
select throws_ok($$update public.citas set estado = 'atendida' where id = pruebas.id('cita_whatsapp')$$,
  '42501', null, 'el asistente no marca una cita como atendida');
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_1', '2026-10-13 09:00', '2026-10-13 10:00', p_estado => 'en_sillon')$$,
  '42501', null, 'ni agenda directo «en sillón»');
select isnt_empty($$update public.citas set estado = 'cancelada' where id = pruebas.id('cita_whatsapp') returning id$$,
  'el asistente cancela');
select is_empty($$update public.citas set estado = 'agendada' where id = pruebas.id('cita_whatsapp') returning id$$,
  'una cita cancelada ya no la toca el asistente');
select is_empty($$update public.citas set estado = 'cancelada' where id = pruebas.id('cita_a_centro') returning id$$,
  'ni una que ya está en el sillón');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, telefono)
    values (pruebas.id('empresa_a'), 'Pre-registro (ficticio)', '+520000000012')$$,
  '42501', null, 'el asistente no da de alta pacientes directo: en 1.5 lo hará una función');

-- ── La dueña: el catálogo y la agenda de toda su empresa; nunca en otra ──────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select lives_ok(
  $$insert into public.sillones (empresa_id, sucursal_id, nombre) values (pruebas.id('empresa_a'), pruebas.id('a_norte'), 'Sillón 2')$$,
  'la dueña da de alta un sillón');
select throws_ok(
  $$insert into public.sillones (empresa_id, sucursal_id, nombre) values (pruebas.id('empresa_b'), pruebas.id('b_sur'), 'Sillón 2')$$,
  '42501', null, 'pero no en otra empresa');
select lives_ok(
  $$insert into public.servicios (empresa_id, nombre, duracion_min, precio) values (pruebas.id('empresa_a'), 'Resina', 45, 800)$$,
  'la dueña cambia el catálogo');
select lives_ok(
  $$insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_norte'), 5, '09:00', '14:00')$$,
  'y los horarios');
select lives_ok(
  $$insert into public.miembro_sucursales (empresa_id, usuario_id, sucursal_id)
    values (pruebas.id('empresa_a'), pruebas.id('recepcion_a_norte'), pruebas.id('a_centro'))$$,
  'y asigna sucursales a su equipo');
select isnt_empty($$update public.doctores set cedula = '9876543' where id = pruebas.id('dr_centro') returning id$$,
  'y corrige la cédula de un doctor');
select throws_ok($$update public.doctores set cedula = 'ABC123' where id = pruebas.id('dr_centro')$$,
  '23514', null, 'la cédula es solo números');
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-15 10:00', '2026-10-15 11:00', 'a_centro', 'paciente_b_1')$$,
  '23503', null, 'una cita no puede apuntar a un paciente de otra empresa');
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_norte_1', '2026-10-15 10:00', '2026-10-15 11:00')$$,
  '23503', null, 'ni a un sillón de otra sucursal');
select throws_ok(
  $$select pruebas.agendar('dr_b', 'sillon_a_centro_1', '2026-10-15 10:00', '2026-10-15 11:00')$$,
  '23503', null, 'ni a un doctor de otra empresa');
select throws_ok($$delete from public.citas where id = pruebas.id('cita_a_centro')$$,
  '42501', null, 'la dueña tampoco borra citas');

-- ── Lo que cambió la dueña ya se nota: recepción de Norte ahora también agenda en Centro ─────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select lives_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-15 10:00', '2026-10-15 11:00')$$,
  'con la sucursal asignada, recepción ya agenda en Centro');

-- ── Quien está dado de baja ya no hace nada; la otra empresa tampoco toca a A ────────────────────────
select pruebas.como(pruebas.id('baja_a'));
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-16 10:00', '2026-10-16 11:00')$$,
  '42501', null, 'un miembro dado de baja ya no agenda');
select pruebas.como(pruebas.id('recepcion_b'));
select is_empty($$update public.pacientes set nombre = 'Cambiado' where id = pruebas.id('paciente_a_1') returning id$$,
  'recepción de B no cambia pacientes de A');

select * from finish();
rollback;
