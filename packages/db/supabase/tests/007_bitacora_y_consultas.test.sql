-- La bitácora: cada alta, cambio y baja, con quién la hizo, escrita por un disparador. Nadie la cambia ni la
-- borra, ni con la llave maestra. Lo clínico se anota sin su contenido. Y cada lectura del expediente queda
-- en consultas. Datos ficticios (pruebas/escenario.sql).
begin;
select plan(26);
select pruebas.escenario();

-- ── Cada alta y cada cambio, con quién los hizo ──────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select lives_ok(
  $$select pruebas.nombrar('cita_nueva',
      pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-14 12:00', '2026-10-14 13:00', 'a_norte', 'paciente_a_1'))$$,
  'recepción agenda una cita');
select isnt_empty(
  $$update public.citas set rango = tstzrange('2026-10-14 13:00-06', '2026-10-14 14:00-06')
    where id = pruebas.id('cita_nueva') returning id$$,
  'y la mueve una hora');

select pruebas.como_postgres();
select results_eq(
  $$select operacion, usuario_id, campos from public.bitacora
    where tabla = 'public.citas' and fila_id = pruebas.id('cita_nueva') order by id$$,
  $$values ('alta'::text, pruebas.id('recepcion_a_norte'), null::text[]),
           ('cambio', pruebas.id('recepcion_a_norte'), array['inicio', 'rango', 'version'])$$,
  'la bitácora anota el alta y el cambio, quién los hizo y qué campos cambiaron (con el rango, su inicio y la versión: 1.4)');
select ok(
  (select antes ->> 'rango' <> despues ->> 'rango' from public.bitacora
   where fila_id = pruebas.id('cita_nueva') and operacion = 'cambio'),
  'y guarda el antes y el después');
select is(
  (select count(*)::int from public.bitacora
   where fila_id = pruebas.id('cita_a_centro') and operacion = 'alta' and usuario_id is null),
  1, 'lo que carga el sistema (el escenario, la semilla) queda anotado sin usuario');

-- ── Lo clínico se anota sin su contenido ─────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok($$select privado.editar_nota(pruebas.id('nota_borrador'), 'Texto secreto de la nota (ficticio).')$$,
  'el doctor corrige su borrador');
select pruebas.como_postgres();
select results_eq(
  $$select operacion, campos, antes, despues from public.bitacora
    where tabla = 'clinico.notas' and fila_id = pruebas.id('nota_borrador') order by id$$,
  $$values ('alta'::text, null::text[], null::jsonb, null::jsonb), ('cambio', array['texto'], null, null)$$,
  'lo clínico se anota sin su contenido: qué fila, quién, cuándo y qué campo');
select is_empty(
  $$select 1 from public.bitacora where antes::text like '%secreto%' or despues::text like '%secreto%'$$,
  'el texto de la nota no aparece en ningún renglón de la bitácora');

-- ── Quién la ve: solo el dueño, lo de su empresa ─────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select isnt_empty($$select 1 from public.bitacora where fila_id = pruebas.id('cita_nueva')$$,
  'la dueña ve la bitácora de su empresa');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty('select 1 from public.bitacora', 'recepción no la ve, ni lo que ella misma hizo');
select pruebas.como(pruebas.id('dueno_b'));
select is_empty($$select 1 from public.bitacora where empresa_id = pruebas.id('empresa_a')$$,
  'el dueño de otra empresa no ve la de A');

-- ── Nadie la cambia ni la borra ──────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok('delete from public.bitacora', '42501', null, 'la dueña no borra la bitácora');
select throws_ok('update public.bitacora set usuario_id = null', '42501', null, 'ni la cambia');
select throws_ok(
  $$insert into public.bitacora (empresa_id, tabla, operacion) values (pruebas.id('empresa_a'), 'public.citas', 'baja')$$,
  '42501', null, 'ni escribe en ella a mano');
select pruebas.como_postgres();
select throws_ok('delete from public.bitacora', 'P0001', null, 'ni la llave maestra la borra');
select throws_ok('update public.bitacora set usuario_id = null', 'P0001', null, 'ni la cambia');
select throws_ok('truncate public.bitacora', 'P0001', null, 'ni la vacía');

-- ── Cada lectura del expediente queda en consultas ───────────────────────────────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, 'el doctor abre las notas de Ana');
select lives_ok($$select * from privado.leer_odontograma(pruebas.id('paciente_a_1'))$$, 'y su odontograma');
-- El intento fallido no queda: PostgreSQL deshace todo lo que hizo una función que truena. Anotar los
-- intentos y avisar de las lecturas masivas es el control P1-9 de REVISION-STACK, para después.
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'recepción lo intenta y no puede');
select pruebas.como_postgres();
select results_eq(
  $$select usuario_id, puesto::text, que from public.consultas where paciente_id = pruebas.id('paciente_a_1') order by id$$,
  $$values (pruebas.id('doctor_a_centro'), 'doctor'::text, 'notas'::text),
           (pruebas.id('doctor_a_centro'), 'doctor', 'odontograma')$$,
  'cada lectura queda en consultas: quién, con qué puesto y qué abrió');
select pruebas.como(pruebas.id('duena_a'));
select is((select count(*)::int from public.consultas), 2, 'la dueña ve quién abrió cada expediente');
select pruebas.como(pruebas.id('doctor_a_centro'));
select is_empty('select 1 from public.consultas', 'el doctor no ve las consultas');
select pruebas.como_postgres();
select throws_ok('delete from public.consultas', 'P0001', null, 'las consultas tampoco se borran');
select throws_ok($$update public.consultas set que = 'notas'$$, 'P0001', null, 'ni se cambian');
select throws_ok('truncate public.consultas', 'P0001', null, 'ni se vacían');

select * from finish();
rollback;
