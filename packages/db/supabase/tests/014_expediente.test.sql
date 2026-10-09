-- El expediente se escribe (subfase 1.6, docs/decisiones/0010). La app entra por las envolturas de public, que llaman a
-- las funciones de privado con los permisos de quien llama: la revisión del puesto y el renglón en consultas siguen allá.
-- La historia clínica se guarda por secciones, los apartados de la NOM-013-SSA2-2015 (9.2), y cada guardado es una
-- versión nueva. El odontograma son eventos: el de una fecha es lo que se había anotado hasta ese día. Una nota la cierra
-- su autor volviéndose a identificar con su código, y cerrada no cambia ni por SQL. Datos ficticios.
begin;
select plan(59);
select pruebas.escenario();

-- ── Las envolturas: la app entra por public, con los permisos de quien llama ─────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok($$select * from public.leer_historia(pruebas.id('paciente_a_1'))$$, 'el doctor abre la historia por public');
select lives_ok($$select * from public.leer_notas(pruebas.id('paciente_a_1'))$$, 'las notas');
select lives_ok($$select * from public.leer_odontograma(pruebas.id('paciente_a_1'))$$, 'el odontograma');
select lives_ok($$select * from public.leer_consentimientos(pruebas.id('paciente_a_1'))$$, 'y los consentimientos');
select pruebas.como_postgres();
select results_eq(
  $$select usuario_id, que from public.consultas where paciente_id = pruebas.id('paciente_a_1') order by id$$,
  $$values (pruebas.id('doctor_a_centro'), 'historia'::text), (pruebas.id('doctor_a_centro'), 'notas'),
           (pruebas.id('doctor_a_centro'), 'odontograma'), (pruebas.id('doctor_a_centro'), 'consentimientos')$$,
  'cada lectura por public deja su renglón en consultas: quién y qué parte abrió');

select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select * from public.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'por public, recepción tampoco lee notas');
select throws_ok($$select * from public.leer_historia(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni la historia');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from public.leer_odontograma(pruebas.id('paciente_a_1'))$$, '42501', null,
  'el asistente de WhatsApp no ve el odontograma');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select * from public.leer_consentimientos(pruebas.id('paciente_a_1'))$$, '42501', null,
  'el dueño de otra empresa no ve los consentimientos');
select pruebas.como_anonimo();
select throws_ok($$select * from public.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'sin sesión, la envoltura ni se ejecuta');

-- ── La historia clínica, por secciones (NOM-013-SSA2-2015, 9.2) ──────────────────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select is(public.guardar_historia(pruebas.id('paciente_a_2'), 'motivo', '{"motivo": "Le duele una muela (ficticio)."}', 0), 1,
  'el doctor guarda una sección: nace en la versión 1');
select is(public.guardar_historia(pruebas.id('paciente_a_2'), 'motivo', '{"motivo": "Le duele al masticar (ficticio)."}', 1), 2,
  'guardarla otra vez agrega la versión 2: no se sobrescribe');
select throws_ok($$select public.guardar_historia(pruebas.id('paciente_a_2'), 'motivo', '{"motivo": "Otro"}', 1)$$, '40001', null,
  'con la versión que ya cambió, contesta que cambió: no pisa lo que guardó otro');
select throws_ok($$select public.guardar_historia(pruebas.id('paciente_a_2'), 'antecedentes', '{}', 0)$$, '23514', null,
  'una sección que no es de la lista de la NOM no se guarda');
select throws_ok($$select public.guardar_historia(pruebas.id('paciente_a_2'), 'plan', '"solo texto"', 0)$$, '23514', null,
  'los datos de una sección son un objeto');
select throws_ok(
  $$select public.guardar_historia(pruebas.id('paciente_a_2'), 'plan', jsonb_build_object('plan', repeat('x', 20001)), 0)$$,
  '23514', null, 'y no pasan de 20,000 caracteres');
select results_eq(
  $$select seccion, version, datos ->> 'motivo', escrita_por from public.leer_historia(pruebas.id('paciente_a_2'))$$,
  $$values ('motivo'::text, 2, 'Le duele al masticar (ficticio).'::text, pruebas.id('doctor_a_centro'))$$,
  'se lee la versión más reciente de cada sección, con quién la escribió');

select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select public.guardar_historia(pruebas.id('paciente_a_2'), 'plan', '{}', 0)$$, '42501', null,
  'la dueña lee, pero sin ficha de doctor no escribe la historia');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select public.guardar_historia(pruebas.id('paciente_a_2'), 'plan', '{}', 0)$$, '42501', null,
  'recepción no escribe la historia');
select pruebas.como(pruebas.id('doctor_a_centro'), 'aal1');
select throws_ok($$select public.guardar_historia(pruebas.id('paciente_a_2'), 'plan', '{}', 0)$$, '42501', null,
  'ni el doctor sin el segundo factor');

-- La historia en una fecha: las versiones de «plan» de Ana, escritas hace 40 y hace 20 días
select pruebas.como_postgres();
insert into clinico.historia_clinica (empresa_id, paciente_id, seccion, version, datos, escrita_por, escrita_en) values
  (pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), 'plan', 1, '{"plan": "Primera fase (ficticia)"}',
   pruebas.id('doctor_a_centro'), now() - interval '40 days'),
  (pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), 'plan', 2, '{"plan": "Segunda fase (ficticia)"}',
   pruebas.id('doctora_a_rota'), now() - interval '20 days');
select pruebas.como(pruebas.id('doctor_a_centro'));
select results_eq(
  $$select seccion, version from public.leer_historia(pruebas.id('paciente_a_1'), now() - interval '30 days')$$,
  $$values ('plan'::text, 1)$$, 'hace 30 días, la historia de Ana era la primera versión del plan, y nada más');
select results_eq(
  $$select seccion, version from public.leer_historia(pruebas.id('paciente_a_1')) order by seccion$$,
  $$values ('patologicos'::text, 1), ('plan', 2)$$, 'hoy, la segunda versión del plan y sus antecedentes');

-- ── El odontograma: cada cambio es un evento, en notación FDI (NOM-013-SSA2-2015, 9.2.2.8) ───────────
select results_eq(
  $$select pieza::int, cara, hallazgo, estado, accion from public.anotar_odontograma(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      '[{"pieza": 16, "cara": "oclusal", "hallazgo": "caries", "estado": "por_tratar"},
        {"pieza": 55, "cara": null, "hallazgo": "extraccion", "estado": "por_tratar"},
        {"pieza": 85, "cara": "mesial", "hallazgo": "sellante", "estado": "realizado"}]')$$,
  $$values (16, 'oclusal'::text, 'caries'::text, 'por_tratar'::text, 'marca'::text),
           (55, null, 'extraccion', 'por_tratar', 'marca'),
           (85, 'mesial', 'sellante', 'realizado', 'marca')$$,
  'el doctor anota de un jalón en permanentes (16) y temporales (55 y 85), y le regresan en su orden');
select pruebas.como_postgres();
select results_eq(
  $$select count(distinct registrado_en)::int, count(distinct orden)::int, bool_and(doctor_id = pruebas.id('dr_centro'))
    from clinico.odontograma where paciente_id = pruebas.id('paciente_a_2')$$,
  $$values (1, 3, true)$$,
  'las tres marcas llevan la misma hora, su orden propio (para reconstruirlas sin revolverlas) y la ficha del doctor');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok(
  $$select * from public.anotar_odontograma(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      '[{"pieza": 19, "cara": null, "hallazgo": "caries", "estado": "por_tratar"}]')$$,
  '23514', null, 'la pieza 19 no existe en FDI');
select throws_ok(
  $$select * from public.anotar_odontograma(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      '[{"pieza": 56, "cara": null, "hallazgo": "caries", "estado": "por_tratar"}]')$$,
  '23514', null, 'ni la 56: los temporales van del 1 al 5');
select throws_ok(
  $$select * from public.anotar_odontograma(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      '[{"pieza": 16, "cara": "oclusal", "hallazgo": "caries", "estado": "por_tratar", "accion": "borra"}]')$$,
  '23514', null, 'una marca se pone o se quita: no hay otra acción');
select throws_ok(
  $$select * from public.anotar_odontograma(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), '[]')$$,
  '22023', null, 'una lista vacía no anota nada');
select throws_ok(
  $$select * from public.anotar_odontograma(pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      '[{"pieza": 11, "cara": null, "hallazgo": "fractura", "estado": "por_tratar"}]')$$,
  '42501', null, 'el doctor no anota en una sucursal donde no trabaja');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$select * from public.anotar_odontograma(pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      '[{"pieza": 11, "cara": null, "hallazgo": "fractura", "estado": "por_tratar"}]')$$,
  '42501', null, 'recepción no anota el odontograma');
select pruebas.como_postgres();
select throws_ok($$update clinico.odontograma set estado = 'realizado' where paciente_id = pruebas.id('paciente_a_2')$$,
  'P0001', null, 'un evento no se cambia, ni con la llave maestra: se corrige con otro');

-- El odontograma de Ana en una fecha. Hace 30 días, caries en 26 oclusal; hace 20, ya restaurada, y una fractura en la
-- 11; hace 10, se quita la restauración de 26 (estaba mal anotada). Más la caries de 16 de hoy (el escenario).
insert into clinico.odontograma (empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, pieza, cara, hallazgo, estado,
                                 accion, registrado_en) values
  (pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('doctor_a_centro'), 26, 'oclusal', 'caries', 'por_tratar', 'marca', now() - interval '30 days'),
  (pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('doctor_a_centro'), 26, 'oclusal', 'restauracion', 'realizado', 'marca', now() - interval '20 days'),
  (pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('doctor_a_centro'), 11, null, 'fractura', 'por_tratar', 'marca', now() - interval '20 days'),
  (pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
   pruebas.id('doctor_a_centro'), 26, 'oclusal', 'restauracion', 'realizado', 'quita', now() - interval '10 days');

-- Reconstruir: de cada zona (pieza y cara), su último evento hasta esa fecha; si fue «quita», la zona queda limpia
create function pg_temp.odontograma_en(p_hasta timestamptz) returns table (pieza int, cara text, hallazgo text, estado text)
language sql as $$
  select u.pieza::int, u.cara, u.hallazgo, u.estado
  from (select distinct on (o.pieza, o.cara) o.*
        from public.leer_odontograma(pruebas.id('paciente_a_1'), p_hasta) o
        order by o.pieza, o.cara, o.orden desc) u
  where u.accion = 'marca'
  order by u.pieza, u.cara
$$;
grant execute on function pg_temp.odontograma_en(timestamptz) to authenticated;

select pruebas.como(pruebas.id('doctor_a_centro'));
select is_empty($$select * from pg_temp.odontograma_en(now() - interval '40 days')$$, 'hace 40 días, el odontograma de Ana estaba limpio');
select results_eq($$select * from pg_temp.odontograma_en(now() - interval '25 days')$$,
  $$values (26, 'oclusal'::text, 'caries'::text, 'por_tratar'::text)$$,
  'hace 25 días: la caries de 26, por tratar');
select results_eq($$select * from pg_temp.odontograma_en(now() - interval '15 days')$$,
  $$values (11, null::text, 'fractura'::text, 'por_tratar'::text), (26, 'oclusal', 'restauracion', 'realizado')$$,
  'hace 15 días: la 26 ya restaurada y la fractura de la 11');
select results_eq($$select * from pg_temp.odontograma_en(now() - interval '5 days')$$,
  $$values (11, null::text, 'fractura'::text, 'por_tratar'::text)$$,
  'hace 5 días: la restauración de 26 ya se había quitado');
select results_eq($$select * from pg_temp.odontograma_en(null)$$,
  $$values (11, null::text, 'fractura'::text, 'por_tratar'::text), (16, 'oclusal', 'caries', 'por_tratar')$$,
  'hoy: la fractura de la 11 y la caries de 16');

-- ── Las notas: su autor la cierra volviéndose a identificar con su código ────────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro')); -- entró hace una hora
select lives_ok(
  $$select pruebas.nombrar('nota_1_6', public.escribir_nota(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      'Evolución favorable (ficticia).', null, '{"actividad": "Revisión (ficticia)", "signos": {"ta": "120/80"}}'))$$,
  'el doctor escribe una nota con los campos de la NOM-013 (9.3)');
select results_eq(
  $$select texto, datos ->> 'actividad', estado from public.leer_notas(pruebas.id('paciente_a_2')) where id = pruebas.id('nota_1_6')$$,
  $$values ('Evolución favorable (ficticia).'::text, 'Revisión (ficticia)'::text, 'borrador'::text)$$,
  'nace en borrador, con sus campos');
select lives_ok($$select public.editar_nota(pruebas.id('nota_1_6'), 'Evolución favorable, sin dolor (ficticia).')$$,
  'su autor corrige el texto de su borrador');
select is((select datos ->> 'actividad' from public.leer_notas(pruebas.id('paciente_a_2')) where id = pruebas.id('nota_1_6')),
  'Revisión (ficticia)', 'y sin mandar los campos, los campos se quedan como estaban');
select throws_ok($$select public.cerrar_nota(pruebas.id('nota_1_6'))$$, '28000', null,
  'con el código que tecleó al entrar, hace una hora, no la cierra: tiene que volver a identificarse');
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'), interval '3 minutes');
select throws_ok($$select public.cerrar_nota(pruebas.id('nota_1_6'))$$, '28000', null, 'con uno de hace 3 minutos, tampoco');
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'), interval '-5 minutes');
select throws_ok($$select public.cerrar_nota(pruebas.id('nota_1_6'))$$, '28000', null,
  'ni con uno de «dentro de 5 minutos»: un reloj adelantado no cuenta');
select pruebas.recien_identificado(pruebas.id('doctora_a_rota'));
select throws_ok($$select public.cerrar_nota(pruebas.id('nota_1_6'))$$, '42501', null,
  'otro doctor, aunque acabe de identificarse, no cierra una nota ajena');
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'));
select is(public.cerrar_nota(pruebas.id('nota_1_6')), now(), 'con su código recién tecleado, su autor la cierra');
select pruebas.como_postgres();
select results_eq(
  $$select estado, identificado_en from clinico.notas where id = pruebas.id('nota_1_6')$$,
  $$values ('cerrada'::text, date_trunc('second', now() - interval '20 seconds'))$$,
  'queda cerrada, con la hora en que se identificó');

-- Cerrada no cambia ni por SQL: ni como postgres (el dueño de las tablas), ni con la llave de servicio
select throws_ok($$update clinico.notas set texto = 'Otro texto' where id = pruebas.id('nota_1_6')$$, 'P0001', null,
  'una nota cerrada no cambia por SQL');
select throws_ok($$update clinico.notas set datos = '{}' where id = pruebas.id('nota_1_6')$$, 'P0001', null, 'ni sus campos');
select throws_ok(
  $$update clinico.notas set estado = 'borrador', cerrada_en = null, identificado_en = null where id = pruebas.id('nota_1_6')$$,
  'P0001', null, 'ni se reabre');
select throws_ok($$delete from clinico.notas where id = pruebas.id('nota_1_6')$$, 'P0001', null, 'ni se borra');
select throws_ok('truncate clinico.notas cascade', 'P0001', null, 'ni se vacía la tabla');
set local role service_role;
select throws_ok($$update clinico.notas set texto = 'Otro texto' where id = pruebas.id('nota_1_6')$$, '42501', null,
  'la llave de servicio ni siquiera entra al esquema del expediente');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select public.editar_nota(pruebas.id('nota_1_6'), 'Otro texto')$$, 'P0001', null,
  'ni su autor la edita por la app');
select is((select texto from public.leer_notas(pruebas.id('paciente_a_2')) where id = pruebas.id('nota_1_6')),
  'Evolución favorable, sin dolor (ficticia).', 'su texto sigue como se cerró');

-- Un borrador sí se puede descartar, solo su autor
select lives_ok(
  $$select pruebas.nombrar('nota_tirar', public.escribir_nota(pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      'Borrador que se descarta (ficticio).'))$$,
  'el doctor empieza otro borrador');
select pruebas.como(pruebas.id('doctora_a_rota'));
select throws_ok($$select public.descartar_nota(pruebas.id('nota_tirar'))$$, '42501', null,
  'nadie descarta el borrador de otro');
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok($$select public.descartar_nota(pruebas.id('nota_tirar'))$$, 'su autor descarta su borrador');
select throws_ok($$select public.descartar_nota(pruebas.id('nota_1_6'))$$, 'P0001', null, 'una nota cerrada no se descarta');
select pruebas.como_postgres();
select results_eq(
  $$select operacion, antes, despues from public.bitacora where fila_id = pruebas.id('nota_tirar') order by id$$,
  $$values ('alta'::text, null::jsonb, null::jsonb), ('baja', null, null)$$,
  'el borrador descartado queda en la bitácora (alta y baja), sin su contenido');

select * from finish();
rollback;
