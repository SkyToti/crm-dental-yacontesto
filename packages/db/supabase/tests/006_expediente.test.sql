-- El expediente vive en el esquema clinico, que la API no ve, y solo se entra por las funciones de privado,
-- que revisan el puesto y anotan cada lectura en consultas (docs/decisiones/0005). Recepción y el asistente
-- no lo ven. Una nota cerrada no cambia ni con la llave maestra: se corrige con una adenda.
-- Datos ficticios (pruebas/escenario.sql): el expediente de Ana, paciente de A.
begin;
select plan(42);
select pruebas.escenario();

-- ── Recepción no lee notas, ni nada del expediente ───────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null, 'recepción no lee notas');
select throws_ok($$select * from privado.leer_historia(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni la historia clínica');
select throws_ok($$select * from privado.leer_odontograma(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni el odontograma');
select throws_ok($$select * from privado.leer_consentimientos(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni los consentimientos');
select throws_ok('select * from clinico.notas', '42501', null, 'ni entrando directo a la tabla');

-- ── El asistente de WhatsApp no ve nada del expediente ───────────────────────────────────────────────
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null, 'el asistente no lee notas');
select throws_ok($$select * from privado.leer_historia(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni la historia clínica');
select throws_ok($$select * from privado.leer_odontograma(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni el odontograma');
select throws_ok($$select * from privado.leer_consentimientos(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni los consentimientos');
select throws_ok('select * from clinico.historia_clinica', '42501', null, 'ni las tablas: la historia');
select throws_ok('select * from clinico.odontograma', '42501', null, 'ni el odontograma');
select throws_ok('select * from clinico.consentimientos', '42501', null, 'ni los consentimientos');

-- ── Ni otra empresa, ni quien ya no está, ni un paciente que no existe ───────────────────────────────
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'el dueño de otra empresa no lee el expediente');
select pruebas.como(pruebas.id('baja_a'));
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'quien está dado de baja tampoco');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select * from privado.leer_notas('00000000-0000-4000-8000-000000000000')$$, '42501', null,
  'un paciente que no existe da el mismo error que uno ajeno: no se sabe si existe');

-- ── El doctor y la dueña sí ──────────────────────────────────────────────────────────────────────────
select set_eq($$select id from privado.leer_notas(pruebas.id('paciente_a_1'))$$,
  array[pruebas.id('nota_cerrada'), pruebas.id('nota_borrador')],
  'el doctor lee las notas cerradas y su propio borrador');
select set_eq($$select seccion from privado.leer_historia(pruebas.id('paciente_a_1'))$$, array['patologicos'],
  'y la historia clínica');
select set_eq($$select id from privado.leer_odontograma(pruebas.id('paciente_a_1'))$$, array[pruebas.id('diente_a_1')],
  'y el odontograma');
select set_eq($$select id from privado.leer_consentimientos(pruebas.id('paciente_a_1'))$$, array[pruebas.id('consentimiento_a_1')],
  'y los consentimientos');
select pruebas.como(pruebas.id('doctora_a_rota'));
select set_eq($$select id from privado.leer_notas(pruebas.id('paciente_a_1'))$$, array[pruebas.id('nota_cerrada')],
  'otro doctor no ve un borrador ajeno');
select pruebas.como(pruebas.id('duena_a'));
select set_eq($$select id from privado.leer_notas(pruebas.id('paciente_a_1'))$$, array[pruebas.id('nota_cerrada')],
  'la dueña lee el expediente, sin borradores ajenos');

-- ── Una nota cerrada no cambia ───────────────────────────────────────────────────────────────────────
-- (cerrar pide el código recién tecleado desde 1.6: aquí lo trae, para que lo que se pruebe sea que ya estaba cerrada)
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'));
select throws_ok($$select privado.editar_nota(pruebas.id('nota_cerrada'), 'Otro texto')$$, 'P0001', null,
  'ni su autor la cambia');
select throws_ok($$select privado.cerrar_nota(pruebas.id('nota_cerrada'))$$, 'P0001', null, 'ni la vuelve a cerrar');
select pruebas.como_postgres();
select throws_ok($$update clinico.notas set texto = 'Otro texto' where id = pruebas.id('nota_cerrada')$$, 'P0001', null,
  'ni con la llave maestra, por SQL');
select throws_ok($$update clinico.notas set estado = 'borrador', cerrada_en = null where id = pruebas.id('nota_cerrada')$$,
  'P0001', null, 'ni reabriéndola');
select throws_ok($$delete from clinico.notas where id = pruebas.id('nota_cerrada')$$, 'P0001', null, 'ni borrándola');
select is((select texto from clinico.notas where id = pruebas.id('nota_cerrada')), 'Revisión de ejemplo (ficticia).',
  'su texto sigue igual');

-- ── El ciclo: borrador → cerrada, y la adenda ────────────────────────────────────────────────────────
select pruebas.recien_identificado(pruebas.id('doctor_a_centro'));
select lives_ok($$select privado.editar_nota(pruebas.id('nota_borrador'), 'Borrador corregido (ficticio).')$$,
  'el autor corrige su borrador');
select lives_ok($$select privado.cerrar_nota(pruebas.id('nota_borrador'))$$, 'y lo cierra');
select throws_ok($$select privado.editar_nota(pruebas.id('nota_borrador'), 'Otra vez')$$, 'P0001', null,
  'cerrada, ya no cambia');
select lives_ok(
  $$select pruebas.nombrar('nota_nueva',
      privado.escribir_nota(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Nota nueva (ficticia).'))$$,
  'el doctor empieza una nota');
select results_eq($$select estado from privado.leer_notas(pruebas.id('paciente_a_2'))$$, $$values ('borrador'::text)$$,
  'que nace en borrador');
select pruebas.como(pruebas.id('doctora_a_rota'));
select throws_ok($$select privado.editar_nota(pruebas.id('nota_nueva'), 'Ajeno')$$, '42501', null,
  'nadie edita el borrador de otro');
select throws_ok(
  $$select privado.escribir_nota(pruebas.id('paciente_a_2'), pruebas.id('a_centro'), 'Adenda (ficticia).', pruebas.id('nota_nueva'))$$,
  'P0001', null, 'la adenda va sobre una nota cerrada, no sobre un borrador');
select lives_ok(
  $$select pruebas.nombrar('adenda',
      privado.escribir_nota(pruebas.id('paciente_a_1'), pruebas.id('a_centro'), 'Adenda: era la pieza 17 (ficticia).',
                            pruebas.id('nota_cerrada')))$$,
  'una nota cerrada se corrige con una adenda, también de otro doctor');
select results_eq(
  $$select adenda_de from privado.leer_notas(pruebas.id('paciente_a_1')) where id = pruebas.id('adenda')$$,
  $$values (pruebas.id('nota_cerrada'))$$,
  'y la adenda dice qué nota corrige');

-- ── Quién no escribe en el expediente ────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select privado.escribir_nota(pruebas.id('paciente_a_1'), pruebas.id('a_centro'), 'De la dueña')$$,
  '42501', null, 'la dueña lee, pero sin ficha de doctor no escribe');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select privado.escribir_nota(pruebas.id('paciente_a_1'), pruebas.id('a_norte'), 'De recepción')$$,
  '42501', null, 'recepción no escribe');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok($$select privado.escribir_nota(pruebas.id('paciente_a_1'), pruebas.id('a_norte'), 'Fuera de mi sucursal')$$,
  '42501', null, 'un doctor no escribe en una sucursal donde no trabaja');

-- ── Lo demás solo crece: la historia, el odontograma y los consentimientos ───────────────────────────
select pruebas.como_postgres();
select throws_ok($$update clinico.historia_clinica set datos = '{}' where id = pruebas.id('historia_a_1')$$, 'P0001', null,
  'la historia clínica no se sobrescribe: cada cambio es una versión nueva');
select throws_ok($$delete from clinico.odontograma where id = pruebas.id('diente_a_1')$$, 'P0001', null,
  'un evento del odontograma no se borra');
select throws_ok('truncate clinico.consentimientos cascade', 'P0001', null, 'ni se vacían los consentimientos');

select * from finish();
rollback;
