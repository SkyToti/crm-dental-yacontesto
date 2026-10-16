-- La copia de las firmas fuera de Supabase (F2.0; docs/decisiones/0013): los respaldos de la base no traen Storage, así
-- que packages/db/semilla/firmas.ts baja cada firma y comprueba su SHA-256 contra clinico.firmas. Para eso, la base le dice
-- qué firmas hay y su huella: la ruta y la huella de todas las empresas, y nada más del expediente. Solo a la llave
-- secreta, que no entra a clinico: por una función con privilegios en privado y su envoltura en public. No deja renglón en
-- consultas: no es una persona leyendo un expediente. Datos ficticios.
begin;
select plan(12);
select pruebas.escenario();
select pruebas.nombrar(n, gen_random_uuid()) from unnest(array['firma_a_1', 'firma_a_2', 'nota_b', 'firma_b_1']) n;

-- Lo que hace la API con la llave secreta: el rol service_role, también en el token (auth.role())
create function pg_temp.con_la_llave_secreta() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end
$$;

-- Dos firmas en el borrador de Ana (A) y una en una nota de Marta (B), como postgres (las de 1.6 se suben por la app)
insert into clinico.notas (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, texto)
values (pruebas.id('nota_b'), pruebas.id('empresa_b'), pruebas.id('paciente_b_1'), pruebas.id('b_sur'), pruebas.id('dr_b'),
        pruebas.id('dueno_b'), 'Nota de B (ficticia).');
insert into clinico.firmas (id, empresa_id, paciente_id, nota_id, quien, nombre, archivo, huella, subida_por) values
  (pruebas.id('firma_a_1'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('nota_borrador'), 'paciente',
   'Ana González Ruiz', pruebas.ruta('empresa_a', 'paciente_a_1', 'firma_a_1'), repeat('a', 64), pruebas.id('doctor_a_centro')),
  (pruebas.id('firma_a_2'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('nota_borrador'), 'testigo',
   'Testigo de ejemplo (ficticio)', pruebas.ruta('empresa_a', 'paciente_a_1', 'firma_a_2'), repeat('b', 64), pruebas.id('doctor_a_centro')),
  (pruebas.id('firma_b_1'), pruebas.id('empresa_b'), pruebas.id('paciente_b_1'), pruebas.id('nota_b'), 'paciente',
   'Marta Díaz León', pruebas.ruta('empresa_b', 'paciente_b_1', 'firma_b_1'), repeat('c', 64), pruebas.id('dueno_b'));

select has_function('public', 'huellas_de_las_firmas', '{}'::name[], 'existe public.huellas_de_las_firmas()');
select has_function('privado', 'huellas_de_las_firmas', '{}'::name[], 'y la que lee el expediente, en privado');
select is(pg_get_function_result('public.huellas_de_las_firmas()'::regprocedure), 'TABLE(archivo text, huella text)',
  'da solo la ruta y la huella: ni nombres ni nada más del expediente');

-- ── Nadie de la app ──────────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok('select * from public.huellas_de_las_firmas()', '42501', null, 'ni el dueño');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok('select * from public.huellas_de_las_firmas()', '42501', null, 'ni el doctor que las subió');
select throws_ok('select * from privado.huellas_de_las_firmas()', '42501', null, 'ni llamando directo a la de privado');
select pruebas.como_anonimo();
select throws_ok('select * from public.huellas_de_las_firmas()', '42501', null, 'ni sin sesión');
select pruebas.como_postgres();
select throws_ok('select * from public.huellas_de_las_firmas()', '42501', null,
  'ni la llave maestra sin el token de la llave secreta, como el reinicio de la demo');

-- ── La llave secreta: todas, de todas las empresas ───────────────────────────────────────────────────
select pg_temp.con_la_llave_secreta();
select set_eq(
  'select archivo, huella from public.huellas_de_las_firmas()',
  format($$values (%L, %L), (%L, %L), (%L, %L)$$,
         pruebas.ruta('empresa_a', 'paciente_a_1', 'firma_a_1'), repeat('a', 64),
         pruebas.ruta('empresa_a', 'paciente_a_1', 'firma_a_2'), repeat('b', 64),
         pruebas.ruta('empresa_b', 'paciente_b_1', 'firma_b_1'), repeat('c', 64)),
  'la llave secreta recibe la ruta y la huella de cada firma, de todas las empresas');
select results_eq(
  'select archivo from public.huellas_de_las_firmas()',
  'select archivo from public.huellas_de_las_firmas() order by archivo',
  'en orden de ruta: la copia se puede comparar renglón por renglón');
select throws_ok('select * from clinico.firmas', '42501', null, 'y sigue sin entrar a clinico por su cuenta');
select pruebas.como_postgres();
select is((select count(*)::int from public.consultas), 0, 'y no deja renglón en consultas: no es una persona leyendo un expediente');

select * from finish();
rollback;
