-- Las sucursales que da de alta y cambia el dueño desde «Clínica» (F2.1; docs/decisiones/0014): su domicilio (el lugar
-- del consentimiento, 9.6.9.9 de la NOM-013, y la identificación del consultorio: lo abierto de 0010) y un nombre que no
-- se repite en su empresa (lo que se elige en «¿Dónde trabajas hoy?» y lo que el bot dice). La zona horaria ya se valida
-- al guardar (1.0). Datos ficticios (pruebas/escenario.sql).
begin;
select plan(13);
select pruebas.escenario();

select has_column('public', 'sucursales', 'domicilio', 'cada sucursal guarda su domicilio');
select col_is_null('public', 'sucursales', 'domicilio', 'opcional: se llena en «Clínica»');

-- ── La dueña da de alta y cambia ─────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select lives_ok(
  $$insert into public.sucursales (empresa_id, nombre, zona_horaria, domicilio)
    values (pruebas.id('empresa_a'), 'Cancún (ficticia)', 'America/Cancun', 'Av. Tulum 100, Cancún, Q. Roo (ejemplo)')$$,
  'la dueña da de alta una sucursal con su zona y su domicilio');
select isnt_empty(
  $$update public.sucursales set domicilio = 'Av. Morelos 10, Centro, Cuernavaca, Mor. (ejemplo)' where id = pruebas.id('a_centro') returning id$$,
  'y le pone domicilio a Centro');
select throws_ok($$update public.sucursales set domicilio = '   ' where id = pruebas.id('a_centro')$$,
  '23514', null, 'un domicilio en blanco no: sin domicilio, va vacío');
select throws_ok($$update public.sucursales set domicilio = repeat('a', 201) where id = pruebas.id('a_centro')$$,
  '23514', null, 'ni uno de más de 200 caracteres');
select throws_ok($$insert into public.sucursales (empresa_id, nombre) values (pruebas.id('empresa_a'), 'Norte')$$,
  '23505', null, 'ni otra «Norte» en la misma empresa: el nombre no se repite');
select throws_ok($$update public.sucursales set nombre = ' centro ' where id = pruebas.id('a_norte')$$,
  '23505', null, 'tampoco con otras mayúsculas o espacios');
select pruebas.como(pruebas.id('dueno_b'));
select lives_ok($$insert into public.sucursales (empresa_id, nombre) values (pruebas.id('empresa_b'), 'Norte')$$,
  'otra empresa sí puede tener su «Norte»');

-- ── Los demás puestos no ─────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$insert into public.sucursales (empresa_id, nombre) values (pruebas.id('empresa_a'), 'Poniente (ficticia)')$$,
  '42501', null, 'recepción no da de alta sucursales');
select is_empty($$update public.sucursales set domicilio = 'Otro (ejemplo)' where id = pruebas.id('a_norte') returning id$$,
  'ni les cambia el domicilio');
select pruebas.como(pruebas.id('doctor_a_centro'));
select is((select domicilio from public.sucursales where id = pruebas.id('a_centro')), 'Av. Morelos 10, Centro, Cuernavaca, Mor. (ejemplo)',
  'el doctor lo lee: el consentimiento lo propone como su lugar');

select pruebas.como_postgres();
select ok(
  exists (select 1 from public.bitacora b where b.tabla = 'public.sucursales' and b.operacion = 'cambio'
            and b.fila_id = pruebas.id('a_centro') and b.usuario_id = pruebas.id('duena_a') and 'domicilio' = any (b.campos)),
  'la bitácora anota el domicilio, con quién lo puso');

select * from finish();
rollback;
