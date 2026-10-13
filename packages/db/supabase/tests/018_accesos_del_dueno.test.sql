-- Recuperar el acceso sin llamar a YaContesto (la holgura de la fase 1, CRM-H1; docs/decisiones/0012).
--
-- La baja: el dueño da de baja y reactiva a doctores y recepción (miembros.activo). Las funciones de permisos ya revisan
-- `activo`, así que desde ese instante la persona no ve ni hace nada, aunque su sesión siga abierta (como la llave
-- revocada del asistente). A otro dueño lo da de baja YaContesto; al asistente se le revoca su llave.
-- Restablecer: la contraseña olvidada o el código de la app perdido los cambia la función de Vercel con la llave secreta
-- (en Supabase Auth), pero antes el dueño deja su renglón en public.restablecimientos con su token: la regla por fila
-- decide si puede (alguien activo de su equipo, que no es él ni el asistente y que no trabaja en otra clínica) y el
-- disparador de la bitácora lo anota con su nombre. Datos ficticios (pruebas/escenario.sql).
begin;
select plan(35);
select pruebas.escenario();

-- Un segundo dueño en A y alguien que trabaja en A y en B (lo da de alta YaContesto: aquí, como postgres)
insert into pruebas.ids (nombre) values ('segundo_dueno_a'), ('en_dos_clinicas');
insert into auth.users (id, email)
select i.id, i.nombre || '@ejemplo.test' from pruebas.ids i where i.nombre in ('segundo_dueno_a', 'en_dos_clinicas');
insert into public.miembros (empresa_id, usuario_id, puesto, nombre) values
  (pruebas.id('empresa_a'), pruebas.id('segundo_dueno_a'), 'dueno', 'Segundo dueño (ficticio)'),
  (pruebas.id('empresa_a'), pruebas.id('en_dos_clinicas'), 'recepcion', 'En dos clínicas (ficticia)'),
  (pruebas.id('empresa_b'), pruebas.id('en_dos_clinicas'), 'recepcion', 'En dos clínicas (ficticia)');

-- Cuántos renglones cambió una baja (o una reactivación) hecha por quien esté «del otro lado»
create function pruebas.activo(p_usuario text, p_activo boolean, p_empresa text default 'empresa_a') returns bigint
language sql as $$
  with u as (
    update public.miembros m set activo = p_activo
    where m.empresa_id = pruebas.id(p_empresa) and m.usuario_id = pruebas.id(p_usuario)
    returning 1)
  select count(*) from u
$$;
-- Un restablecimiento, como lo pide la función de Vercel con el token del dueño
create function pruebas.restablecer(p_usuario text, p_que text, p_empresa text default 'empresa_a') returns void
language sql as $$
  insert into public.restablecimientos (empresa_id, usuario_id, que)
  values (pruebas.id(p_empresa), pruebas.id(p_usuario), p_que)
$$;
grant execute on function pruebas.activo(text, boolean, text), pruebas.restablecer(text, text, text) to authenticated;

-- ── La baja: desde ese instante no ve ni hace nada, aunque su sesión siga abierta ────────────────────
select pruebas.como(pruebas.id('duena_a'));
select is(pruebas.activo('recepcion_a_norte', false), 1::bigint, 'la dueña da de baja a recepción de Norte');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty('select id from public.citas', 'con su sesión abierta, recepción de Norte ya no ve la agenda');
select is_empty($$select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')$$, 'ni tiene sucursales');
select throws_ok(
  $$select public.agendar_cita(pruebas.id('a_norte'), pruebas.id('dra_rota'), null, pruebas.id('paciente_a_2'), null,
                               '2026-10-21 16:00+00', '2026-10-21 16:30+00', true)$$,
  '42501', null, 'ni agenda');
select results_eq(
  $$select activo from public.miembros where usuario_id = auth.uid()$$, $$values (false)$$,
  'pero ve su propio renglón: así la app le dice que la dieron de baja');
select pruebas.como_postgres();
select results_eq(
  $$select usuario_id, campos from public.bitacora
    where tabla = 'public.miembros' and operacion = 'cambio' and fila_id = pruebas.id('recepcion_a_norte')$$,
  $$values (pruebas.id('duena_a'), '{activo}'::text[])$$,
  'la bitácora anota la baja, con la dueña');

select pruebas.como(pruebas.id('duena_a'));
select is(pruebas.activo('recepcion_a_norte', true), 1::bigint, 'la dueña la reactiva');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select set_eq('select id from public.citas', array[pruebas.id('cita_a_norte')], 'y recepción de Norte vuelve a ver su agenda');

select pruebas.como(pruebas.id('duena_a'));
select is(pruebas.activo('doctor_a_centro', false), 1::bigint, 'la dueña da de baja a un doctor');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'y el doctor ya no abre el expediente');
select pruebas.como(pruebas.id('duena_a'));
select is(pruebas.activo('doctor_a_centro', true), 1::bigint, 'y lo reactiva');

-- ── Quién no da de baja, ni a quién ──────────────────────────────────────────────────────────────────
select is(pruebas.activo('segundo_dueno_a', false), 0::bigint, 'la dueña no da de baja a otro dueño: lo hace YaContesto');
select is(pruebas.activo('asistente_a_centro', false), 0::bigint, 'ni al asistente: a él se le revoca su llave');
select is(pruebas.activo('duena_a', false), 0::bigint, 'ni a sí misma');
-- a doctor, no a dueño: a dueño también lo frenaría la regla; a doctor, solo el permiso de la columna
select throws_ok(
  $$update public.miembros set puesto = 'doctor' where usuario_id = pruebas.id('recepcion_a_norte')$$, '42501', null,
  'y no cambia el puesto de nadie: solo da de baja y reactiva');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is(pruebas.activo('doctor_a_centro', false), 0::bigint, 'recepción no da de baja a nadie');
select is(pruebas.activo('recepcion_a_norte', false), 0::bigint, 'ni a sí misma');
select pruebas.como(pruebas.id('dueno_b'));
select is(pruebas.activo('recepcion_a_norte', false), 0::bigint, 'el dueño de otra empresa no da de baja en A');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select is(pruebas.activo('recepcion_a_norte', false), 0::bigint, 'la dueña sin el segundo factor tampoco');

-- ── Restablecer: el renglón del dueño, que decide la base y anota la bitácora ────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select lives_ok($$select pruebas.restablecer('recepcion_a_norte', 'codigo')$$,
  'la dueña restablece el código de la app de recepción de Norte');
select lives_ok($$select pruebas.restablecer('doctor_a_centro', 'contrasena')$$, 'y la contraseña de un doctor');
select lives_ok($$select pruebas.restablecer('segundo_dueno_a', 'contrasena')$$, 'y la de otro dueño de su clínica');
select pruebas.como_postgres();
select results_eq(
  $$select r.usuario_id, r.que, r.hecho_por, b.usuario_id
    from public.restablecimientos r
    join public.bitacora b on b.tabla = 'public.restablecimientos' and b.operacion = 'alta' and b.fila_id = r.id
    where r.usuario_id = pruebas.id('recepcion_a_norte')$$,
  $$values (pruebas.id('recepcion_a_norte'), 'codigo'::text, pruebas.id('duena_a'), pruebas.id('duena_a'))$$,
  'el renglón dice a quién, qué y quién lo hizo, y la bitácora lo anota con la dueña');

select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select pruebas.restablecer('duena_a', 'codigo')$$, '42501', null, 'la dueña no se restablece a sí misma');
select throws_ok($$select pruebas.restablecer('asistente_a_centro', 'contrasena')$$, '42501', null,
  'ni al asistente: su contraseña y su código viajan en su llave');
select throws_ok($$select pruebas.restablecer('baja_a', 'contrasena')$$, '42501', null, 'ni a alguien dado de baja');
select throws_ok($$select pruebas.restablecer('recepcion_b', 'codigo')$$, '42501', null, 'ni a alguien de otra clínica');
select throws_ok($$select pruebas.restablecer('en_dos_clinicas', 'contrasena')$$, '42501', null,
  'ni a quien también trabaja en otra clínica: su cuenta es una sola, y ese dueño no manda en la otra');
select throws_ok(
  $$insert into public.restablecimientos (empresa_id, usuario_id, que, hecho_por)
    values (pruebas.id('empresa_a'), pruebas.id('recepcion_a_norte'), 'codigo', pruebas.id('segundo_dueno_a'))$$,
  '42501', null, 'quién lo hizo lo pone la base, no quien escribe');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select pruebas.restablecer('doctor_a_centro', 'contrasena')$$, '42501', null, 'recepción no restablece a nadie');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select pruebas.restablecer('recepcion_a_norte', 'codigo')$$, '42501', null,
  'el dueño de otra empresa no restablece en A');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select throws_ok($$select pruebas.restablecer('recepcion_a_norte', 'codigo')$$, '42501', null, 'ni la dueña sin el segundo factor');

-- ── Quién los ve, y que no se cambian ────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('dueno_b'));
select is_empty('select 1 from public.restablecimientos', 'el dueño de otra empresa no ve los de A');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty('select 1 from public.restablecimientos', 'recepción no los ve, ni el suyo');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$update public.restablecimientos set que = 'contrasena'$$, '42501', null,
  'nadie cambia un restablecimiento: queda como pasó');

select * from finish();
rollback;
