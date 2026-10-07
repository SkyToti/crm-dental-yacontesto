-- La empresa A no ve nada de la B (lo que pide la subfase 1.0). Datos ficticios.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'duena.a@ejemplo.test'),
  ('00000000-0000-4000-8000-00000000000b', 'dueno.b@ejemplo.test'),
  ('00000000-0000-4000-8000-00000000000c', 'sin.empresa@ejemplo.test');
insert into public.empresas (id, nombre) values
  ('10000000-0000-4000-8000-00000000000a', 'Clínica A (ficticia)'),
  ('10000000-0000-4000-8000-00000000000b', 'Clínica B (ficticia)');
insert into public.miembros (empresa_id, usuario_id, puesto) values
  ('10000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000a', 'dueno'),
  ('10000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-00000000000b', 'dueno');
insert into public.sucursales (empresa_id, nombre) values
  ('10000000-0000-4000-8000-00000000000a', 'Centro'),
  ('10000000-0000-4000-8000-00000000000a', 'Norte'),
  ('10000000-0000-4000-8000-00000000000b', 'Sur');

select throws_ok(
  $$insert into public.sucursales (empresa_id, nombre, zona_horaria)
    values ('10000000-0000-4000-8000-00000000000a', 'Mal', 'America/Cuernavaca')$$,
  '22023',
  null,
  'una zona horaria que no existe se rechaza al guardar'
);

select pruebas.como('00000000-0000-4000-8000-00000000000a');
select results_eq('select nombre from public.empresas', $$values ('Clínica A (ficticia)'::text)$$, 'A ve solo su empresa');
select results_eq(
  'select nombre from public.sucursales order by nombre',
  $$values ('Centro'::text), ('Norte'::text)$$,
  'A ve solo sus sucursales'
);
select is_empty(
  $$select 1 from public.miembros where empresa_id = '10000000-0000-4000-8000-00000000000b'$$,
  'A no ve a los miembros de B'
);

select pruebas.como('00000000-0000-4000-8000-00000000000b');
select results_eq('select nombre from public.sucursales', $$values ('Sur'::text)$$, 'B ve solo la suya');

select pruebas.como('00000000-0000-4000-8000-00000000000c');
select is_empty('select 1 from public.empresas', 'quien no es miembro de nada no ve ninguna empresa');

-- Dar de baja a alguien le cierra la puerta en ese momento, no cuando caduque su sesión
select pruebas.como_postgres();
update public.miembros set activo = false where usuario_id = '00000000-0000-4000-8000-00000000000a';
select pruebas.como('00000000-0000-4000-8000-00000000000a');
select is_empty('select 1 from public.sucursales', 'un miembro dado de baja ya no ve nada');

select pruebas.como_anonimo();
select throws_ok('select 1 from public.empresas', '42501', null, 'sin sesión no hay permiso sobre las tablas');
select throws_ok('select privado.mis_empresas()', '42501', null, 'sin sesión no se puede llamar a la función de permisos');

select * from finish();
rollback;
