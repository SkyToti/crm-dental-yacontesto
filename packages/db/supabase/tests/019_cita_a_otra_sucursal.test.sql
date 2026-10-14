-- Mover una cita a otra sucursal (la holgura de la fase 1, CRM-H1; docs/decisiones/0012). public.mover_cita recibe la
-- sucursal (opcional: sin ella, la cita se queda donde está, como en 1.4). Es la misma cita: conserva su id, su origen y
-- quién la agendó. La mueve quien agenda en las dos sucursales; el doctor tiene que atender en la nueva (o se marca fuera
-- de horario) y el sillón tiene que ser de ella. Realtime revisa cada cambio contra la cita como quedó, así que la
-- pantalla de la sucursal de antes no se enteraba (medido en la nube el 13-oct): cada cambio de sucursal deja un renglón
-- en public.cambios_de_sucursal, que ve solo esa sucursal y viaja en vivo. Datos ficticios (pruebas/escenario.sql); las
-- horas son de Cuernavaca. La doctora que rota atiende martes de 9 a 14 en Centro y miércoles de 9 a 14 en Norte.
begin;
select plan(25);
select pruebas.escenario();

-- Una cita del martes 13 en Norte, con la doctora que rota (ese día atiende en Centro: está fuera de horario en Norte)
select pruebas.nombrar('martes_norte',
  pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-13 10:00', '2026-10-13 10:45', 'a_norte', 'paciente_a_1'));

-- Mueve con la función, como quien esté «del otro lado», con la versión que ve (o la que se le pase)
create function pruebas.mover_a(p_cita text, p_sucursal text, p_doctor text, p_sillon text, p_desde text, p_hasta text,
  p_fuera boolean default false, p_version integer default null)
returns table (resultado text, version integer, choque_por text) language plpgsql as $$
declare
  r record;
  v integer;
begin
  select c.version into v from public.citas c where c.id = pruebas.id(p_cita);
  select * into r from public.mover_cita(
    pruebas.id(p_cita), coalesce(p_version, v), pruebas.id(p_doctor), case when p_sillon is not null then pruebas.id(p_sillon) end,
    (p_desde || '-06')::timestamptz, (p_hasta || '-06')::timestamptz, p_fuera,
    case when p_sucursal is not null then pruebas.id(p_sucursal) end);
  return query select r.resultado, r.version, r.choque_por;
end
$$;
grant execute on function pruebas.mover_a(text, text, text, text, text, text, boolean, integer) to authenticated;

-- ── Quién la cambia de sucursal: quien agenda en las dos ─────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select * from pruebas.mover_a('martes_norte', 'a_centro', 'dra_rota', null, '2026-10-13 10:00', '2026-10-13 10:45')$$,
  '42501', null, 'recepción de Norte no la pasa a Centro: no agenda ahí');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select * from pruebas.mover_a('cita_a_centro', 'a_norte', 'dr_centro', null, '2026-10-12 10:00', '2026-10-12 11:00', true)$$,
  '42501', null, 'el doctor de Centro no pasa una cita de Centro a Norte');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from pruebas.mover_a('cita_a_centro', 'a_norte', 'dr_centro', null, '2026-10-12 10:00', '2026-10-12 11:00')$$,
  '42501', null, 'ni el asistente de WhatsApp de Centro');

select pruebas.como(pruebas.id('doctora_a_rota'));
select results_eq(
  $$select resultado, version from pruebas.mover_a('martes_norte', 'a_centro', 'dra_rota', 'sillon_a_centro_1', '2026-10-13 10:00', '2026-10-13 10:45')$$,
  $$values ('listo'::text, 2)$$,
  'la doctora que rota (agenda en las dos) la pasa a Centro, donde los martes sí atiende');
select pruebas.como_postgres();
select results_eq(
  $$select sucursal_id, sillon_id, doctor_id, origen::text, creada_por from public.citas where id = pruebas.id('martes_norte')$$,
  $$values (pruebas.id('a_centro'), pruebas.id('sillon_a_centro_1'), pruebas.id('dra_rota'), 'recepcion'::text, null::uuid)$$,
  'es la misma cita, ya en Centro y en su sillón: conserva su origen y quién la agendó');
select results_eq(
  $$select de_sucursal, a_sucursal from public.cambios_de_sucursal where cita_id = pruebas.id('martes_norte')$$,
  $$values (pruebas.id('a_norte'), pruebas.id('a_centro'))$$,
  'y deja su renglón: salió de Norte a Centro');
select results_eq(
  $$select usuario_id, campos from public.bitacora
    where tabla = 'public.citas' and operacion = 'cambio' and fila_id = pruebas.id('martes_norte')$$,
  $$values (pruebas.id('doctora_a_rota'), '{sillon_id,sucursal_id,version}'::text[])$$,
  'la bitácora anota el cambio de sucursal, con la doctora');

-- ── Quién ve que salió: la sucursal de antes ─────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty($$select 1 from public.citas where id = pruebas.id('martes_norte')$$, 'recepción de Norte ya no ve la cita');
select results_eq($$select cita_id from public.cambios_de_sucursal where cita_id = pruebas.id('martes_norte')$$,
  $$values (pruebas.id('martes_norte'))$$,
  'pero sí ve que salió de Norte: así su pantalla la quita en vivo');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is_empty($$select 1 from public.cambios_de_sucursal$$, 'el asistente de WhatsApp no ve ninguno');
select pruebas.como(pruebas.id('dueno_b'));
select is_empty($$select 1 from public.cambios_de_sucursal$$, 'ni el dueño de otra empresa');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok(
  $$insert into public.cambios_de_sucursal (empresa_id, cita_id, de_sucursal, a_sucursal)
    values (pruebas.id('empresa_a'), pruebas.id('cita_a_norte'), pruebas.id('a_norte'), pruebas.id('a_centro'))$$,
  '42501', null, 'nadie los escribe por la API: solo el disparador de las citas');

-- ── Lo que revisa al cambiarla: el horario y el sillón de la sucursal nueva, los choques y la versión ──
select throws_ok($$select * from pruebas.mover_a('martes_norte', 'a_norte', 'dra_rota', 'sillon_a_centro_1', '2026-10-14 12:00', '2026-10-14 12:45')$$,
  '22023', 'ese sillón no es de esa sucursal', 'un sillón de Centro no va con una cita de Norte');
select results_eq(
  $$select resultado from pruebas.mover_a('martes_norte', 'a_norte', 'dra_rota', 'sillon_a_norte_1', '2026-10-13 12:00', '2026-10-13 12:45')$$,
  $$values ('fuera_de_horario'::text)$$,
  'en Norte el martes la doctora no atiende: «fuera de horario»');
select results_eq(
  $$select resultado, version from pruebas.mover_a('martes_norte', 'a_norte', 'dra_rota', 'sillon_a_norte_1', '2026-10-14 12:00', '2026-10-14 12:45')$$,
  $$values ('listo'::text, 3)$$,
  'la dueña la regresa a Norte el miércoles, cuando la doctora sí atiende ahí');
select results_eq($$select count(*)::integer from public.cambios_de_sucursal where cita_id = pruebas.id('martes_norte')$$, $$values (2)$$,
  'cada cambio de sucursal, su renglón');
-- El jueves 15 a las 10, el Dr. Centro atiende a Luis en el sillón 2 de Centro (otro paciente: solo choca lo que se prueba)
select pruebas.como_postgres();
select pruebas.nombrar('jueves_centro',
  pruebas.agendar('dr_centro', 'sillon_a_centro_2', '2026-10-15 10:00', '2026-10-15 11:00', 'a_centro', 'paciente_a_2'));
select pruebas.como(pruebas.id('duena_a'));
select results_eq(
  $$select resultado, choque_por from pruebas.mover_a('martes_norte', 'a_centro', 'dra_rota', 'sillon_a_centro_2', '2026-10-15 10:00', '2026-10-15 10:45', true)$$,
  $$values ('choque'::text, 'sillon'::text)$$,
  'en ese sillón de Centro ya hay una cita a esa hora: choca, y no se mueve');
select results_eq(
  $$select resultado, choque_por from pruebas.mover_a('martes_norte', 'a_centro', 'dr_centro', null, '2026-10-15 10:15', '2026-10-15 11:00', true)$$,
  $$values ('choque'::text, 'doctor'::text)$$,
  'con el Dr. Centro a esa hora, choca con su cita');
select results_eq(
  $$select resultado from pruebas.mover_a('martes_norte', 'a_centro', 'dra_rota', null, '2026-10-13 11:00', '2026-10-13 11:45', false, 1)$$,
  $$values ('cambio'::text)$$,
  'con una versión vieja, contesta «cambio» y no la toca');
select results_eq(
  $$select sucursal_id, version from public.citas where id = pruebas.id('martes_norte')$$,
  $$values (pruebas.id('a_norte'), 3)$$,
  'después de los intentos que no entraron, sigue en Norte con la versión 3');

-- ── Sin la sucursal, como en 1.4: se queda donde está y no deja renglón ──────────────────────────────
select results_eq(
  $$select resultado from pruebas.mover_a('martes_norte', null, 'dra_rota', 'sillon_a_norte_1', '2026-10-14 13:00', '2026-10-14 13:45')$$,
  $$values ('listo'::text)$$,
  'sin la sucursal, la mueve dentro de Norte');
select results_eq($$select count(*)::integer from public.cambios_de_sucursal where cita_id = pruebas.id('martes_norte')$$, $$values (2)$$,
  'y no deja otro renglón: no cambió de sucursal');
select results_eq(
  $$select resultado from pruebas.mover_a('martes_norte', 'a_norte', 'dra_rota', 'sillon_a_norte_1', '2026-10-14 13:00', '2026-10-14 13:30')$$,
  $$values ('listo'::text)$$,
  'tampoco si se le pasa la misma sucursal');
select results_eq($$select count(*)::integer from public.cambios_de_sucursal where cita_id = pruebas.id('martes_norte')$$, $$values (2)$$,
  'sigue con sus dos renglones');

-- ── Y el asistente sigue moviendo las suyas como antes ───────────────────────────────────────────────
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq(
  $$select resultado from pruebas.mover_a('cita_a_centro', null, 'dr_centro', 'sillon_a_centro_1', '2026-10-12 12:00', '2026-10-12 13:00')$$,
  $$values ('listo'::text)$$,
  'el asistente de WhatsApp mueve una cita de su sucursal, sin pasarle la sucursal');

select * from finish();
rollback;
