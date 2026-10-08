-- El alta de personal (subfase 1.2; docs/decisiones/0005 y 0006). La cuenta la crea la función de Vercel con
-- la llave de servicio; el alta en la empresa la hace public.alta_de_personal con los permisos de quien la
-- llama, así que la decide la base y la bitácora anota al dueño. El dueño da de alta doctores y recepción;
-- a otro dueño y al asistente de WhatsApp los da de alta YaContesto, con la llave, al instalar.
-- Datos ficticios (pruebas/escenario.sql).
begin;
select plan(21);
select pruebas.escenario();

-- Las cuentas recién creadas (lo que hace la función de Vercel) y una ficha de doctor sin usuario
insert into pruebas.ids (nombre) values ('nueva_recepcion'), ('nuevo_doctor'), ('intento'), ('ficha_libre');
insert into auth.users (id, email)
select i.id, i.nombre || '@ejemplo.test' from pruebas.ids i where i.nombre in ('nueva_recepcion', 'nuevo_doctor', 'intento');
insert into public.doctores (id, empresa_id, nombre, cedula, especialidad) values
  (pruebas.id('ficha_libre'), pruebas.id('empresa_a'), 'Dra. Nueva (ficticia)', '1112223', 'Odontología general');

-- Da de alta, como quien esté «del otro lado», a una de las cuentas de arriba en la empresa A
create function pruebas.alta(p_usuario text, p_puesto text, p_sucursales text[], p_doctor text default null,
                             p_nombre text default 'Persona nueva (ficticia)', p_empresa text default 'empresa_a')
returns void language sql as $$
  select public.alta_de_personal(
    pruebas.id(p_empresa), pruebas.id(p_usuario), p_nombre, p_puesto::public.puesto,
    (select coalesce(array_agg(pruebas.id(s)), '{}') from unnest(p_sucursales) s),
    case when p_doctor is not null then pruebas.id(p_doctor) end)
$$;
grant execute on function pruebas.alta(text, text, text[], text, text, text) to anon, authenticated;

-- ── La dueña da de alta a una recepcionista y a un doctor con su ficha ───────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select lives_ok($$select pruebas.alta('nueva_recepcion', 'recepcion', '{a_norte}', p_nombre => 'Recepción nueva (ficticia)')$$,
  'la dueña da de alta a una recepcionista en Norte');
select pruebas.como(pruebas.id('nueva_recepcion'));
select set_eq('select id from public.citas', array[pruebas.id('cita_a_norte')],
  'la recepcionista nueva ve la agenda de Norte, y nada de Centro');
select pruebas.como_postgres();
select results_eq(
  $$select nombre, puesto::text, activo from public.miembros where usuario_id = pruebas.id('nueva_recepcion')$$,
  $$values ('Recepción nueva (ficticia)'::text, 'recepcion'::text, true)$$,
  'queda en el equipo con su nombre, su puesto y activa');
select results_eq(
  $$select usuario_id from public.bitacora
    where tabla = 'public.miembros' and operacion = 'alta' and fila_id = pruebas.id('nueva_recepcion')$$,
  $$values (pruebas.id('duena_a'))$$,
  'la bitácora anota que la dio de alta la dueña');

select pruebas.como(pruebas.id('duena_a'));
select lives_ok($$select pruebas.alta('nuevo_doctor', 'doctor', '{a_centro}', 'ficha_libre')$$,
  'la dueña da de alta a un doctor y le liga su ficha');
select pruebas.como_postgres();
select is((select usuario_id from public.doctores where id = pruebas.id('ficha_libre')), pruebas.id('nuevo_doctor'),
  'la ficha queda ligada a su usuario');
select pruebas.como(pruebas.id('nuevo_doctor'));
select lives_ok(
  $$select privado.escribir_nota(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Nota del doctor nuevo (ficticia).')$$,
  'con su ficha, el doctor nuevo ya escribe en el expediente');

-- ── Quién no da de alta ──────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{a_norte}')$$, '42501', null,
  'recepción no da de alta personal');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{a_norte}')$$, '42501', null,
  'el dueño de otra empresa no da de alta en A');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{a_norte}')$$, '42501', null,
  'la dueña sin el segundo factor tampoco');
select pruebas.como(pruebas.id('duena_a'), 'aal2', '{"contrasena_temporal": true}');
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{a_norte}')$$, '42501', null,
  'ni con su contraseña temporal');
select pruebas.como_anonimo();
select throws_ok(
  $$select public.alta_de_personal(gen_random_uuid(), gen_random_uuid(), 'Sin sesión', 'recepcion', '{}', null)$$,
  '42501', null, 'sin sesión no se puede ni llamar a la función');

-- ── Lo que no entra por aquí ─────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select pruebas.alta('intento', 'dueno', '{a_norte}')$$, '42501', null,
  'otro dueño no se da de alta desde la app: lo hace YaContesto');
select throws_ok($$select pruebas.alta('intento', 'asistente', '{a_centro}')$$, '42501', null,
  'ni el asistente de WhatsApp');
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{b_sur}')$$, '23503', null,
  'ni en una sucursal de otra empresa');
select throws_ok($$select pruebas.alta('intento', 'doctor', '{a_centro}', 'dr_centro')$$, '22023', null,
  'una ficha de doctor que ya tiene usuario no se liga a otro');
select pruebas.como_postgres();
select is_empty($$select 1 from public.miembros where usuario_id = pruebas.id('intento')$$,
  'y el alta que falló no dejó nada a medias');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{a_centro}', 'ficha_libre')$$, '22023', null,
  'la ficha de doctor solo va con el puesto de doctor');
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{}')$$, '22023', null,
  'el alta lleva al menos una sucursal');
select throws_ok($$select pruebas.alta('intento', 'recepcion', '{a_norte}', p_nombre => '  ')$$, '22023', null,
  'y el nombre de la persona');
select throws_ok($$select pruebas.alta('nueva_recepcion', 'recepcion', '{a_centro}')$$, '23505', null,
  'nadie se da de alta dos veces en la misma empresa');

select * from finish();
rollback;
