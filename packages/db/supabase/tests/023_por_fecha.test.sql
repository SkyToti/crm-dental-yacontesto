-- Los días cerrados y abiertos por fecha (F2.1, docs/PLAN-FASE-2.md; docs/decisiones/0014): un festivo de toda la
-- sucursal o las vacaciones de un doctor; el sábado de una campaña o la urgencia de un día cerrado. Sin tocar el horario
-- de la semana. La regla: un día vale el horario de la semana del doctor si ni su sucursal ni él cerraron esa fecha, y
-- además sus aperturas de esa fecha (la apertura le gana al cierre). La decide privado.en_horario, que usan agendar_cita,
-- mover_cita y la regla por fila del asistente; @crm/dominio/agenda tiene la misma (pruebas/agenda.test.ts las compara).
-- Los de cada sucursal los leen (el asistente también: así no ofrece un día cerrado); el dueño los da de alta, los cambia
-- y los quita, y la bitácora lo anota. Datos ficticios (pruebas/escenario.sql); las horas son de Cuernavaca. Horarios del
-- escenario: el Dr. Centro, lunes de 9 a 14 en Centro; la doctora que rota, martes de 9 a 14 en Centro y miércoles de 9 a
-- 14 en Norte.
begin;
select plan(54);
select pruebas.escenario();

-- ¿Atiende ese doctor ahí a esa hora? Con los permisos de quien llama, como la base al agendar
create function pruebas.abierto(p_doctor text, p_sucursal text, p_desde text, p_hasta text) returns boolean
  language sql stable as $$
  select privado.en_horario(pruebas.id(p_doctor), pruebas.id(p_sucursal),
                            tstzrange((p_desde || '-06')::timestamptz, (p_hasta || '-06')::timestamptz))
$$;
-- Agenda con la función, como quien esté «del otro lado», y contesta lo que dijo
create function pruebas.agendar_con(p_sucursal text, p_doctor text, p_desde text, p_hasta text, p_fuera boolean default false)
returns text language sql as $$
  select resultado from public.agendar_cita(pruebas.id(p_sucursal), pruebas.id(p_doctor), null, pruebas.id('paciente_a_2'), null,
    (p_desde || '-06')::timestamptz, (p_hasta || '-06')::timestamptz, p_fuera)
$$;
grant execute on function pruebas.abierto(text, text, text, text), pruebas.agendar_con(text, text, text, text, boolean)
  to authenticated;

-- ── Quién lo ve: los de cada sucursal ────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select set_eq('select id from public.dias_cerrados',
  array[pruebas.id('cierre_a_norte_navidad'), pruebas.id('cierre_dr_centro_vacaciones')],
  'la dueña ve los días cerrados de sus dos sucursales');
select set_eq('select id from public.dias_abiertos', array[pruebas.id('apertura_dra_rota_norte')], 'y los abiertos');
select pruebas.como(pruebas.id('doctor_a_centro'));
select set_eq('select id from public.dias_cerrados', array[pruebas.id('cierre_dr_centro_vacaciones')],
  'el doctor de Centro, solo los de Centro');
select is_empty('select id from public.dias_abiertos', 'y ninguna apertura de Norte');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select set_eq('select id from public.dias_cerrados', array[pruebas.id('cierre_a_norte_navidad')], 'recepción de Norte, los de Norte');
select set_eq('select id from public.dias_abiertos', array[pruebas.id('apertura_dra_rota_norte')], 'también las aperturas de Norte');
select pruebas.como(pruebas.id('asistente_a_centro'));
select set_eq('select id from public.dias_cerrados', array[pruebas.id('cierre_dr_centro_vacaciones')],
  'el asistente de Centro también los lee: así no ofrece un día cerrado');
select pruebas.como(pruebas.id('dueno_b'));
select set_eq('select id from public.dias_cerrados', array[pruebas.id('cierre_b_sur')], 'el dueño de B, solo lo de su empresa');

-- ── Quién lo cambia: el dueño ────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), '2026-11-20', '2026-11-20')$$,
  '42501', null, 'recepción no cierra un día');
select throws_ok(
  $$insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'), '2026-11-21', '09:00', '12:00')$$,
  '42501', null, 'ni abre uno');
select is_empty($$delete from public.dias_cerrados where id = pruebas.id('cierre_a_norte_navidad') returning id$$,
  'ni quita un cierre');
select is_empty($$update public.dias_abiertos set cierra = '14:00' where id = pruebas.id('apertura_dra_rota_norte') returning id$$,
  'ni cambia una apertura');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, doctor_id, desde, hasta)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), '2026-11-23', '2026-11-27')$$,
  '42501', null, 'el doctor no se pone vacaciones solo: las pone el dueño');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok(
  $$insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), '2026-11-21', '09:00', '12:00')$$,
  '42501', null, 'ni el asistente abre un día');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), '2026-11-20', '2026-11-20')$$,
  '42501', null, 'el dueño de B no cierra una sucursal de A');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta)
    values (pruebas.id('empresa_a'), pruebas.id('b_sur'), '2026-11-20', '2026-11-20')$$,
  '42501', null, 'ni la dueña de A una de B');
select isnt_empty(
  $$update public.dias_cerrados set motivo = 'Nochebuena y Navidad (ejemplo)' where id = pruebas.id('cierre_a_norte_navidad') returning id$$,
  'la dueña cambia el motivo de un cierre');
select isnt_empty($$delete from public.dias_abiertos where id = pruebas.id('apertura_dra_rota_norte') returning id$$,
  'y quita una apertura');
select throws_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), '2026-11-21', '2026-11-20')$$,
  '23514', null, 'un cierre no termina antes de empezar');
select throws_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta, motivo)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), '2026-11-20', '2026-11-20', '  ')$$,
  '23514', null, 'ni lleva un motivo en blanco: sin motivo, va vacío');
select throws_ok(
  $$insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'), '2026-11-21', '12:00', '09:00')$$,
  '23514', null, 'una apertura no cierra antes de abrir');
select lives_ok(
  $$insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'), '2026-11-21', '09:00', '12:00')$$,
  'la dueña abre a la doctora el sábado 21 de noviembre en Norte, de 9 a 12');
select throws_ok(
  $$insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dra_rota'), '2026-11-21', '11:00', '14:00')$$,
  '23P01', null, 'y no la abre a la misma hora en otra sucursal: un doctor no está en dos lugares');
select throws_ok(
  $$insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), null, '2026-11-28', '09:00', '12:00')$$,
  '23502', null, 'una apertura es de un doctor: sin él, no hay a quién abrirle');

-- ── La regla: lo cerrado le gana a la semana, y lo abierto por fecha le gana a lo cerrado ────────────
select ok(pruebas.abierto('dr_centro', 'a_centro', '2026-10-19 10:00', '2026-10-19 10:30'),
  'sin nada por fecha, el lunes 19 vale el horario de la semana del Dr. Centro');
select lives_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta, motivo)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), '2026-10-19', '2026-10-19', 'Día festivo (ejemplo)')$$,
  'la dueña cierra Centro el lunes 19: un festivo');
select ok(not pruebas.abierto('dr_centro', 'a_centro', '2026-10-19 10:00', '2026-10-19 10:30'),
  'cerrada la sucursal, el horario de la semana no vale ese día');
select ok(pruebas.abierto('dr_centro', 'a_centro', '2026-10-26 10:00', '2026-10-26 10:30'),
  'el lunes siguiente, sí: el horario de la semana no cambió');
select lives_ok(
  $$insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra, motivo)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), '2026-10-19', '10:00', '12:00', 'Urgencias (ejemplo)')$$,
  'en el festivo, la dueña le abre al doctor de 10 a 12, para urgencias');
select ok(pruebas.abierto('dr_centro', 'a_centro', '2026-10-19 10:00', '2026-10-19 12:00'),
  'la apertura le gana al día cerrado, hasta su hora de cerrar justo');
select ok(not pruebas.abierto('dr_centro', 'a_centro', '2026-10-19 11:30', '2026-10-19 12:30'),
  'lo que se sale de la apertura sigue cerrado');

-- Las vacaciones de un doctor no cierran a los demás: el Dr. Centro también atiende los martes en la tarde
select lives_ok(
  $$insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra)
    values (pruebas.id('empresa_a'), pruebas.id('dr_centro'), pruebas.id('a_centro'), 2, '15:00', '19:00')$$,
  'el Dr. Centro atiende también los martes de 15 a 19 en Centro');
select lives_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, doctor_id, desde, hasta, motivo)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dra_rota'), '2026-10-20', '2026-10-20', 'Vacaciones (ejemplo)')$$,
  'la doctora que rota no viene a Centro el martes 20');
select ok(not pruebas.abierto('dra_rota', 'a_centro', '2026-10-20 10:00', '2026-10-20 10:30'), 'ese martes ella no atiende en Centro');
select ok(pruebas.abierto('dr_centro', 'a_centro', '2026-10-20 15:00', '2026-10-20 15:30'),
  'el Dr. Centro sí: lo de ella no cierra la sucursal');
select ok(pruebas.abierto('dra_rota', 'a_norte', '2026-10-21 10:00', '2026-10-21 10:30'),
  'y al día siguiente ella atiende en Norte: el cierre era de Centro');

-- Un cierre de varios días cierra del primero al último, los dos incluidos
select lives_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta, motivo)
    values (pruebas.id('empresa_a'), pruebas.id('a_centro'), '2026-11-02', '2026-11-03', 'Remodelación (ejemplo)')$$,
  'la dueña cierra Centro el lunes 2 y el martes 3 de noviembre');
select ok(not pruebas.abierto('dr_centro', 'a_centro', '2026-11-02 10:00', '2026-11-02 10:30'), 'el primer día, cerrado');
select ok(not pruebas.abierto('dra_rota', 'a_centro', '2026-11-03 10:00', '2026-11-03 10:30'), 'el último, también');
select ok(pruebas.abierto('dr_centro', 'a_centro', '2026-11-09 10:00', '2026-11-09 10:30'), 'el lunes siguiente, abierto');

-- La apertura del sábado 21 de noviembre en Norte (de arriba): un día sin horario de la semana
select ok(pruebas.abierto('dra_rota', 'a_norte', '2026-11-21 09:00', '2026-11-21 12:00'),
  'la apertura del sábado vale de su hora de abrir a la de cerrar');
select ok(not pruebas.abierto('dra_rota', 'a_norte', '2026-11-28 09:00', '2026-11-28 10:00'),
  'el sábado siguiente no: una apertura es de una fecha');
select ok(not pruebas.abierto('dr_centro', 'a_norte', '2026-11-21 09:00', '2026-11-21 10:00'),
  'ni para otro doctor: la apertura es de ella');

-- ── Lo que contestan las funciones de la agenda, y la regla del asistente ────────────────────────────
select lives_ok(
  $$insert into public.dias_cerrados (empresa_id, sucursal_id, desde, hasta, motivo)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), '2026-10-28', '2026-10-28', 'Día festivo (ejemplo)')$$,
  'la dueña cierra Norte el miércoles 28');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is(pruebas.agendar_con('a_norte', 'dra_rota', '2026-10-28 10:00', '2026-10-28 10:30'), 'fuera_de_horario',
  'a recepción, el festivo de Norte le contesta «fuera de horario», y no se guarda');
select is(pruebas.agendar_con('a_norte', 'dra_rota', '2026-10-28 10:00', '2026-10-28 10:30', true), 'listo',
  'marcándolo, el personal sí agenda: una urgencia');
select results_eq(
  $$select resultado from public.mover_cita(pruebas.id('cita_a_norte'), 1, pruebas.id('dra_rota'), pruebas.id('sillon_a_norte_1'),
      '2026-10-28 11:00-06', '2026-10-28 12:00-06')$$,
  $$values ('fuera_de_horario'::text)$$,
  'mover una cita al festivo sin marcarlo, tampoco');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is(pruebas.agendar_con('a_centro', 'dr_centro', '2026-10-19 13:00', '2026-10-19 13:30'), 'fuera_de_horario',
  'al asistente, el festivo de Centro le contesta «fuera de horario»');
select throws_ok($$select pruebas.agendar_con('a_centro', 'dr_centro', '2026-10-19 13:00', '2026-10-19 13:30', true)$$,
  '42501', null, 'y ni marcándolo: su regla por fila no lo deja');
select is(pruebas.agendar_con('a_centro', 'dr_centro', '2026-10-19 10:30', '2026-10-19 11:00'), 'listo',
  'dentro de la apertura de urgencias, el asistente sí agenda');
select is(pruebas.agendar_con('a_centro', 'dra_rota', '2026-10-20 10:00', '2026-10-20 10:30'), 'fuera_de_horario',
  'con la doctora de vacaciones, no');
select is(pruebas.agendar_con('a_centro', 'dr_centro', '2026-10-20 15:00', '2026-10-20 15:30'), 'listo',
  'con el otro doctor ese día, sí');

-- ── La bitácora: cada cierre y cada apertura, con quién lo hizo ──────────────────────────────────────
select pruebas.como_postgres();
select ok(
  exists (select 1 from public.bitacora b where b.tabla = 'public.dias_cerrados' and b.operacion = 'alta'
            and b.usuario_id = pruebas.id('duena_a') and b.despues ->> 'motivo' = 'Remodelación (ejemplo)'),
  'la bitácora anota cada cierre, con quién lo hizo y su motivo');
select ok(
  exists (select 1 from public.bitacora b where b.tabla = 'public.dias_abiertos' and b.operacion = 'baja'
            and b.fila_id = pruebas.id('apertura_dra_rota_norte') and b.antes ->> 'fecha' = '2026-12-19'),
  'y lo que se quita, con lo que tenía');

select * from finish();
rollback;
