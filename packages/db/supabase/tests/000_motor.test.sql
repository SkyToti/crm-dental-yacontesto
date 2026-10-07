-- El motor de pruebas hace lo que el CRM necesita (ensayo de la subfase 1.0). Si un día se actualiza
-- PGlite y algo de esto deja de funcionar, este archivo falla primero y los demás no mienten.
begin;
select plan(9);

select has_extension('extensions', 'btree_gist', 'btree_gist: choques de citas por doctor y por sillón');
select has_extension('extensions', 'pg_trgm', 'pg_trgm: búsqueda que perdona errores');
select has_extension('extensions', 'unaccent', 'unaccent: buscar sin acentos');

-- Una cita que se empalma con otra del mismo doctor la rechaza la base, no la pantalla
create schema ensayo;
create table ensayo.citas (
  doctor uuid not null,
  rango tstzrange not null,
  exclude using gist (doctor with =, rango with &&)
);
insert into ensayo.citas values
  ('00000000-0000-4000-8000-0000000000d1', tstzrange('2026-10-08 10:00-06', '2026-10-08 11:00-06'));
select throws_ok(
  $$insert into ensayo.citas values
    ('00000000-0000-4000-8000-0000000000d1', tstzrange('2026-10-08 10:30-06', '2026-10-08 11:30-06'))$$,
  '23P01',
  null,
  'una cita empalmada del mismo doctor se rechaza (restricción de exclusión)'
);
select lives_ok(
  $$insert into ensayo.citas values
    ('00000000-0000-4000-8000-0000000000d1', tstzrange('2026-10-08 11:00-06', '2026-10-08 12:00-06'))$$,
  'una cita que empieza justo cuando termina la otra sí entra'
);

-- «Gonzales» encuentra a «González»
select ok(
  extensions.similarity(extensions.unaccent('Gonzales'), extensions.unaccent('González')) > 0.5,
  'trigramas + sin acentos: Gonzales se parece a González'
);

-- Las reglas por fila se aplican al cambiar de rol (sin esto, ninguna prueba de permisos valdría)
create table ensayo.notas (dueno uuid not null, texto text not null);
alter table ensayo.notas enable row level security;
create policy solo_las_mias on ensayo.notas for select to authenticated using (dueno = (select auth.uid()));
grant usage on schema ensayo to authenticated;
grant select on ensayo.notas to authenticated;
insert into ensayo.notas values
  ('00000000-0000-4000-8000-00000000000a', 'de A'),
  ('00000000-0000-4000-8000-00000000000b', 'de B');

select pruebas.como('00000000-0000-4000-8000-00000000000a');
select results_eq('select texto from ensayo.notas', $$values ('de A'::text)$$, 'con su token, A solo ve su fila');

select pruebas.como('00000000-0000-4000-8000-00000000000b');
select results_eq('select texto from ensayo.notas', $$values ('de B'::text)$$, 'cambiar de usuario a mitad de la prueba funciona');

select pruebas.como_anonimo();
select throws_ok('select texto from ensayo.notas', '42501', null, 'sin permiso concedido, anon no puede ni leer la tabla');

select * from finish();
rollback;
