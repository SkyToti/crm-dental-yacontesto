-- El catálogo del esquema (F2.0; docs/decisiones/0013): la foto de lo que deciden las migraciones en nuestros esquemas,
-- para comparar la nube (y producción) con el código renglón por renglón (packages/db/semilla/esquema.ts). Solo la
-- ejecuta la llave secreta, y trae el catálogo, ningún dato. Datos ficticios.
begin;
select plan(16);
select pruebas.escenario();

-- Lo que hace la API con la llave secreta: el rol service_role, también en el token (auth.role())
create function pg_temp.con_la_llave_secreta() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end
$$;

select has_function('public', 'catalogo_del_esquema', '{}'::name[], 'existe public.catalogo_del_esquema()');

-- ── Quién la ejecuta: solo la llave secreta ──────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok('select * from public.catalogo_del_esquema()', '42501', null, 'ningún usuario de la app, ni el dueño');
select pruebas.como_anonimo();
select throws_ok('select * from public.catalogo_del_esquema()', '42501', null, 'ni sin sesión');
select pruebas.como_postgres();
select pg_temp.con_la_llave_secreta();
select lives_ok('select * from public.catalogo_del_esquema()', 'la llave secreta sí: con ella la compara esquema.ts');

-- ── Lo que trae ──────────────────────────────────────────────────────────────────────────────────────
select set_eq(
  'select distinct categoria from public.catalogo_del_esquema()',
  $$values ('esquema'), ('tabla'), ('columna'), ('restriccion'), ('indice'), ('regla'), ('funcion'), ('ejecuta'), ('permiso'),
           ('permiso_columna'), ('disparador'), ('tipo'), ('realtime'), ('cubeta'), ('extension'), ('por_omision')$$,
  'trae cada parte del esquema que decide una migración');
select is(
  (select definicion from public.catalogo_del_esquema() where categoria = 'tabla' and clave = 'public.citas'),
  'tipo r, reglas por fila true, forzadas false', 'cada tabla, con sus reglas por fila');
select is(
  (select count(*)::int from public.catalogo_del_esquema() where categoria = 'regla' and clave like 'public.citas · %'), 3,
  'las reglas por fila de cada tabla: las tres de las citas');
select is(
  (select count(*)::int from public.catalogo_del_esquema() where categoria = 'regla' and clave like 'storage.objects · %'), 2,
  'y las dos de los archivos del expediente en Storage');
select matches(
  (select definicion from public.catalogo_del_esquema() where categoria = 'funcion' and clave = 'privado.anotar_en_bitacora()'),
  '^definer, v, plpgsql, devuelve trigger, search_path="", cuerpo [0-9a-f]{32}$',
  'cada función: si corre con privilegios, su lenguaje, su search_path y la huella de su cuerpo');
select is(
  (select definicion from public.catalogo_del_esquema() where categoria = 'ejecuta' and clave = 'public.reiniciar_la_demostracion()'),
  'service_role', 'y quién de la API la ejecuta');
select is(
  (select definicion from public.catalogo_del_esquema() where categoria = 'ejecuta' and clave = 'public.catalogo_del_esquema()'),
  'service_role', 'también esta misma');
select is(
  (select definicion from public.catalogo_del_esquema() where categoria = 'permiso_columna' and clave = 'public.sucursales.nombre'),
  'authenticated:insert authenticated:update', 'los permisos por columna que no vienen de la tabla entera');
select set_eq(
  $$select clave from public.catalogo_del_esquema() where categoria = 'realtime'$$,
  $$values ('public.citas'), ('public.cambios_de_sucursal')$$,
  'lo que viaja en vivo por Realtime');
select is(
  (select definicion from public.catalogo_del_esquema() where categoria = 'cubeta' and clave = 'expediente'),
  'publica false, limite 307200, tipos image/png', 'la cubeta del expediente: privada, de PNG y con tope');

-- ── Solo lo nuestro, y ningún dato ───────────────────────────────────────────────────────────────────
select is_empty(
  $$select clave from public.catalogo_del_esquema() where clave ~ '^(pruebas|auth|extensions)\.'$$,
  'no trae lo que emulan las pruebas ni lo de Supabase');
select is_empty(
  $$select clave from public.catalogo_del_esquema() where definicion like '%González%' or definicion like '%@ejemplo.test%'$$,
  'ningún dato: el escenario tiene pacientes y cuentas, y no aparecen');

select * from finish();
rollback;
