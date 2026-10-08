-- Dos citas empalmadas del mismo doctor o del mismo sillón no se guardan: lo decide la base, con dos
-- restricciones de exclusión sobre las citas vivas (agendada, en sillón y atendida), no la pantalla.
-- En PGlite van en secuencia, porque tiene una sola conexión; la prueba en paralelo va contra la nube, en
-- la subfase 1.4. Datos ficticios (pruebas/escenario.sql); las horas son de Cuernavaca.
--
-- Ya agendada en el escenario: el Dr. Centro, en el sillón 1 de Centro, el lunes 12 de 10:00 a 11:00.
begin;
select plan(26);
select pruebas.escenario();
select pruebas.como(pruebas.id('duena_a'));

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

-- ── Lo que sí entra ──────────────────────────────────────────────────────────────────────────────────
select lives_ok(
  $$select pruebas.nombrar('contigua',
      pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-12 11:00', '2026-10-12 12:00'))$$,
  'la que empieza justo cuando termina la otra sí entra');
select lives_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-12 10:00', '2026-10-12 11:00')$$,
  'otro doctor en otro sillón, a la misma hora, también');
select lives_ok(
  $$select pruebas.agendar('dra_rota', null, '2026-10-13 10:00', '2026-10-13 11:00'),
           pruebas.agendar('dr_centro', null, '2026-10-13 10:00', '2026-10-13 11:00')$$,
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
      pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-12 10:00', '2026-10-12 11:00'))$$,
  'una cita cancelada libera su hueco');
select isnt_empty($$update public.citas set estado = 'no_llego' where id = pruebas.id('en_su_lugar') returning id$$,
  'el paciente no llegó');
select lives_ok(
  $$select pruebas.nombrar('urgencia',
      pruebas.agendar('dr_centro', 'sillon_a_centro_1', '2026-10-12 10:15', '2026-10-12 10:45'))$$,
  '«no llegó» también libera el hueco: entra una urgencia');
select isnt_empty($$update public.citas set estado = 'atendida' where id = pruebas.id('urgencia') returning id$$,
  'la urgencia se atiende');
select throws_ok(
  $$select pruebas.agendar('dr_centro', null, '2026-10-12 10:30', '2026-10-12 10:40')$$,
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
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-12 10:30', '2026-10-12 11:00')$$,
  '23P01', null, 'ni el asistente de WhatsApp');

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
