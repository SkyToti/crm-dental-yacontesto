-- Dos citas vivas (agendada, en sillón y atendida) no se empalman si son del mismo doctor, del mismo sillón o del
-- mismo paciente: lo decide la base, con tres restricciones de exclusión, no la pantalla. La del paciente es de la
-- subfase 1.4 (decisión de Diego, 8-oct-2026: un paciente no está en dos sillones a la vez).
-- En PGlite van en secuencia, porque tiene una sola conexión; la prueba en paralelo va contra la nube
-- (apps/web/e2e/agenda.e2e.ts). Datos ficticios (pruebas/escenario.sql); las horas son de Cuernavaca.
--
-- Ya agendadas en el escenario: Ana (paciente_a_1) con el Dr. Centro, en el sillón 1 de Centro, el lunes 12 de 10:00
-- a 11:00; y Luis (paciente_a_2) con la doctora que rota, en Norte, el miércoles 14 de 10:00 a 11:00.
begin;
select plan(30);
select pruebas.escenario();
select pruebas.como(pruebas.id('duena_a'));

-- Un tercer paciente, para los casos que no deben chocar por paciente
select lives_ok(
  $$with p as (insert into public.pacientes (empresa_id, nombre, telefono)
               values (pruebas.id('empresa_a'), 'Rosa Medina Flores (ficticia)', '+520000000009') returning id)
    select pruebas.nombrar('paciente_a_3', p.id) from p$$,
  'la dueña da de alta a un tercer paciente');

-- ── Por doctor ───────────────────────────────────────────────────────────────────────────────────────
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-12 10:30', '2026-10-12 11:30')$$,
  '23P01', null, 'el mismo doctor, a la misma hora, en otro sillón: no entra');
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-12 09:00', '2026-10-12 12:00')$$,
  '23P01', null, 'tampoco si la envuelve');
select throws_ok(
  $$select pruebas.agendar('dr_centro', null, '2026-10-12 10:59', '2026-10-12 11:30')$$,
  '23P01', null, 'ni sin sillón asignado: un minuto de empalme basta');

-- ── Por sillón ───────────────────────────────────────────────────────────────────────────────────────
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_1', '2026-10-12 10:30', '2026-10-12 11:30')$$,
  '23P01', null, 'el mismo sillón, a la misma hora, con otro doctor: no entra');

-- ── Por paciente (1.4) ───────────────────────────────────────────────────────────────────────────────
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-12 10:30', '2026-10-12 11:00', 'a_centro', 'paciente_a_1')$$,
  '23P01', null, 'el mismo paciente, a la misma hora, con otro doctor y en otro sillón: no entra');
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-12 10:30', '2026-10-12 11:00', 'a_norte', 'paciente_a_1')$$,
  '23P01', null, 'ni en otra sucursal: no puede estar en dos lugares a la vez');
select lives_ok(
  $$select pruebas.nombrar('ana_despues',
      pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-12 11:00', '2026-10-12 11:30', 'a_centro', 'paciente_a_1'))$$,
  'el mismo paciente, justo cuando termina su otra cita, sí');

-- ── Lo que sí entra ──────────────────────────────────────────────────────────────────────────────────
select lives_ok(
  $$select pruebas.nombrar('contigua',
      pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-12 11:00', '2026-10-12 12:00'))$$,
  'la que empieza justo cuando termina la otra sí entra');
select lives_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-12 10:00', '2026-10-12 11:00')$$,
  'otro doctor en otro sillón, con otro paciente, a la misma hora, también');
select lives_ok(
  $$select pruebas.agendar('dra_rota', null, '2026-10-13 10:00', '2026-10-13 11:00'),
           pruebas.agendar('dr_centro', null, '2026-10-13 10:00', '2026-10-13 11:00', 'a_centro', 'paciente_a_1')$$,
  'dos citas sin sillón asignado no chocan por sillón');

-- ── Mover también pasa por la restricción ────────────────────────────────────────────────────────────
select throws_ok(
  $$update public.citas set rango = tstzrange('2026-10-12 10:30-06', '2026-10-12 11:30-06') where id = pruebas.id('contigua')$$,
  '23P01', null, 'mover una cita encima de otra: no entra');

-- ── Las que ya no ocupan su hueco, y las que sí ──────────────────────────────────────────────────────
select isnt_empty($$update public.citas set estado = 'cancelada' where id = pruebas.id('cita_a_centro') returning id$$,
  'se cancela la de las 10:00');
select lives_ok(
  $$select pruebas.nombrar('en_su_lugar',
      pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-12 10:00', '2026-10-12 11:00', 'a_centro', 'paciente_a_3'))$$,
  'una cita cancelada libera su hueco');
select isnt_empty($$update public.citas set estado = 'no_llego' where id = pruebas.id('en_su_lugar') returning id$$,
  'el paciente no llegó');
select lives_ok(
  $$select pruebas.nombrar('urgencia',
      pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-12 10:15', '2026-10-12 10:45', 'a_centro', 'paciente_a_3'))$$,
  '«no llegó» también libera el hueco (y al paciente): entra una urgencia');
select isnt_empty($$update public.citas set estado = 'atendida' where id = pruebas.id('urgencia') returning id$$,
  'la urgencia se atiende');
select throws_ok(
  $$select pruebas.agendar('dr_centro', null, '2026-10-12 10:30', '2026-10-12 10:40', 'a_centro', 'paciente_a_1')$$,
  '23P01', null, 'una cita atendida sigue ocupando su hueco');
select throws_ok($$update public.citas set estado = 'agendada' where id = pruebas.id('cita_a_centro')$$,
  '23P01', null, 'reactivar una cancelada encima de otra: no entra');

-- ── La base decide para todos los puestos ────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-14 10:30', '2026-10-14 11:30', 'a_norte', 'paciente_a_1')$$,
  '23P01', null, 'recepción tampoco empalma');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-13 10:30', '2026-10-13 11:00', 'a_centro', 'paciente_a_3')$$,
  '23P01', null, 'ni el asistente de WhatsApp, dentro del horario de la doctora');

-- ── Rangos que no tienen sentido ─────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-12 15:00', '2026-10-12 15:00')$$,
  '23514', null, 'una cita sin duración: no');
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-12 16:00', '2026-10-12 15:00')$$,
  '22000', null, 'una que termina antes de empezar: no');
select throws_ok(
  $$insert into public.citas (empresa_id, sucursal_id, doctor_id, paciente_id, rango)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('paciente_a_1'),
            tstzrange('2026-10-12 15:00-06', '2026-10-12 16:00-06', '[]'))$$,
  '23514', null, 'el fin va abierto, [inicio, fin): así dos citas seguidas no chocan');
select throws_ok(
  $$select pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-12 08:00', '2026-10-12 21:00')$$,
  '23514', null, 'más de 12 horas: no');
select throws_ok(
  $$insert into public.citas (empresa_id, sucursal_id, doctor_id, paciente_id, rango)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('paciente_a_1'),
            tstzrange('2026-10-12 15:00-06', null))$$,
  '23514', null, 'sin fin: no');

-- ── Los horarios de la doctora que rota tampoco se empalman ──────────────────────────────────────────
select throws_ok(
  $$insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_norte'), 2, '13:00', '16:00')$$,
  '23P01', null, 'la doctora que rota no puede estar en dos sucursales a la misma hora del mismo día');
select lives_ok(
  $$insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_norte'), 2, '14:00', '18:00')$$,
  'sí puede ir a Norte en cuanto sale de Centro');
select throws_ok(
  $$insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('dr_centro'), pruebas.id('a_centro'), 1, '18:00', '15:00')$$,
  '23514', null, 'un horario que cierra antes de abrir: no');
select throws_ok(
  $$insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('dr_centro'), pruebas.id('a_centro'), 8, '09:00', '14:00')$$,
  '23514', null, 'el día va de 1 (lunes) a 7 (domingo)');

select * from finish();
rollback;
