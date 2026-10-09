-- Las firmas del expediente (subfase 1.6, docs/decisiones/0010). El paciente (o su representante) y el testigo firman con
-- el dedo: cada firma es un PNG en la cubeta privada «expediente» de Storage, en <empresa>/<paciente>/<firma>.png, y su
-- renglón en clinico.firmas lleva su huella SHA-256. Con las reglas del expediente: sube un doctor de esa empresa; baja
-- quien abrió ese expediente hace menos de 10 minutos (su renglón en consultas) o quien lo acaba de subir; nadie cambia ni
-- borra, ni con la llave maestra. El consentimiento (NOM-013-SSA2-2015, 9.6.9) lo firman el paciente o su representante y
-- un testigo, y el doctor con su código. Lo que hace el servidor de Storage se prueba contra la nube. Datos ficticios.
begin;
select plan(49);
select pruebas.escenario();
select pruebas.nombrar(n, gen_random_uuid())
from unnest(array['f_paciente', 'f_testigo', 'f_testigo_2', 'f_nota', 'f_rota', 'f_suelta', 'f_recepcion', 'f_asistente',
                  'f_duena', 'f_b', 'f_vieja', 'f_otro_paciente']) n;

-- ── La cubeta ────────────────────────────────────────────────────────────────────────────────────────
select results_eq($$select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'expediente'$$,
  $$values (false, 307200::bigint, array['image/png'])$$, 'la cubeta del expediente es privada, solo de PNG de hasta 300 KB');

-- ── Quién sube: un doctor de la empresa del paciente, a <empresa>/<paciente>/<firma>.png ────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente'))$$,
  'el doctor sube la firma del paciente al expediente');
select lives_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_testigo'))$$,
  'y la del testigo');
select lives_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_testigo_2'))$$,
  'y la de un segundo testigo');
select lives_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_nota'))$$,
  'y la que irá en una nota');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_recepcion'))$$, '42501', null,
  'recepción no sube al expediente');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_asistente'))$$, '42501', null,
  'ni el asistente de WhatsApp');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_duena'))$$, '42501', null,
  'ni la dueña sin ficha de doctor: escribe en el expediente solo quien la tiene');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_b'))$$, '42501', null,
  'ni alguien de otra empresa');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_b_1', 'f_otro_paciente'))$$, '42501', null,
  'ni un paciente de otra empresa metido en la carpeta de la suya');
select throws_ok($$select pruebas.subir('expediente', pruebas.id('empresa_a') || '/firma.png')$$, '42501', null,
  'ni a una ruta que no es <empresa>/<paciente>/<firma>.png');
select throws_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_suelta') || '.exe')$$, '42501', null,
  'ni un archivo que no termina en .png');
select pruebas.como(pruebas.id('doctor_a_centro'), 'aal1');
select throws_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_suelta'))$$, '42501', null,
  'ni el doctor sin el segundo factor');

-- ── Quién baja: quien abrió ese expediente hace menos de 10 minutos, o quien lo acaba de subir ───────
select pruebas.como(pruebas.id('doctor_a_centro'));
select isnt_empty($$select 1 from storage.objects where name = pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente')$$,
  'quien la subió la ve mientras la guarda');
select pruebas.como(pruebas.id('doctora_a_rota'));
select is_empty($$select 1 from storage.objects where name = pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente')$$,
  'otra doctora de la clínica no la ve si no ha abierto ese expediente');
select lives_ok($$select * from public.leer_notas(pruebas.id('paciente_a_2'))$$, 'abre las notas de Luis');
select isnt_empty($$select 1 from storage.objects where name = pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente')$$,
  'y desde ese momento sí la ve: el archivo cuelga de su renglón en consultas');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is_empty($$select 1 from storage.objects where bucket_id = 'expediente'$$, 'recepción no ve ninguna firma');
select pruebas.como(pruebas.id('dueno_b'));
select is_empty($$select 1 from storage.objects where bucket_id = 'expediente'$$, 'ni el dueño de otra empresa');
-- Una consulta de hace 11 minutos ya no alcanza, y lo que subió alguien hace 6 tampoco se ve sin abrir el expediente
select pruebas.como_postgres();
insert into public.consultas (empresa_id, paciente_id, usuario_id, puesto, que, en)
values (pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('duena_a'), 'dueno', 'notas', now() - interval '11 minutes');
insert into storage.objects (bucket_id, name, owner, owner_id, created_at)
values ('expediente', pruebas.ruta('empresa_a', 'paciente_a_1', 'f_vieja'), pruebas.id('doctora_a_rota'),
        pruebas.id('doctora_a_rota')::text, now() - interval '6 minutes');
select pruebas.como(pruebas.id('duena_a'));
select is_empty($$select 1 from storage.objects where name = pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente')$$,
  'a la dueña no le alcanza haber abierto el expediente hace 11 minutos');
select pruebas.como(pruebas.id('doctora_a_rota'));
select is_empty($$select 1 from storage.objects where name = pruebas.ruta('empresa_a', 'paciente_a_1', 'f_vieja')$$,
  'ni a quien subió una firma hace 6 minutos, si no abre ese expediente');

-- ── Nadie cambia ni borra un archivo del expediente, ni con la llave maestra ─────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select is_empty($$update storage.objects set name = name || '.bak' where bucket_id = 'expediente' returning 1$$,
  'el doctor no cambia una firma: no hay regla que lo deje');
select is_empty($$delete from storage.objects where bucket_id = 'expediente' returning 1$$, 'ni la borra');
select pruebas.como_postgres();
select throws_ok(
  $$update storage.objects set name = 'otra.png' where name = pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente')$$,
  '42501', null, 'como postgres tampoco se cambia: lo impide un disparador');
select throws_ok(
  $$update storage.objects set version = 'otra' where name = pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente')$$,
  '42501', null, 'ni se sobrescribe con otra versión del archivo');
select throws_ok($$delete from storage.objects where bucket_id = 'expediente'$$, '42501', null, 'ni se borra');
set local role service_role;
select throws_ok($$delete from storage.objects where bucket_id = 'expediente'$$, '42501', null,
  'ni con la llave de servicio, que salta las reglas por fila');
select pruebas.como_postgres();

-- ── El consentimiento (NOM-013-SSA2-2015, 9.6): firman el paciente o su representante y un testigo ──
create function pg_temp.firma(p_quien text, p_nombre text, p_firma text) returns jsonb language sql as $$
  select jsonb_build_object('id', pruebas.id(p_firma), 'quien', p_quien, 'nombre', p_nombre, 'huella', repeat('a', 64))
$$;
create function pg_temp.contenido() returns jsonb language sql as $$
  select jsonb_build_object(
    'descripcion', 'Extraer la pieza 38, que está retenida (ficticio).', 'riesgos', 'Dolor e inflamación (ficticio).',
    'beneficios', 'Quitar el dolor (ficticio).', 'alternativas', 'Esperar y vigilar (ficticio).',
    'sin_tratamiento', 'Puede infectarse (ficticio).', 'lugar', 'Centro (ficticio)',
    'clausulas', jsonb_build_array('Puedo revocar este consentimiento mientras no empiece el procedimiento (ficticio).'))
$$;
grant execute on function pg_temp.firma(text, text, text), pg_temp.contenido() to authenticated;

select pruebas.como(pruebas.id('doctor_a_centro')); -- entró hace una hora
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Extracción de la 38 (ficticia)',
      pg_temp.contenido(), jsonb_build_array(pg_temp.firma('paciente', 'Luis Pérez Soto', 'f_paciente'),
                                             pg_temp.firma('testigo', 'Testigo Uno (ficticio)', 'f_testigo')))$$,
  '28000', null, 'sin volver a identificarse, el doctor no guarda el consentimiento');
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'));
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Extracción de la 38 (ficticia)',
      pg_temp.contenido(), jsonb_build_array(pg_temp.firma('paciente', 'Luis Pérez Soto', 'f_paciente')))$$,
  '22023', null, 'sin testigo no se guarda (9.6.9.11)');
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Extracción de la 38 (ficticia)',
      pg_temp.contenido(), jsonb_build_array(pg_temp.firma('testigo', 'Testigo Uno (ficticio)', 'f_testigo')))$$,
  '22023', null, 'ni sin la firma del paciente o de su representante');
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Extracción de la 38 (ficticia)',
      pg_temp.contenido() - 'riesgos', jsonb_build_array(pg_temp.firma('paciente', 'Luis Pérez Soto', 'f_paciente'),
                                                         pg_temp.firma('testigo', 'Testigo Uno (ficticio)', 'f_testigo')))$$,
  '22023', null, 'ni si le falta algo de lo que pide la NOM, como los riesgos (9.6.9.5)');
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Extracción de la 38 (ficticia)',
      pg_temp.contenido(), jsonb_build_array(pg_temp.firma('paciente', 'Luis Pérez Soto', 'f_suelta'),
                                             pg_temp.firma('testigo', 'Testigo Uno (ficticio)', 'f_testigo')))$$,
  '22023', null, 'ni con una firma cuya imagen no se subió');
select pruebas.como(pruebas.id('doctora_a_rota'));
select lives_ok($$select pruebas.subir('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_rota'))$$,
  'otra doctora sube una imagen de firma');
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'));
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Extracción de la 38 (ficticia)',
      pg_temp.contenido(), jsonb_build_array(pg_temp.firma('paciente', 'Luis Pérez Soto', 'f_rota'),
                                             pg_temp.firma('testigo', 'Testigo Uno (ficticio)', 'f_testigo')))$$,
  '42501', null, 'y el doctor no la puede usar: cada quien guarda las firmas que subió');
select lives_ok(
  $$select pruebas.nombrar('consentimiento_1_6', public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      'Extracción de la 38 (ficticia)', pg_temp.contenido(),
      jsonb_build_array(pg_temp.firma('paciente', 'Luis Pérez Soto', 'f_paciente'),
                        pg_temp.firma('testigo', 'Testigo Uno (ficticio)', 'f_testigo'),
                        pg_temp.firma('testigo', 'Testigo Dos (ficticio)', 'f_testigo_2'))))$$,
  'con su código recién tecleado, el doctor guarda el consentimiento con la firma del paciente y dos testigos');
select results_eq(
  $$select tratamiento, contenido ->> 'lugar', identificado_en, jsonb_array_length(firmas)
    from public.leer_consentimientos(pruebas.id('paciente_a_2'))$$,
  $$values ('Extracción de la 38 (ficticia)'::text, 'Centro (ficticio)'::text, date_trunc('second', now() - interval '20 seconds'), 3)$$,
  'se lee con su contenido, la hora en que el doctor se identificó y sus tres firmas');
select results_eq(
  $$select f ->> 'quien', f ->> 'archivo' from public.leer_consentimientos(pruebas.id('paciente_a_2')) c,
      jsonb_array_elements(c.firmas) f where f ->> 'quien' = 'paciente'$$,
  $$values ('paciente'::text, pruebas.ruta('empresa_a', 'paciente_a_2', 'f_paciente'))$$,
  'cada firma dice quién firmó y dónde está su imagen');
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'));
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Otro (ficticio)',
      pg_temp.contenido(), jsonb_build_array(pg_temp.firma('paciente', 'Luis Pérez Soto', 'f_paciente'),
                                             pg_temp.firma('testigo', 'Testigo Uno (ficticio)', 'f_testigo')))$$,
  '23505', null, 'una firma no se usa en dos documentos');
select pruebas.recien_identificado(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$select public.firmar_consentimiento(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), 'De recepción',
      pg_temp.contenido(), '[]')$$,
  '42501', null, 'recepción no guarda consentimientos');

-- Guardado, no cambia ni se le agregan firmas
select pruebas.como_postgres();
select throws_ok($$update clinico.consentimientos set tratamiento = 'Otro' where id = pruebas.id('consentimiento_1_6')$$,
  'P0001', null, 'un consentimiento guardado no cambia, ni por SQL');
select throws_ok($$update clinico.firmas set nombre = 'Otro' where consentimiento_id = pruebas.id('consentimiento_1_6')$$,
  'P0001', null, 'ni sus firmas');
select throws_ok(
  $$insert into clinico.firmas (id, empresa_id, paciente_id, consentimiento_id, quien, nombre, archivo, huella, subida_por)
    values (pruebas.id('f_suelta'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('consentimiento_1_6'),
            'testigo', 'Tardío (ficticio)', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_suelta'), repeat('a', 64),
            pruebas.id('doctor_a_centro'))$$,
  'P0001', null, 'ni se le agrega una firma después, ni por SQL');
-- (la revisión de las firmas contra su consentimiento espera al final de la transacción: aquí se corre ya)
set constraints all immediate;
select throws_ok('truncate clinico.firmas', 'P0001', null, 'ni se vacían las firmas');

-- ── La nota de evolución lleva la firma del paciente (NOM-013-SSA2-2015, 9.3.7), si estaba ───────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok(
  $$select pruebas.nombrar('nota_firmada', public.escribir_nota(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      'Evolución favorable (ficticia).'))$$,
  'el doctor escribe una nota');
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'));
select throws_ok(
  $$select public.cerrar_nota(pruebas.id('nota_firmada'), pg_temp.firma('testigo', 'Testigo (ficticio)', 'f_nota'))$$,
  '22023', null, 'la nota no la firma un testigo: el paciente o su representante');
select lives_ok(
  $$select public.cerrar_nota(pruebas.id('nota_firmada'),
      pg_temp.firma('representante', 'Madre de Luis (ficticia)', 'f_nota') || '{"parentesco": "madre"}')$$,
  'la cierra con su código y la firma de la representante del paciente');
select results_eq(
  $$select estado, f ->> 'quien', f ->> 'nombre', f ->> 'parentesco'
    from public.leer_notas(pruebas.id('paciente_a_2')) n, jsonb_array_elements(n.firmas) f where n.id = pruebas.id('nota_firmada')$$,
  $$values ('cerrada'::text, 'representante'::text, 'Madre de Luis (ficticia)'::text, 'madre'::text)$$,
  'la nota cerrada trae la firma, con quién firmó y su parentesco');
select pruebas.como_postgres();
select throws_ok(
  $$insert into clinico.firmas (id, empresa_id, paciente_id, nota_id, quien, nombre, archivo, huella, subida_por)
    values (pruebas.id('f_suelta'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('nota_firmada'),
            'paciente', 'Tardío (ficticio)', pruebas.ruta('empresa_a', 'paciente_a_2', 'f_suelta'), repeat('a', 64),
            pruebas.id('doctor_a_centro'))$$,
  'P0001', null, 'cerrada, ya no se le agregan firmas, ni por SQL');
select results_eq(
  $$select count(*)::int, count(*) filter (where antes is null and despues is null)::int from public.bitacora
    where tabla = 'clinico.firmas'$$,
  $$values (4, 4)$$, 'las cuatro firmas quedan en la bitácora, sin su contenido');

select * from finish();
rollback;
