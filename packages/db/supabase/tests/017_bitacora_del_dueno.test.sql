-- La bitácora del dueño (subfase 1.7; decisión de Diego, D2): lo del expediente se anota sin su contenido (1.1), pero
-- el dueño ve de qué paciente es cada renglón («La Dra. Ruiz cerró una nota del expediente de Ana López»).
-- public.pacientes_de_la_bitacora(empresa, filas) le da, de los ids de filas clínicas que trae la bitácora, el paciente
-- de cada una: nunca el contenido, y no deja renglón en consultas (no es abrir el expediente; «Quién lo abrió» ya le dice
-- lo mismo: quién y de qué paciente). Solo el dueño, con la sesión completa, y solo de su empresa. Datos ficticios.
begin;
select plan(12);
select pruebas.escenario();
select pruebas.nombrar(n, gen_random_uuid())
from unnest(array['nota', 'historia', 'marca', 'consentimiento', 'firma', 'nota_b']) n;

-- Lo que escribió la doctora en el expediente de Luis (como postgres, para no depender de las pantallas)
insert into clinico.notas (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, texto)
values (pruebas.id('nota'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
        pruebas.id('doctor_a_centro'), 'Nota (ficticia).');
insert into storage.objects (bucket_id, name, owner_id) values ('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'firma'), 'x');
insert into clinico.firmas (id, empresa_id, paciente_id, nota_id, quien, nombre, archivo, huella, subida_por)
values (pruebas.id('firma'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('nota'), 'paciente', 'Luis Pérez Soto',
        pruebas.ruta('empresa_a', 'paciente_a_2', 'firma'), repeat('a', 64), pruebas.id('doctor_a_centro'));
insert into clinico.historia_clinica (id, empresa_id, paciente_id, seccion, version, datos, escrita_por)
values (pruebas.id('historia'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), 'motivo', 1, '{"motivo": "Dolor (ficticio)"}',
        pruebas.id('doctor_a_centro'));
insert into clinico.odontograma (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, pieza, cara, hallazgo, estado)
values (pruebas.id('marca'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
        pruebas.id('doctor_a_centro'), 16, 'oclusal', 'caries', 'por_tratar');
insert into clinico.consentimientos (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, tratamiento, contenido, identificado_en)
values (pruebas.id('consentimiento'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
        pruebas.id('doctor_a_centro'), 'Limpieza (ficticio)', '{"descripcion": "Limpieza (ficticio)"}', now());
-- y una nota de otra clínica
insert into clinico.notas (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, texto)
values (pruebas.id('nota_b'), pruebas.id('empresa_b'), pruebas.id('paciente_b_1'), pruebas.id('b_sur'), pruebas.id('dr_b'),
        pruebas.id('dueno_b'), 'Nota de otra clínica (ficticia).');

create function pg_temp.filas() returns uuid[] language sql as $$
  select array[pruebas.id('nota'), pruebas.id('historia'), pruebas.id('marca'), pruebas.id('consentimiento'), pruebas.id('firma'),
               pruebas.id('nota_b'), pruebas.id('paciente_a_1')]
$$;
grant execute on function pg_temp.filas() to authenticated;

select ok((select count(*) from public.bitacora where fila_id = pruebas.id('nota') and despues is null) = 1,
  'la bitácora anota la nota sin su contenido: el id de la fila, nada más');

-- ── El dueño ve de quién es cada renglón ─────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select set_eq(
  $$select fila_id, paciente_id from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), pg_temp.filas())$$,
  $$values (pruebas.id('nota'), pruebas.id('paciente_a_2')), (pruebas.id('historia'), pruebas.id('paciente_a_2')),
           (pruebas.id('marca'), pruebas.id('paciente_a_2')), (pruebas.id('consentimiento'), pruebas.id('paciente_a_2')),
           (pruebas.id('firma'), pruebas.id('paciente_a_2'))$$,
  'el dueño ve el paciente de la nota, la historia, el odontograma, el consentimiento y la firma: nada de otra clínica, ni lo que no es del expediente');
select is(pg_get_function_result('public.pacientes_de_la_bitacora(uuid, uuid[])'::regprocedure), 'TABLE(fila_id uuid, paciente_id uuid)',
  'y solo da ids: el renglón y su paciente, nunca el contenido');
select pruebas.como_postgres();
select is((select count(*)::int from public.consultas where usuario_id = pruebas.id('duena_a')), 0,
  'no deja renglón en consultas: no es abrir el expediente');

-- ── Nadie más ────────────────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select * from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), pg_temp.filas())$$, '42501', null,
  'el dueño de otra clínica no lo ve');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select * from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), pg_temp.filas())$$, '42501', null,
  'ni el doctor');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select * from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), pg_temp.filas())$$, '42501', null,
  'ni recepción');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), pg_temp.filas())$$, '42501', null,
  'ni el asistente de WhatsApp');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select throws_ok($$select * from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), pg_temp.filas())$$, '42501', null,
  'ni el dueño sin el segundo factor');
select pruebas.como_anonimo();
select throws_ok($$select * from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), array[]::uuid[])$$, '42501', null,
  'ni sin sesión');

-- ── De a muchos, pero con tope ───────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select is((select count(*)::int from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), array[]::uuid[])), 0,
  'sin filas no da nada');
select throws_ok(
  $$select * from public.pacientes_de_la_bitacora(pruebas.id('empresa_a'), array(select gen_random_uuid() from generate_series(1, 501)))$$,
  '22023', null, 'a lo más 500 filas por consulta (la bitácora pide de 200 en 200)');

select * from finish();
rollback;
