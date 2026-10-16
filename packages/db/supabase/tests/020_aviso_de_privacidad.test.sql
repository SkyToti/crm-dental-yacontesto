-- El aviso de privacidad de cada clínica (F2.0; docs/decisiones/0013): el enlace a su aviso integral, para que recepción
-- lo tenga a la mano al dar de alta a un paciente. Lo pone YaContesto con el alta de la clínica (la llave secreta); lo leen
-- todos los de la empresa, y desde F2.1 el dueño lo cambia en «Clínica» (sin quitarlo: la clínica lo necesita). El texto es de la
-- clínica y lo revisa su abogado (D5 del plan de la fase 2). Datos ficticios.
begin;
select plan(30);
select pruebas.escenario();

-- Lo que hace la API con la llave secreta: el rol service_role, también en el token (auth.role())
create function pg_temp.con_la_llave_secreta() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end
$$;

-- ── La columna ───────────────────────────────────────────────────────────────────────────────────────
select has_column('public', 'empresas', 'aviso_de_privacidad', 'cada empresa guarda el enlace a su aviso de privacidad');
select col_type_is('public', 'empresas', 'aviso_de_privacidad', 'text', 'como texto');
select col_is_null('public', 'empresas', 'aviso_de_privacidad', 'y puede ir vacío: la empresa de demostración no tiene');

-- ── Solo un enlace https completo, sin espacios ──────────────────────────────────────────────────────
select lives_ok(
  $$update public.empresas set aviso_de_privacidad = 'https://clinica-a.example/aviso-de-privacidad' where id = pruebas.id('empresa_a')$$,
  'acepta un enlace https');
select lives_ok(
  $$update public.empresas set aviso_de_privacidad = 'https://drive.example.com/file/d/0Ejemplo/view?usp=sharing' where id = pruebas.id('empresa_b')$$,
  'también uno con su ruta y su consulta, como los de una carpeta compartida');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = 'http://clinica-a.example/aviso' where id = pruebas.id('empresa_a')$$,
  '23514', null, 'sin https, no: el paciente lo abre en su teléfono');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = 'javascript:alert(1)' where id = pruebas.id('empresa_a')$$,
  '23514', null, 'ni algo que no es un enlace');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = '' where id = pruebas.id('empresa_a')$$,
  '23514', null, 'ni vacío: sin aviso es null');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = 'https://clinica-a.example/aviso de privacidad' where id = pruebas.id('empresa_a')$$,
  '23514', null, 'ni con espacios');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = 'https://clinica-a' where id = pruebas.id('empresa_a')$$,
  '23514', null, 'ni sin dominio completo');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = 'https://clinica-a.example/' || repeat('a', 500) where id = pruebas.id('empresa_a')$$,
  '23514', null, 'ni de más de 500 caracteres');

-- ── Lo leen todos los de la empresa; la otra empresa no ──────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is((select aviso_de_privacidad from public.empresas where id = pruebas.id('empresa_a')),
  'https://clinica-a.example/aviso-de-privacidad', 'recepción lo lee: lo tiene a la mano al dar de alta a un paciente');
select pruebas.como(pruebas.id('doctor_a_centro'));
select is((select aviso_de_privacidad from public.empresas where id = pruebas.id('empresa_a')),
  'https://clinica-a.example/aviso-de-privacidad', 'el doctor también');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is((select aviso_de_privacidad from public.empresas where id = pruebas.id('empresa_a')),
  'https://clinica-a.example/aviso-de-privacidad', 'y la recepcionista de WhatsApp, que algún día se lo manda al paciente nuevo');
select pruebas.como(pruebas.id('dueno_b'));
select is_empty($$select 1 from public.empresas where id = pruebas.id('empresa_a')$$, 'la otra empresa no lo ve');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal1');
select is_empty($$select 1 from public.empresas$$, 'sin el segundo factor, ni el de su empresa');

-- ── El dueño lo cambia desde «Clínica» (F2.1); nadie más ─────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty(
  $$update public.empresas set aviso_de_privacidad = 'https://otra.example/aviso' where id = pruebas.id('empresa_a') returning id$$,
  'recepción no lo cambia');
select pruebas.como(pruebas.id('doctor_a_centro'));
select is_empty(
  $$update public.empresas set aviso_de_privacidad = 'https://otra.example/aviso' where id = pruebas.id('empresa_a') returning id$$,
  'ni el doctor');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is_empty(
  $$update public.empresas set aviso_de_privacidad = 'https://otra.example/aviso' where id = pruebas.id('empresa_a') returning id$$,
  'ni la recepcionista de WhatsApp');
select pruebas.como(pruebas.id('dueno_b'));
select is_empty(
  $$update public.empresas set aviso_de_privacidad = 'https://otra.example/aviso' where id = pruebas.id('empresa_a') returning id$$,
  'ni el dueño de otra empresa');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select is_empty(
  $$update public.empresas set aviso_de_privacidad = 'https://otra.example/aviso' where id = pruebas.id('empresa_a') returning id$$,
  'ni la dueña sin el segundo factor');
select pruebas.como(pruebas.id('duena_a'));
select results_eq(
  $$update public.empresas set aviso_de_privacidad = 'https://clinica-a.example/aviso-2026' where id = pruebas.id('empresa_a')
    returning aviso_de_privacidad$$,
  $$values ('https://clinica-a.example/aviso-2026'::text)$$,
  'la dueña cambia el enlace del aviso de su clínica');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = 'http://clinica-a.example/aviso' where id = pruebas.id('empresa_a')$$,
  '23514', null, 'con la misma regla: sin https, no');
select throws_ok(
  $$update public.empresas set aviso_de_privacidad = null where id = pruebas.id('empresa_a')$$,
  '42501', null, 'lo cambia, pero no lo quita: la clínica necesita su aviso para recabar datos');
select throws_ok(
  $$update public.empresas set nombre = 'Otro nombre (ficticio)' where id = pruebas.id('empresa_a')$$,
  '42501', null, 'el nombre de la clínica no lo cambia: solo el aviso');
select throws_ok(
  $$update public.empresas set demostracion = true where id = pruebas.id('empresa_a')$$,
  '42501', null, 'ni el sello de la demostración');
select pruebas.como_postgres();
select ok(
  exists (select 1 from public.bitacora b where b.tabla = 'public.empresas' and b.operacion = 'cambio'
            and b.fila_id = pruebas.id('empresa_a') and b.usuario_id = pruebas.id('duena_a') and b.campos = array['aviso_de_privacidad']
            and b.despues ->> 'aviso_de_privacidad' = 'https://clinica-a.example/aviso-2026'),
  'la bitácora anota el cambio con el nombre de la dueña');

-- ── La llave secreta lo pone al dar de alta la clínica, y la bitácora lo anota ───────────────────────
select pruebas.como_postgres();
select pg_temp.con_la_llave_secreta();
select lives_ok(
  $$insert into public.empresas (nombre, aviso_de_privacidad) values ('Clínica Piloto (ficticia)', 'https://clinica-piloto.example/aviso')$$,
  'la llave secreta da de alta una clínica con su aviso');
select pruebas.como_postgres();
select ok(
  exists (select 1 from public.bitacora b join public.empresas e on e.id = b.empresa_id
          where e.nombre = 'Clínica Piloto (ficticia)' and b.tabla = 'public.empresas' and b.operacion = 'alta'
            and b.usuario_id is null and b.despues ->> 'aviso_de_privacidad' = 'https://clinica-piloto.example/aviso'),
  'la bitácora anota el alta con su aviso, a nombre del sistema');
select is((select demostracion from public.empresas where nombre = 'Clínica Piloto (ficticia)'), false,
  'y es una clínica real: no se borra como la demo');

select * from finish();
rollback;
