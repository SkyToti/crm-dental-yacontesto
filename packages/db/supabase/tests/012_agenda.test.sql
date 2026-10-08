-- La agenda de verdad (subfase 1.4; docs/decisiones/0008): agendar, mover y cambiar de estado por funciones de la
-- base, con los permisos de quien llama. Si un cambio choca, la función no truena: contesta «choque», con qué chocó
-- (el doctor, el sillón o el paciente) y la cita, si quien llama la puede ver. Lo abierto de cada doctor manda: el
-- personal agenda fuera de horario solo si lo marca; el asistente de WhatsApp, nunca. Cada cita lleva una versión que
-- sube la base: con la vieja, la función contesta «cambio» en vez de pisar lo que hizo otra pantalla.
-- Datos ficticios (pruebas/escenario.sql); las horas son de Cuernavaca. Horarios del escenario: el Dr. Centro, lunes
-- de 9 a 14 en Centro; la doctora que rota, martes de 9 a 14 en Centro y miércoles de 9 a 14 en Norte.
begin;
select plan(50);
select pruebas.escenario();

-- Agenda con la función, como quien esté «del otro lado», y le pone nombre a la cita si entró
create function pruebas.agendar_con(p_nombre text, p_sucursal text, p_doctor text, p_sillon text, p_paciente text,
  p_desde text, p_hasta text, p_fuera boolean default false)
returns table (resultado text, version integer, choque_por text, choque_id uuid) language plpgsql as $$
declare
  r record;
begin
  select * into r from public.agendar_cita(
    pruebas.id(p_sucursal), pruebas.id(p_doctor), case when p_sillon is not null then pruebas.id(p_sillon) end,
    pruebas.id(p_paciente), null, (p_desde || '-06')::timestamptz, (p_hasta || '-06')::timestamptz, p_fuera);
  if r.cita_id is not null and p_nombre is not null then
    perform pruebas.nombrar(p_nombre, r.cita_id);
  end if;
  return query select r.resultado, r.version, r.choque_por, r.choque_id;
end
$$;
grant execute on function pruebas.agendar_con(text, text, text, text, text, text, text, boolean) to authenticated;

-- ── Agendar: recepción de Norte, en lo abierto de la doctora que rota (miércoles, de 9 a 14) ──────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq(
  $$select resultado, version, choque_por
    from pruebas.agendar_con('nueva', 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 12:00', '2026-10-14 12:45')$$,
  $$values ('listo'::text, 1, null::text)$$,
  'recepción agenda dentro del horario de la doctora: entra con la versión 1');
select results_eq(
  $$select origen::text, creada_por, inicio from public.citas where id = pruebas.id('nueva')$$,
  $$values ('recepcion'::text, pruebas.id('recepcion_a_norte'), timestamptz '2026-10-14 12:00-06')$$,
  'la base pone el origen, quién la creó y su inicio');
select results_eq(
  $$select resultado from pruebas.agendar_con(null, 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 14:00', '2026-10-14 14:30')$$,
  $$values ('fuera_de_horario'::text)$$,
  'a las 14:00 la doctora ya no atiende en Norte: contesta «fuera de horario»');
select results_eq(
  $$select resultado from pruebas.agendar_con(null, 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 13:30', '2026-10-14 14:15')$$,
  $$values ('fuera_de_horario'::text)$$,
  'tampoco si se sale a la mitad');
select results_eq(
  $$select resultado from pruebas.agendar_con(null, 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-15 10:00', '2026-10-15 10:30')$$,
  $$values ('fuera_de_horario'::text)$$,
  'ni un día que no atiende ahí (el jueves)');
select results_eq(
  $$select resultado from pruebas.agendar_con('al_abrir', 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 09:00', '2026-10-14 09:30')$$,
  $$values ('listo'::text)$$,
  'justo al abrir, sí');
select results_eq(
  $$select resultado from pruebas.agendar_con('al_cerrar', 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 13:30', '2026-10-14 14:00')$$,
  $$values ('listo'::text)$$,
  'y terminando justo al cerrar, también');
select results_eq(
  $$select resultado from pruebas.agendar_con('fuera', 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 15:00', '2026-10-14 16:00', true)$$,
  $$values ('listo'::text)$$,
  'marcándolo, el personal sí agenda fuera de horario (una urgencia, un doctor que se queda tarde)');
select is_empty(
  $$select 1 from public.citas
    where rango in (tstzrange('2026-10-14 14:00-06', '2026-10-14 14:30-06'), tstzrange('2026-10-14 13:30-06', '2026-10-14 14:15-06'),
                    tstzrange('2026-10-15 10:00-06', '2026-10-15 10:30-06'))$$,
  'lo que salió fuera de horario sin marcarlo no se guardó');

-- ── Los choques: la función contesta con qué chocó ───────────────────────────────────────────────────
select results_eq(
  $$select resultado, choque_por, choque_id
    from pruebas.agendar_con(null, 'a_norte', 'dra_rota', null, 'paciente_a_1', '2026-10-14 10:30', '2026-10-14 11:00')$$,
  $$values ('choque'::text, 'doctor'::text, pruebas.id('cita_a_norte'))$$,
  'la doctora ya tiene cita a esa hora: choca, por el doctor, y dice con cuál');
select results_eq(
  $$select resultado, choque_por, choque_id
    from pruebas.agendar_con(null, 'a_norte', 'dr_centro', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 10:30', '2026-10-14 11:00', true)$$,
  $$values ('choque'::text, 'sillon'::text, pruebas.id('cita_a_norte'))$$,
  'el sillón ya está ocupado: choca por el sillón');
select results_eq(
  $$select resultado, choque_por, choque_id
    from pruebas.agendar_con(null, 'a_norte', 'dr_centro', null, 'paciente_a_2', '2026-10-14 10:30', '2026-10-14 11:00', true)$$,
  $$values ('choque'::text, 'paciente'::text, pruebas.id('cita_a_norte'))$$,
  'el paciente ya tiene cita a esa hora: choca por el paciente');
select pruebas.como(pruebas.id('duena_a'));
select results_eq(
  $$select resultado
    from pruebas.agendar_con('rota_martes', 'a_centro', 'dra_rota', 'sillon_a_centro_2', 'paciente_a_2', '2026-10-13 10:00', '2026-10-13 11:00')$$,
  $$values ('listo'::text)$$,
  'la dueña agenda a la doctora el martes en Centro');
select results_eq(
  $$select resultado from pruebas.agendar_con(null, 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-13 13:30', '2026-10-13 14:00')$$,
  $$values ('fuera_de_horario'::text)$$,
  'pero no el martes en Norte: ese día atiende en Centro (el horario es de cada sucursal, y la dueña ve los dos)');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq(
  $$select resultado, choque_por, choque_id
    from pruebas.agendar_con(null, 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-13 10:30', '2026-10-13 11:00', true)$$,
  $$values ('choque'::text, 'doctor'::text, null::uuid)$$,
  'en Norte choca con esa cita de Centro, que recepción de Norte no ve: dice con qué chocó, pero no cuál');
select is((select count(*)::int from public.citas where creada_por = pruebas.id('recepcion_a_norte')), 4,
  'ninguno de los choques dejó una cita: solo las 4 que entraron');

-- ── Los permisos son los de quien llama ──────────────────────────────────────────────────────────────
select throws_ok(
  $$select * from pruebas.agendar_con(null, 'a_centro', 'dr_centro', 'sillon_a_centro_2', 'paciente_a_1', '2026-10-12 12:00', '2026-10-12 12:30')$$,
  '42501', null, 'recepción de Norte no agenda en Centro');
select pruebas.como(pruebas.id('recepcion_b'));
select throws_ok(
  $$select * from pruebas.agendar_con(null, 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 12:00', '2026-10-14 12:30')$$,
  '42501', null, 'ni recepción de otra empresa');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal1');
select throws_ok(
  $$select * from pruebas.agendar_con(null, 'a_norte', 'dra_rota', 'sillon_a_norte_1', 'paciente_a_1', '2026-10-14 12:00', '2026-10-14 12:30')$$,
  '42501', null, 'sin la sesión completa (aal1) no agenda');

-- ── El asistente de WhatsApp: solo dentro del horario, ni marcándolo ─────────────────────────────────
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq(
  $$select resultado from pruebas.agendar_con('del_bot', 'a_centro', 'dra_rota', null, 'paciente_a_1', '2026-10-13 12:00', '2026-10-13 12:30')$$,
  $$values ('listo'::text)$$,
  'el asistente agenda dentro del horario de la doctora (martes en Centro)');
select is((select origen::text from public.citas where id = pruebas.id('del_bot')), 'whatsapp', 'y la base la anota como de WhatsApp');
select results_eq(
  $$select resultado from pruebas.agendar_con(null, 'a_centro', 'dra_rota', null, 'paciente_a_1', '2026-10-13 15:00', '2026-10-13 15:30')$$,
  $$values ('fuera_de_horario'::text)$$,
  'fuera del horario, el asistente recibe «fuera de horario»');
select throws_ok(
  $$select * from pruebas.agendar_con(null, 'a_centro', 'dra_rota', null, 'paciente_a_1', '2026-10-13 15:00', '2026-10-13 15:30', true)$$,
  '42501', null, 'y aunque lo marque, la base no lo deja: lo impide su regla por fila');
select throws_ok(
  $$select pruebas.agendar('dra_rota', null, '2026-10-13 15:00', '2026-10-13 15:30', 'a_centro', 'paciente_a_1')$$,
  '42501', null, 'ni escribiendo directo en la tabla');

-- ── Mover ────────────────────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq(
  $$select resultado, version from public.mover_cita(pruebas.id('nueva'), 1, pruebas.id('dra_rota'), pruebas.id('sillon_a_norte_1'),
      '2026-10-14 11:00-06', '2026-10-14 11:45-06')$$,
  $$values ('listo'::text, 2)$$,
  'recepción mueve su cita a las 11:00: la versión sube a 2');
select results_eq(
  $$select resultado, version from public.mover_cita(pruebas.id('nueva'), 1, pruebas.id('dra_rota'), pruebas.id('sillon_a_norte_1'),
      '2026-10-14 12:00-06', '2026-10-14 12:30-06')$$,
  $$values ('cambio'::text, 2)$$,
  'con la versión vieja no la pisa: contesta que cambió, y con qué versión va');
select is((select inicio from public.citas where id = pruebas.id('nueva')), timestamptz '2026-10-14 11:00-06',
  'y la cita se quedó donde estaba');
select results_eq(
  $$select resultado, version from public.mover_cita(pruebas.id('nueva'), 1, pruebas.id('dra_rota'), pruebas.id('sillon_a_norte_1'),
      '2026-10-14 15:00-06', '2026-10-14 15:30-06')$$,
  $$values ('cambio'::text, 2)$$,
  'con la versión vieja, primero dice que cambió, aunque el lugar nuevo también esté fuera de horario');
select results_eq(
  $$select resultado, version, choque_por, choque_id from public.mover_cita(pruebas.id('nueva'), 2, pruebas.id('dra_rota'), null,
      '2026-10-14 10:30-06', '2026-10-14 11:15-06')$$,
  $$values ('choque'::text, 2, 'doctor'::text, pruebas.id('cita_a_norte'))$$,
  'moverla encima de otra cita de la doctora: choca y dice con cuál');
select results_eq(
  $$select version, inicio, sillon_id from public.citas where id = pruebas.id('nueva')$$,
  $$values (2, timestamptz '2026-10-14 11:00-06', pruebas.id('sillon_a_norte_1'))$$,
  'el choque no la movió');
select results_eq(
  $$select resultado, version from public.mover_cita(pruebas.id('nueva'), 2, pruebas.id('dra_rota'), pruebas.id('sillon_a_norte_1'),
      '2026-10-14 14:00-06', '2026-10-14 14:45-06')$$,
  $$values ('fuera_de_horario'::text, 2)$$,
  'moverla fuera del horario: contesta «fuera de horario»');
select results_eq(
  $$select resultado, version from public.mover_cita(pruebas.id('nueva'), 2, pruebas.id('dra_rota'), pruebas.id('sillon_a_norte_1'),
      '2026-10-14 14:00-06', '2026-10-14 14:45-06', true)$$,
  $$values ('listo'::text, 3)$$,
  'marcándolo, el personal sí la mueve');
select throws_ok(
  $$select * from public.mover_cita(pruebas.id('cita_a_centro'), 1, pruebas.id('dr_centro'), pruebas.id('sillon_a_centro_1'),
      '2026-10-12 12:00-06', '2026-10-12 12:30-06')$$,
  '42501', null, 'una cita de Centro no la mueve: para recepción de Norte no existe');

select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq(
  $$select resultado, version from public.mover_cita(pruebas.id('del_bot'), 1, pruebas.id('dra_rota'), null,
      '2026-10-13 13:00-06', '2026-10-13 13:30-06')$$,
  $$values ('listo'::text, 2)$$,
  'el asistente mueve su cita dentro del horario');
select throws_ok(
  $$select * from public.mover_cita(pruebas.id('del_bot'), 2, pruebas.id('dra_rota'), null,
      '2026-10-13 14:00-06', '2026-10-13 14:30-06', true)$$,
  '42501', null, 'pero no fuera, ni marcándolo');

-- ── Cambiar de estado, y deshacer ────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select results_eq($$select resultado, version from public.cambiar_estado_cita(pruebas.id('cita_a_centro'), 1, 'en_sillon')$$,
  $$values ('listo'::text, 2)$$, 'el doctor pasa a su paciente al sillón');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok(
  $$select * from public.mover_cita(pruebas.id('cita_a_centro'), 2, pruebas.id('dr_centro'), pruebas.id('sillon_a_centro_1'),
      '2026-10-12 11:00-06', '2026-10-12 12:00-06')$$,
  '42501', null, 'el asistente no mueve una cita que ya está en el sillón');
select pruebas.como(pruebas.id('doctor_a_centro'));
select results_eq($$select resultado, version from public.cambiar_estado_cita(pruebas.id('cita_a_centro'), 2, 'atendida')$$,
  $$values ('listo'::text, 3)$$, 'y la marca como atendida');
select results_eq($$select resultado, version from public.cambiar_estado_cita(pruebas.id('cita_a_centro'), 3, 'agendada')$$,
  $$values ('listo'::text, 4)$$, 'deshacer: de vuelta a agendada');
select results_eq($$select resultado, version from public.cambiar_estado_cita(pruebas.id('cita_a_centro'), 3, 'cancelada')$$,
  $$values ('cambio'::text, 4)$$, 'con la versión vieja no cambia nada');
select results_eq($$select resultado, version from public.cambiar_estado_cita(pruebas.id('cita_a_centro'), 4, 'cancelada')$$,
  $$values ('listo'::text, 5)$$, 'la cancela');
select results_eq(
  $$select resultado from pruebas.agendar_con('en_su_hueco', 'a_centro', 'dr_centro', 'sillon_a_centro_2', 'paciente_a_2', '2026-10-12 10:00', '2026-10-12 10:30')$$,
  $$values ('listo'::text)$$,
  'la cancelada libera el hueco del doctor');
select results_eq(
  $$select resultado, version, choque_por, choque_id from public.cambiar_estado_cita(pruebas.id('cita_a_centro'), 5, 'agendada')$$,
  $$values ('choque'::text, 5, 'doctor'::text, pruebas.id('en_su_hueco'))$$,
  'reactivarla encima de la nueva: choca y dice con cuál');

select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from public.cambiar_estado_cita(pruebas.id('del_bot'), 2, 'atendida')$$,
  '42501', null, 'el asistente no marca una cita como atendida');
select results_eq($$select resultado, version from public.cambiar_estado_cita(pruebas.id('del_bot'), 2, 'cancelada')$$,
  $$values ('listo'::text, 3)$$, 'pero sí la cancela');
select throws_ok($$select * from public.cambiar_estado_cita(pruebas.id('del_bot'), 3, 'agendada')$$,
  '42501', null, 'y una cancelada ya no la toca');

-- ── La versión la pone la base ───────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$update public.citas set version = 99 where id = pruebas.id('nueva')$$,
  '42501', null, 'nadie escribe la versión: la sube la base');
select results_eq(
  $$with u as (update public.citas set estado = estado where id = pruebas.id('nueva') returning version) select version from u$$,
  $$values (3)$$,
  'un cambio que no cambia nada no la sube');

-- ── Sin la sesión completa, nada ─────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal1');
select throws_ok(
  $$select * from public.mover_cita(pruebas.id('nueva'), 3, pruebas.id('dra_rota'), pruebas.id('sillon_a_norte_1'),
      '2026-10-14 12:00-06', '2026-10-14 12:30-06')$$,
  '42501', null, 'con aal1 no mueve');
select throws_ok($$select * from public.cambiar_estado_cita(pruebas.id('nueva'), 3, 'cancelada')$$,
  '42501', null, 'ni cancela');

select * from finish();
rollback;
