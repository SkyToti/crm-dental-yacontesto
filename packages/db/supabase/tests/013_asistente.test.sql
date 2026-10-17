-- La recepcionista de WhatsApp agenda en el CRM (subfase 1.5; docs/decisiones/0009).
--
-- Las llaves: cada llave abre su propia cuenta de asistente y aquí solo vive su hash. La ve y la revoca el dueño de
-- esa empresa; nadie la da de alta por la API (la emite YaContesto con la llave secreta, al instalar). Revocar apaga
-- la cuenta en la base: desde ese instante el asistente no ve ni agenda nada, aunque su sesión siga abierta. Una
-- llave revocada no revive.
-- Lo que el asistente sabe de los pacientes, y nada más: el id del paciente para agendarle (el mismo teléfono y el
-- mismo nombre es el mismo paciente; si no lo hay, entra un pre-registro) y las próximas citas de un teléfono, sin
-- nombres. Datos ficticios (pruebas/escenario.sql): la llave del asistente de Centro de la empresa A.
begin;
select plan(65);
select pruebas.escenario();

-- Un lunes de dentro de unas semanas, a una hora de Cuernavaca: las citas de un teléfono son las de hoy en adelante,
-- así que estas no pueden ir en fechas fijas como las del escenario. El Dr. Centro atiende los lunes de 9 a 14.
create function pruebas.lunes(p_semanas integer, p_hora text) returns timestamptz language sql stable as $$
  select ((date_trunc('week', now() at time zone 'America/Mexico_City') + make_interval(weeks => p_semanas))::date
          + p_hora::time) at time zone 'America/Mexico_City'
$$;
grant execute on function pruebas.lunes(integer, text) to authenticated;

-- ── Las llaves: las ve el dueño de esa empresa, y el asistente solo la suya ─────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select results_eq(
  $$select id, usuario_id, prefijo, revocada_en from public.llaves_asistente$$,
  $$values (pruebas.id('llave_a_centro'), pruebas.id('asistente_a_centro'),
            'crm1.' || left(replace(pruebas.id('llave_a_centro')::text, '-', ''), 8), null::timestamptz)$$,
  'la dueña ve la llave del asistente de su empresa: su prefijo, la cuenta que abre y que está vigente');
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq($$select id from public.llaves_asistente$$, $$values (pruebas.id('llave_a_centro'))$$,
  'el asistente ve solo la suya');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty('select 1 from public.llaves_asistente', 'recepción no ve llaves');
select pruebas.como(pruebas.id('doctor_a_centro'));
select is_empty('select 1 from public.llaves_asistente', 'el doctor tampoco');
select pruebas.como(pruebas.id('dueno_b'));
select is_empty('select 1 from public.llaves_asistente', 'ni el dueño de otra empresa');
select is_empty(
  $$update public.llaves_asistente set revocada_en = now() where id = pruebas.id('llave_a_centro') returning id$$,
  'y no la revoca');

-- ── Nadie las da de alta, las cambia ni las borra por la API ─────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok(
  $$insert into public.llaves_asistente (id, empresa_id, usuario_id, prefijo, hash)
    values (gen_random_uuid(), pruebas.id('empresa_a'), pruebas.id('asistente_a_centro'), 'crm1.00000000', repeat('0', 64))$$,
  '42501', 'permission denied for table llaves_asistente', 'la dueña no da de alta llaves: las emite YaContesto con la llave secreta');
select throws_ok($$update public.llaves_asistente set hash = repeat('1', 64)$$, '42501', null, 'nadie cambia el hash');
select throws_ok($$update public.llaves_asistente set usuario_id = pruebas.id('recepcion_a_norte')$$, '42501', null,
  'ni la cuenta que abre');
select throws_ok($$delete from public.llaves_asistente$$, '42501', null, 'ni la borra');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is_empty($$update public.llaves_asistente set revocada_en = now() returning id$$,
  'el asistente no revoca su llave');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty($$update public.llaves_asistente set revocada_en = now() returning id$$, 'recepción tampoco');

-- ── El paciente para una cita de WhatsApp: el mismo teléfono y el mismo nombre es el mismo paciente ──
select pruebas.como(pruebas.id('asistente_a_centro'));
select is(public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000002', '  luis perez   SOTO '),
  pruebas.id('paciente_a_2'),
  'con el teléfono de Luis y su nombre (sin acentos, en mayúsculas, con espacios de más) es Luis: no lo duplica');
select lives_ok(
  $$select pruebas.nombrar('pre_hermana',
      public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000002', 'Sofía Pérez Soto'))$$,
  'con el mismo teléfono y otro nombre (la familia lo comparte), da de alta un pre-registro');
select lives_ok(
  $$select pruebas.nombrar('pre_nuevo',
      public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000077', '  Carla   Núñez '))$$,
  'con un teléfono nuevo, también');
select is(public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000077', 'carla nuñez'), pruebas.id('pre_nuevo'),
  'y la segunda vez es el mismo paciente');
select isnt(public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000088', 'Luis Pérez Soto'), pruebas.id('paciente_a_2'),
  'el mismo nombre con otro teléfono no es Luis: entra otro pre-registro (recepción ve el aviso de duplicado al completarlo)');
select is_empty('select 1 from public.pacientes', 'el asistente sigue sin leer pacientes, ni los que él dio de alta');
select is(pg_get_function_result('public.paciente_del_asistente(uuid, text, text)'::regprocedure), 'uuid',
  'la función devuelve solo el id');
select pruebas.como_postgres();
select results_eq(
  $$select nombre, telefono, pre_registro, creado_por from public.pacientes
    where id in (pruebas.id('pre_hermana'), pruebas.id('pre_nuevo')) order by nombre$$,
  $$values ('Carla Núñez'::text, '+520000000077'::text, true, pruebas.id('asistente_a_centro')),
           ('Sofía Pérez Soto', '+520000000002', true, pruebas.id('asistente_a_centro'))$$,
  'entran como pre-registro: el nombre limpio, el teléfono y quién los dio de alta');
select is((select pre_registro from public.pacientes where id = pruebas.id('paciente_a_2')), false,
  'el paciente que ya existía no se marca');
select is(
  (select usuario_id from public.bitacora
   where tabla = 'public.pacientes' and fila_id = pruebas.id('pre_nuevo') and operacion = 'alta'),
  pruebas.id('asistente_a_centro'),
  'la bitácora anota el alta del pre-registro con el asistente');

select pruebas.como_postgres();
update public.pacientes set activo = false where id = pruebas.id('paciente_a_1');
select pruebas.como(pruebas.id('asistente_a_centro'));
select isnt(public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000001', 'Ana González Ruiz'), pruebas.id('paciente_a_1'),
  'a una paciente archivada no le agenda encima: entra un pre-registro y recepción decide');
select throws_ok($$select public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000078', '   ')$$,
  '22023', null, 'sin nombre no hay pre-registro');
select throws_ok($$select public.paciente_del_asistente(pruebas.id('empresa_a'), '7771234567', 'Sin Lada (ficticia)')$$,
  '22023', null, 'el teléfono llega en E.164: lo normaliza la función de Vercel');
select throws_ok($$select public.paciente_del_asistente(pruebas.id('empresa_b'), '+520000000078', 'Otra Empresa')$$,
  '42501', null, 'el asistente de A no da de alta pacientes en B');
select pruebas.como(pruebas.id('asistente_a_centro'), 'aal1');
select throws_ok($$select public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000078', 'Sin Sesión')$$,
  '42501', null, 'sin la sesión completa, nada');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000078', 'Por Recepción')$$,
  '42501', null, 'recepción no usa esta puerta: da de alta pacientes con su formulario');
select isnt_empty(
  $$update public.pacientes set fecha_nacimiento = '1990-05-03', pre_registro = false
    where id = pruebas.id('pre_nuevo') returning id$$,
  'recepción completa el pre-registro y le quita la marca');

-- ── Las próximas citas de un teléfono: las agendadas, de hoy en adelante, en sus sucursales, sin nombres ──
select pruebas.como_postgres();
insert into pruebas.ids (nombre) values
  ('futura_centro'), ('futura_norte'), ('pasada_centro'), ('cancelada_centro'), ('de_otro_telefono');
insert into public.citas (id, empresa_id, sucursal_id, doctor_id, paciente_id, servicio_id, rango, estado) values
  (pruebas.id('futura_centro'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('paciente_a_2'), pruebas.id('limpieza_a'), tstzrange(pruebas.lunes(5, '10:00'), pruebas.lunes(5, '10:45')), 'agendada'),
  (pruebas.id('futura_norte'), pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'),
   pruebas.id('paciente_a_2'), null, tstzrange(pruebas.lunes(6, '10:00'), pruebas.lunes(6, '10:30')), 'agendada'),
  (pruebas.id('pasada_centro'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('paciente_a_2'), null, tstzrange('2025-01-06 10:00-06', '2025-01-06 10:30-06'), 'agendada'),
  (pruebas.id('cancelada_centro'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('paciente_a_2'), null, tstzrange(pruebas.lunes(7, '10:00'), pruebas.lunes(7, '10:30')), 'cancelada'),
  (pruebas.id('de_otro_telefono'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('paciente_a_1'), null, tstzrange(pruebas.lunes(5, '11:00'), pruebas.lunes(5, '11:30')), 'agendada');

select pruebas.como(pruebas.id('asistente_a_centro'));
select lives_ok(
  $$select pruebas.nombrar('de_la_hermana', (select cita_id from public.agendar_cita(pruebas.id('a_centro'), pruebas.id('dr_centro'),
      null, pruebas.id('pre_hermana'), null, pruebas.lunes(5, '12:00'), pruebas.lunes(5, '12:30'))))$$,
  'el asistente le agenda a la hermana (un pre-registro) en Centro, sin sillón');
select results_eq(
  $$select cita_id, servicio from public.citas_del_telefono(pruebas.id('empresa_a'), '+520000000002')$$,
  $$values (pruebas.id('futura_centro'), 'Limpieza'::text), (pruebas.id('de_la_hermana'), null::text)$$,
  'las próximas citas del teléfono que comparten Luis y su hermana, en orden: ni la de Norte (no es su sucursal), ni la pasada, ni la cancelada, ni la de otro teléfono');
select results_eq(
  $$select version, inicio, fin from public.citas_del_telefono(pruebas.id('empresa_a'), '+520000000002')
    where cita_id = pruebas.id('futura_centro')$$,
  $$values (1, pruebas.lunes(5, '10:00'), pruebas.lunes(5, '10:45'))$$,
  'cada una con su versión y sus horas');
select is(pg_get_function_result('public.citas_del_telefono(uuid, text)'::regprocedure),
  'TABLE(cita_id uuid, version integer, inicio timestamp with time zone, fin timestamp with time zone, servicio text)',
  'y sin nombres: el id, la versión, las horas y el servicio');
select is_empty($$select 1 from public.citas_del_telefono(pruebas.id('empresa_a'), '+520000000099')$$,
  'un teléfono sin pacientes: nada');
select throws_ok($$select 1 from public.citas_del_telefono(pruebas.id('empresa_b'), '+520000000003')$$,
  '42501', null, 'en otra empresa, nada');
select pruebas.como(pruebas.id('asistente_a_centro'), 'aal1');
select throws_ok($$select 1 from public.citas_del_telefono(pruebas.id('empresa_a'), '+520000000002')$$,
  '42501', null, 'sin la sesión completa, nada');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select 1 from public.citas_del_telefono(pruebas.id('empresa_a'), '+520000000002')$$,
  '42501', null, 'recepción no la usa: ella ve la ficha del paciente');

-- ── Lo que el bot le dice al paciente de la clínica (F2.2; docs/decisiones/0015) ──────────────────────
-- La frontera no cambió: el asistente ya leía el catálogo y a los doctores de su empresa (003_lecturas_por_puesto), y la
-- puerta solo deja ver una parte. Estas dos fijan las columnas de las que ahora depende el bot, para que cerrarlas (D6:
-- quién ve los precios) ponga esto en rojo y se decida a propósito.
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq(
  $$select nombre, duracion_min, precio::text from public.servicios order by nombre$$,
  $$values ('Limpieza'::text, 45, '600.00'::text)$$,
  'el asistente lee el catálogo de su empresa con su duración y su precio exacto (la puerta se lo dice al paciente)');
select results_eq(
  $$select nombre from public.doctores order by nombre$$,
  $$values ('Dr. Centro (ficticio)'::text), ('Dra. Rota (ficticia)')$$,
  'y el nombre de los doctores de su empresa (con el que confirma la cita), no los de otra');

-- ── El recordatorio del día anterior (F2.3; docs/decisiones/0016): la frontera crece ────────────────
-- Para mandarlo, la recepcionista de WhatsApp necesita el teléfono y el primer nombre de quien tiene cita MAÑANA en su
-- sucursal (decisión de Diego, 16-oct-2026: las familias comparten teléfono, y sin el nombre a la mamá le llegaría «tu
-- cita» por la del hijo). Solo eso, y solo de mañana: la base decide cuál es mañana, en la hora de la sucursal, así que
-- con una llave robada salen los de un día a la vez, nunca los de toda la agenda.
select pruebas.como_postgres();
create function pruebas.dentro_de(p_dias integer, p_hora text) returns timestamptz language sql stable as $$
  select (((now() at time zone 'America/Mexico_City')::date + p_dias) + p_hora::time) at time zone 'America/Mexico_City'
$$;
grant execute on function pruebas.dentro_de(integer, text) to authenticated;
insert into pruebas.ids (nombre) values
  ('sin_telefono'), ('manana_luis'), ('manana_carla'), ('manana_norte'), ('pasado_manana'), ('manana_cancelada'),
  ('manana_sin_telefono'), ('manana_b');
insert into public.pacientes (id, empresa_id, nombre) values
  (pruebas.id('sin_telefono'), pruebas.id('empresa_a'), 'Sin Teléfono (ficticio)');
insert into public.citas (id, empresa_id, sucursal_id, doctor_id, paciente_id, rango, estado) values
  (pruebas.id('manana_luis'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('paciente_a_2'),
   tstzrange(pruebas.dentro_de(1, '10:00'), pruebas.dentro_de(1, '10:45')), 'agendada'),
  (pruebas.id('manana_carla'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('pre_nuevo'),
   tstzrange(pruebas.dentro_de(1, '11:00'), pruebas.dentro_de(1, '11:30')), 'agendada'),
  (pruebas.id('manana_norte'), pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'), pruebas.id('paciente_a_2'),
   tstzrange(pruebas.dentro_de(1, '12:00'), pruebas.dentro_de(1, '12:30')), 'agendada'),
  (pruebas.id('pasado_manana'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('paciente_a_2'),
   tstzrange(pruebas.dentro_de(2, '10:00'), pruebas.dentro_de(2, '10:30')), 'agendada'),
  (pruebas.id('manana_cancelada'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('pre_hermana'),
   tstzrange(pruebas.dentro_de(1, '12:00'), pruebas.dentro_de(1, '12:30')), 'cancelada'),
  (pruebas.id('manana_sin_telefono'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('sin_telefono'),
   tstzrange(pruebas.dentro_de(1, '13:00'), pruebas.dentro_de(1, '13:30')), 'agendada'),
  (pruebas.id('manana_b'), pruebas.id('empresa_b'), pruebas.id('b_sur'), pruebas.id('dr_b'), pruebas.id('paciente_b_1'),
   tstzrange(pruebas.dentro_de(1, '10:00'), pruebas.dentro_de(1, '10:30')), 'agendada');

select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq(
  $$select cita_id, telefono, nombre from public.citas_por_recordar(pruebas.id('empresa_a'))$$,
  $$values (pruebas.id('manana_luis'), '+520000000002'::text, 'Luis'::text), (pruebas.id('manana_carla'), '+520000000077', 'Carla')$$,
  'las citas de mañana de su sucursal, en orden, con el teléfono y solo el primer nombre: ni la de Norte, ni la de pasado mañana, ni la cancelada, ni la de un paciente sin teléfono, ni las de otra empresa');
select results_eq(
  $$select version, inicio, fin from public.citas_por_recordar(pruebas.id('empresa_a')) where cita_id = pruebas.id('manana_luis')$$,
  $$values (1, pruebas.dentro_de(1, '10:00'), pruebas.dentro_de(1, '10:45'))$$,
  'cada una con su versión y sus horas');
select is(pg_get_function_result('public.citas_por_recordar(uuid)'::regprocedure),
  'TABLE(cita_id uuid, version integer, inicio timestamp with time zone, fin timestamp with time zone, telefono text, nombre text)',
  'del paciente, solo el teléfono y el primer nombre');
select is_empty('select 1 from public.pacientes', 'y sigue sin leer pacientes');
select throws_ok($$select 1 from public.citas_por_recordar(pruebas.id('empresa_b'))$$, '42501', null, 'en otra empresa, nada');
select pruebas.como(pruebas.id('asistente_a_centro'), 'aal1');
select throws_ok($$select 1 from public.citas_por_recordar(pruebas.id('empresa_a'))$$, '42501', null, 'sin la sesión completa, nada');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select 1 from public.citas_por_recordar(pruebas.id('empresa_a'))$$, '42501', null,
  'recepción no la usa: ve la agenda con los nombres');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select 1 from public.citas_por_recordar(pruebas.id('empresa_a'))$$, '42501', null,
  'ni la dueña: es solo para mandar el recordatorio');

select pruebas.como(pruebas.id('asistente_a_centro'));
select is(public.recordatorio_de_cita(pruebas.id('manana_luis'), 1, true), 'listo', 'aparta el recordatorio de Luis antes de mandarlo');
select results_eq($$select cita_id from public.citas_por_recordar(pruebas.id('empresa_a'))$$, $$values (pruebas.id('manana_carla'))$$,
  'la que ya tiene su recordatorio deja de salir');
select results_eq($$select resultado from public.confirmar_cita(pruebas.id('manana_carla'), 1, 'confirmada')$$, $$values ('listo'::text)$$,
  'Carla confirma por WhatsApp');
select is_empty($$select 1 from public.citas_por_recordar(pruebas.id('empresa_a'))$$, 'y la que ya confirmó, tampoco');

-- ── El dinero (F2.4; docs/decisiones/0017): la frontera no crece. Ni presupuestos, ni cobros, ni saldos, ni la caja ──
select pruebas.como_postgres();
select pruebas.dinero();
select pruebas.como(pruebas.id('asistente_a_centro'));
select is_empty(
  $$select 'presupuestos' from public.presupuestos union all select 'partidas' from public.partidas
    union all select 'firmas' from public.presupuesto_firmas union all select 'pagos' from public.pagos
    union all select 'cortes' from public.cortes$$,
  'el asistente no ve dinero: ni presupuestos, ni sus firmas, ni cobros, ni cortes');
select throws_ok($$select * from public.saldo_del_paciente(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni pide un saldo');
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_1'), pruebas.id('a_centro'), '100.00', 'efectivo')$$,
  '42501', null, 'ni cobra');

-- ── La dueña revoca la llave: la cuenta se apaga en la base, y la llave no revive ────────────────────
select pruebas.como(pruebas.id('duena_a'));
select results_eq(
  $$update public.llaves_asistente set revocada_en = '2000-01-01' where id = pruebas.id('llave_a_centro')
    returning revocada_en = now(), revocada_por$$,
  $$values (true, pruebas.id('duena_a'))$$,
  'la dueña la revoca: la base pone la hora y quién, aunque se mande otra cosa');
select pruebas.como_postgres();
select is((select activo from public.miembros where usuario_id = pruebas.id('asistente_a_centro')), false,
  'y la cuenta del asistente queda apagada');
select results_eq(
  $$select tabla, usuario_id, campos from public.bitacora
    where operacion = 'cambio'
      and ((tabla = 'public.llaves_asistente' and fila_id = pruebas.id('llave_a_centro'))
        or (tabla = 'public.miembros' and fila_id = pruebas.id('asistente_a_centro')))
    order by tabla$$,
  $$values ('public.llaves_asistente'::text, pruebas.id('duena_a'), array['revocada_en', 'revocada_por']),
           ('public.miembros', pruebas.id('duena_a'), array['activo'])$$,
  'la bitácora anota las dos cosas con la dueña');

select pruebas.como(pruebas.id('asistente_a_centro'));
select is_empty('select 1 from public.citas', 'desde ese instante el asistente no ve la agenda, aunque su sesión siga abierta');
select throws_ok(
  $$select * from public.agendar_cita(pruebas.id('a_centro'), pruebas.id('dr_centro'), null, pruebas.id('paciente_a_2'), null,
      pruebas.lunes(5, '13:00'), pruebas.lunes(5, '13:30'))$$,
  '42501', null, 'ni agenda');
select throws_ok($$select public.paciente_del_asistente(pruebas.id('empresa_a'), '+520000000002', 'Luis Pérez Soto')$$,
  '42501', null, 'ni busca pacientes');
select results_eq($$select activo from public.miembros where usuario_id = pruebas.id('asistente_a_centro')$$,
  $$values (false)$$,
  'su propio renglón le dice que está apagada (así lo sabe la función de Vercel)');

select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$update public.llaves_asistente set revocada_en = null where id = pruebas.id('llave_a_centro')$$,
  '42501', 'una llave revocada no revive', 'una llave revocada no revive');
select pruebas.como_postgres();
select throws_ok($$update public.llaves_asistente set revocada_en = null where id = pruebas.id('llave_a_centro')$$,
  '42501', 'una llave revocada no revive', 'ni con la llave maestra');
-- Una llave vigente de otra cuenta (el asistente de Norte), para que la llave de servicio choque con su permiso y no
-- con «no revive»
insert into pruebas.ids (nombre) values ('asistente_a_norte'), ('llave_a_norte');
insert into auth.users (id, email) values (pruebas.id('asistente_a_norte'), 'asistente_a_norte@ejemplo.test');
insert into public.miembros (empresa_id, usuario_id, puesto) values (pruebas.id('empresa_a'), pruebas.id('asistente_a_norte'), 'asistente');
insert into public.llaves_asistente (id, empresa_id, usuario_id, prefijo, hash) values
  (pruebas.id('llave_a_norte'), pruebas.id('empresa_a'), pruebas.id('asistente_a_norte'),
   'crm1.' || left(replace(pruebas.id('llave_a_norte')::text, '-', ''), 8), md5('otra llave') || md5('ficticia'));
select set_config('role', 'service_role', true);
select isnt_empty($$select 1 from public.llaves_asistente where id = pruebas.id('llave_a_norte')$$,
  'la llave de servicio lee las llaves (para emitirlas y revisarlas)');
select throws_ok($$update public.llaves_asistente set revocada_en = now() where id = pruebas.id('llave_a_norte')$$,
  '42501', 'permission denied for table llaves_asistente',
  'pero no las cambia: revocar es del dueño');

select * from finish();
rollback;
