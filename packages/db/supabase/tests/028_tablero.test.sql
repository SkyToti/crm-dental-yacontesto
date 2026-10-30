-- El tablero del dueño (F2.5, docs/PLAN-FASE-2.md). Tres funciones que cuentan en la base, con los permisos de quien
-- llama, y solo para el dueño: las citas e inasistencias por semana, por origen y los pacientes nuevos; la ocupación de
-- cada doctor y sillón; lo cobrado y lo que falta por cobrar. Las semanas son de lunes a domingo en la zona de la
-- sucursal de cada cita: la que empieza el domingo a las 23:30 es de esa semana, aunque en UTC ya sea lunes.
-- Datos ficticios (pruebas/escenario.sql, pruebas.dinero(), la semana del 2 de noviembre de 2026 en A y la del 16 en B,
-- abajo). Lo de B son los casos que encontró la revisión independiente (fe, 29-oct): una cita en el sillón, una sin
-- sillón, un doctor dado de baja con su historia y un horario de domingo; en B, para no mover las cifras de A.
begin;
select plan(32);
select pruebas.escenario();
select pruebas.dinero();

insert into pruebas.ids (nombre) values ('nuevo_1'), ('nuevo_2'), ('nuevo_3'), ('dr_b_baja');
insert into public.pacientes (id, empresa_id, nombre, telefono) values
  (pruebas.id('nuevo_1'), pruebas.id('empresa_a'), 'Paciente Nuevo Uno (ficticio)', '+520000000011'),
  (pruebas.id('nuevo_2'), pruebas.id('empresa_a'), 'Paciente Nuevo Dos (ficticio)', '+520000000012'),
  (pruebas.id('nuevo_3'), pruebas.id('empresa_a'), 'Paciente Nuevo Tres (ficticio)', '+520000000013');

-- Como postgres, sin sesión: el origen queda el que se escribe (privado.sellar_cita solo lo pone con un usuario). La
-- empresa sale de la sucursal, como en pruebas.agendar; el sillón puede ir vacío
create function pg_temp.cita(p_sucursal text, p_doctor text, p_sillon text, p_paciente text, p_desde text, p_hasta text,
                             p_estado text, p_origen text) returns void language sql as $$
  insert into public.citas (empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, rango, estado, origen)
  values (pruebas.id(case when left(p_sucursal, 2) = 'b_' then 'empresa_b' else 'empresa_a' end), pruebas.id(p_sucursal),
          pruebas.id(p_doctor), case when p_sillon is not null then pruebas.id(p_sillon) end, pruebas.id(p_paciente),
          tstzrange((p_desde || '-06')::timestamptz, (p_hasta || '-06')::timestamptz),
          p_estado::public.estado_cita, p_origen::public.origen_cita)
$$;

-- B, la semana del lunes 16 de noviembre: el Dr. B abre también los domingos (dia 7 en isodow; en dow sería 0) y otro
-- doctor ya se fue, pero tiene una cita esa semana
insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra) values
  (pruebas.id('empresa_b'), pruebas.id('dr_b'), pruebas.id('b_sur'), 7, '10:00', '13:00');
insert into public.doctores (id, empresa_id, nombre, activo) values
  (pruebas.id('dr_b_baja'), pruebas.id('empresa_b'), 'Dr. B que se fue (ficticio)', false);
select pg_temp.cita('b_sur', 'dr_b', 'sillon_b_sur_1', 'paciente_b_1', '2026-11-16 09:00', '2026-11-16 10:00', 'en_sillon', 'recepcion');
select pg_temp.cita('b_sur', 'dr_b', null, 'paciente_b_1', '2026-11-16 11:00', '2026-11-16 11:45', 'agendada', 'recepcion');
select pg_temp.cita('b_sur', 'dr_b_baja', 'sillon_b_sur_1', 'paciente_b_1', '2026-11-17 10:00', '2026-11-17 10:30', 'atendida', 'recepcion');
-- La semana del lunes 2 de noviembre
select pg_temp.cita('a_centro', 'dr_centro', 'sillon_a_centro_1', 'paciente_a_1', '2026-11-02 09:00', '2026-11-02 10:00', 'atendida', 'whatsapp');
select pg_temp.cita('a_centro', 'dr_centro', 'sillon_a_centro_2', 'nuevo_1', '2026-11-02 10:00', '2026-11-02 10:30', 'agendada', 'recepcion');
select pg_temp.cita('a_centro', 'dra_rota', 'sillon_a_centro_1', 'paciente_a_2', '2026-11-03 09:00', '2026-11-03 10:00', 'no_llego', 'whatsapp');
select pg_temp.cita('a_centro', 'dra_rota', 'sillon_a_centro_1', 'nuevo_2', '2026-11-03 11:00', '2026-11-03 12:00', 'cancelada', 'doctor');
-- el domingo a las 23:30 de Cuernavaca, que en UTC ya es el lunes 9
select pg_temp.cita('a_norte', 'dra_rota', 'sillon_a_norte_1', 'nuevo_3', '2026-11-08 23:30', '2026-11-09 00:30', 'agendada', 'recepcion');
-- La del 9: la primera cita viva de nuevo_2 (la del 3 se canceló)
select pg_temp.cita('a_centro', 'dr_centro', 'sillon_a_centro_1', 'nuevo_2', '2026-11-09 09:00', '2026-11-09 09:45', 'agendada', 'doctor');

-- ── Las funciones ────────────────────────────────────────────────────────────────────────────────────
select has_function('public', 'tablero_semanas', array['uuid', 'date', 'integer', 'uuid'], 'las cifras por semana');
select has_function('public', 'tablero_ocupacion', array['uuid', 'date', 'date', 'uuid'], 'la ocupación por doctor y sillón');
select has_function('public', 'tablero_dinero', array['uuid', 'date', 'date', 'uuid'], 'lo cobrado y lo que falta');
select is(
  (select bool_and(not p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""'])
   from pg_proc p where p.oid in ('public.tablero_semanas(uuid, date, integer, uuid)'::regprocedure,
                                  'public.tablero_ocupacion(uuid, date, date, uuid)'::regprocedure,
                                  'public.tablero_dinero(uuid, date, date, uuid)'::regprocedure)),
  true, 'las tres corren con los permisos de quien llama, sin escribir, y con search_path vacío');
select is(
  (select count(*)::integer from information_schema.routine_privileges r
   where r.routine_schema = 'public' and r.routine_name like 'tablero\_%' and r.grantee in ('anon', 'PUBLIC')),
  0, 'nadie sin sesión las ejecuta');

-- ── Solo el dueño ────────────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-02')$$, '42501', null,
  'recepción no ve el tablero');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select * from public.tablero_ocupacion(pruebas.id('empresa_a'), '2026-11-02', '2026-11-08')$$, '42501', null,
  'el doctor tampoco');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from public.tablero_dinero(pruebas.id('empresa_a'), '2026-11-02', '2026-11-08')$$, '42501', null,
  'ni el asistente de WhatsApp');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-02')$$, '42501', null,
  'el dueño de B no ve el tablero de A');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select throws_ok($$select * from public.tablero_dinero(pruebas.id('empresa_a'), '2026-11-02', '2026-11-08')$$, '42501', null,
  'ni la dueña sin su segundo factor');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-02', 8, pruebas.id('b_sur'))$$,
  '42501', null, 'la dueña de A no pide una sucursal de B');
select throws_ok($$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-03')$$, '22023', null,
  'la semana empieza en lunes');
select throws_ok($$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-02', 0)$$, '22023', null,
  'y se piden de 1 a 53 semanas');
select throws_ok($$select * from public.tablero_ocupacion(pruebas.id('empresa_a'), '2026-11-08', '2026-11-02')$$, '22023', null,
  'el rango va de la fecha menor a la mayor');

-- ── Por semana ───────────────────────────────────────────────────────────────────────────────────────
select results_eq(
  $$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-09', 2)$$,
  $$values ('2026-11-02'::date, 4, 1, 1, 1, 2, 2, 0, 2), ('2026-11-09'::date, 1, 0, 0, 0, 0, 0, 1, 1)$$,
  'la semana del 2: 4 citas sin la cancelada (con la del domingo 23:30), una atendida, una inasistencia, 2 por WhatsApp y '
  '2 nuevos; la del 9: la del doctor, y nuevo_2, cuya primera cita viva es esa');
select results_eq(
  $$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-09', 2, pruebas.id('a_norte'))$$,
  $$values ('2026-11-02'::date, 1, 0, 0, 0, 0, 1, 0, 1), ('2026-11-09'::date, 0, 0, 0, 0, 0, 0, 0, 0)$$,
  'solo Norte: la del domingo y su paciente nuevo; la semana sin citas va en ceros');
select results_eq(
  $$select * from public.tablero_semanas(pruebas.id('empresa_a'), '2026-10-19', 2)$$,
  $$values ('2026-10-12'::date, 2, 0, 0, 0, 0, 2, 0, 2), ('2026-10-19'::date, 0, 0, 0, 0, 0, 0, 0, 0)$$,
  'en octubre, las dos del escenario y sus dos pacientes, que ya no son nuevos en noviembre');
select is((select count(*)::integer from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-02')), 8,
  'sin decir cuántas, 8 semanas');
select is((select sum(s.citas)::integer from public.tablero_semanas(pruebas.id('empresa_a'), '2026-11-02', 53) s), 6,
  'en un año, las 6 citas vivas de A, ninguna de B');

-- ── La ocupación ─────────────────────────────────────────────────────────────────────────────────────
select set_eq(
  $$select tipo, id, minutos_ocupados, minutos_disponibles
    from public.tablero_ocupacion(pruebas.id('empresa_a'), '2026-11-02', '2026-11-08')$$,
  $$values ('doctor', pruebas.id('dr_centro'), 90, 300), ('doctor', pruebas.id('dra_rota'), 60, 600),
           ('sillon', pruebas.id('sillon_a_centro_1'), 60, null::integer), ('sillon', pruebas.id('sillon_a_centro_2'), 30, null),
           ('sillon', pruebas.id('sillon_a_norte_1'), 60, null)$$,
  'la semana del 2: el Dr. Centro 90 de sus 300 del lunes; la Dra. Rota, solo la del domingo (la inasistencia y la '
  'cancelada no ocupan) de sus 600 del martes y el miércoles; y cada sillón');
select results_eq(
  $$select tipo, id, sucursal_id, minutos_ocupados, minutos_disponibles
    from public.tablero_ocupacion(pruebas.id('empresa_a'), '2026-11-02', '2026-11-08', pruebas.id('a_norte')) order by tipo, id$$,
  $$values ('doctor', pruebas.id('dra_rota'), null::uuid, 60, 300), ('sillon', pruebas.id('sillon_a_norte_1'), pruebas.id('a_norte'), 60, null::integer)$$,
  'solo Norte: la doctora que rota, con su miércoles, y su sillón; el Dr. Centro no atiende ahí');
select results_eq(
  $$select id, minutos_disponibles from public.tablero_ocupacion(pruebas.id('empresa_a'), '2026-12-21', '2026-12-31')
    where tipo = 'doctor' order by nombre$$,
  $$values (pruebas.id('dr_centro'), 300), (pruebas.id('dra_rota'), 1200)$$,
  'con sus vacaciones, el Dr. Centro solo tiene el lunes 21; la doctora, sus dos martes y sus dos miércoles');
select results_eq(
  $$select minutos_disponibles from public.tablero_ocupacion(pruebas.id('empresa_a'), '2026-12-19', '2026-12-19')
    where tipo = 'doctor' and id = pruebas.id('dra_rota')$$,
  $$values (240)$$, 'el sábado de la campaña, la doctora abre 4 horas en Norte');
select is((select string_agg(o.nombre, ', ' order by o.nombre) from public.tablero_ocupacion(pruebas.id('empresa_a'), '2026-11-02', '2026-11-08') o where o.tipo = 'doctor'),
  'Dr. Centro (ficticio), Dra. Rota (ficticia)', 'con el nombre de cada uno');

-- ── El dinero ────────────────────────────────────────────────────────────────────────────────────────
create function pg_temp.hoy() returns date language sql stable as $$ select (now() at time zone 'America/Mexico_City')::date $$;
select results_eq(
  $$select * from public.tablero_dinero(pruebas.id('empresa_a'), pg_temp.hoy() - 1, pg_temp.hoy())$$,
  $$values (1150.00::numeric, 4, 400.00::numeric)$$,
  'cobrados 1,150 en 4 cobros; por cobrar 400 de Ana: los 150 a favor de Luis no restan');
select results_eq(
  $$select * from public.tablero_dinero(pruebas.id('empresa_a'), pg_temp.hoy() - 1, pg_temp.hoy(), pruebas.id('a_norte'))$$,
  $$values (150.00::numeric, 1, 400.00::numeric)$$,
  'solo Norte: lo cobrado de Norte; lo por cobrar es del paciente, de toda la empresa');
select results_eq(
  $$select * from public.tablero_dinero(pruebas.id('empresa_a'), pg_temp.hoy() - 30, pg_temp.hoy() - 1)$$,
  $$values (0::numeric, 0, 400.00::numeric)$$, 'un rango sin cobros, en ceros; lo por cobrar no cambia');
-- Se cancela un cobro: ya no cuenta como cobrado y vuelve a deberse
select pruebas.como(pruebas.id('duena_a'));
select lives_ok($$select public.cancelar_pago(pruebas.id('pago_a_centro_3'), 'Se capturó dos veces (ejemplo)')$$,
  'la dueña cancela un cobro del corte abierto');
select results_eq(
  $$select * from public.tablero_dinero(pruebas.id('empresa_a'), pg_temp.hoy() - 1, pg_temp.hoy())$$,
  $$values (950.00::numeric, 3, 600.00::numeric)$$, 'el cancelado ya no cuenta, y Ana vuelve a deber esos 200');
select pruebas.como(pruebas.id('dueno_b'));
select results_eq(
  $$select * from public.tablero_dinero(pruebas.id('empresa_b'), pg_temp.hoy() - 1, pg_temp.hoy())$$,
  $$values (650.00::numeric, 1, 0.00::numeric)$$, 'el dueño de B ve lo de B: pagado completo');

-- ── Lo que encontró la revisión independiente (B, la semana del 16 de noviembre) ─────────────────────────
select set_eq(
  $$select tipo, id, minutos_ocupados, minutos_disponibles
    from public.tablero_ocupacion(pruebas.id('empresa_b'), '2026-11-16', '2026-11-22')$$,
  $$values ('doctor', pruebas.id('dr_b'), 105, 480), ('doctor', pruebas.id('dr_b_baja'), 30, 0),
           ('sillon', pruebas.id('sillon_b_sur_1'), 90, null::integer)$$,
  'el Dr. B: la cita en el sillón ocupa y la que no tiene sillón también (60 + 45), contra su lunes y su domingo (300 + 180); '
  'el que se fue sale con su cita y sin horario; el sillón, sin la cita que no lo usa');
select results_eq(
  $$select * from public.tablero_semanas(pruebas.id('empresa_b'), '2026-11-16', 1)$$,
  $$values ('2026-11-16'::date, 3, 1, 0, 0, 0, 3, 0, 0)$$,
  'esa semana en B: 3 citas (la del sillón, la sin sillón y la del doctor que se fue), y ningún paciente nuevo');

select * from finish();
rollback;
