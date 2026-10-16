-- El motivo de una cancelación (F2.1, docs/PLAN-FASE-2.md; docs/decisiones/0014; lo abierto de 1.4). Lo guarda
-- cambiar_estado_cita al cancelar y lo borra al reactivar; solo existe en una cita cancelada (una restricción), y es
-- opcional: el bot y la app de antes cancelan sin él. Cambiarlo sube la versión, como todo cambio de la cita, y la
-- bitácora lo anota. Quien no puede cancelar una cita tampoco le pone motivo. Datos ficticios (pruebas/escenario.sql).
begin;
select plan(21);
select pruebas.escenario();

-- ── La columna ───────────────────────────────────────────────────────────────────────────────────────
select has_column('public', 'citas', 'motivo_cancelacion', 'cada cita guarda el motivo de su cancelación');
select col_is_null('public', 'citas', 'motivo_cancelacion', 'y puede ir vacío: el motivo es opcional');

-- ── Recepción de Norte cancela con motivo, y al reactivar se borra ───────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq(
  $$select resultado, version from public.cambiar_estado_cita(pruebas.id('cita_a_norte'), 1, 'cancelada', 'El paciente avisó que no viene')$$,
  $$values ('listo'::text, 2)$$,
  'recepción cancela con su motivo, y la versión sube');
select results_eq(
  $$select estado::text, motivo_cancelacion from public.citas where id = pruebas.id('cita_a_norte')$$,
  $$values ('cancelada'::text, 'El paciente avisó que no viene'::text)$$,
  'la cita queda cancelada, con su motivo');
select results_eq(
  $$select resultado from public.cambiar_estado_cita(pruebas.id('cita_a_norte'), 2, 'agendada')$$,
  $$values ('listo'::text)$$,
  'la reactiva (así deshace la pantalla)');
select results_eq(
  $$select estado::text, motivo_cancelacion, version from public.citas where id = pruebas.id('cita_a_norte')$$,
  $$values ('agendada'::text, null::text, 3)$$,
  'y el motivo se borra');
select results_eq(
  $$select resultado from public.cambiar_estado_cita(pruebas.id('cita_a_norte'), 3, 'cancelada')$$,
  $$values ('listo'::text)$$,
  'sin motivo también se cancela, como lo hacen el bot y la app de antes');
select is((select motivo_cancelacion from public.citas where id = pruebas.id('cita_a_norte')), null, 'y el motivo queda vacío');
select results_eq(
  $$select resultado from public.cambiar_estado_cita(pruebas.id('cita_a_norte'), 4, 'agendada', 'Esto no es una cancelación')$$,
  $$values ('listo'::text)$$,
  'un motivo al reactivar...');
select is((select motivo_cancelacion from public.citas where id = pruebas.id('cita_a_norte')), null, '... no se guarda: solo cancelar lleva motivo');
select results_eq(
  $$select resultado from public.cambiar_estado_cita(pruebas.id('cita_a_norte'), 5, 'cancelada', '   ')$$,
  $$values ('listo'::text)$$,
  'un motivo en blanco...');
select is((select motivo_cancelacion from public.citas where id = pruebas.id('cita_a_norte')), null, '... es como ninguno');

-- ── La regla vive en la base ─────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select throws_ok(
  $$update public.citas set motivo_cancelacion = 'Sin cancelar (ejemplo)' where id = pruebas.id('cita_a_centro')$$,
  '23514', null, 'una cita que no está cancelada no lleva motivo');
select throws_ok(
  $$select * from public.cambiar_estado_cita(pruebas.id('cita_a_norte'), 6, 'cancelada', repeat('a', 201))$$,
  '23514', null, 'ni uno de más de 200 caracteres');
select results_eq(
  $$update public.citas set motivo_cancelacion = 'La va a reagendar' where id = pruebas.id('cita_a_norte') returning version$$,
  $$values (7)$$,
  'la dueña corrige el motivo de una cancelada y la versión sube: otra pantalla no la pisa con su «Deshacer»');

-- ── La recepcionista de WhatsApp cancela con el motivo que le pone la puerta ─────────────────────────
select pruebas.como_postgres();
insert into pruebas.ids (nombre) values ('del_whatsapp');
insert into public.citas (id, empresa_id, sucursal_id, doctor_id, paciente_id, rango) values
  (pruebas.id('del_whatsapp'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('paciente_a_2'),
   tstzrange('2026-10-19 10:00-06', '2026-10-19 10:30-06'));
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq(
  $$select resultado from public.cambiar_estado_cita(pruebas.id('del_whatsapp'), 1, 'cancelada', 'El paciente la canceló por WhatsApp')$$,
  $$values ('listo'::text)$$,
  'el asistente cancela por WhatsApp, con su motivo');
select is((select motivo_cancelacion from public.citas where id = pruebas.id('del_whatsapp')), 'El paciente la canceló por WhatsApp',
  'y queda guardado');
select is_empty(
  $$update public.citas set motivo_cancelacion = 'Otro motivo' where id = pruebas.id('del_whatsapp') returning id$$,
  'ya cancelada, el asistente no le cambia el motivo: eso es del personal');

-- ── Quien no puede cancelar una cita tampoco le pone motivo ──────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$select * from public.cambiar_estado_cita(pruebas.id('cita_a_centro'), 1, 'cancelada', 'No es de su sucursal')$$,
  '42501', null, 'recepción de Norte no cancela una cita de Centro, ni con motivo');
select pruebas.como(pruebas.id('dueno_b'));
select is_empty(
  $$update public.citas set motivo_cancelacion = 'De otra empresa' where id = pruebas.id('cita_a_norte') returning id$$,
  'ni el dueño de B le pone motivo a una cita de A');

-- ── La bitácora ──────────────────────────────────────────────────────────────────────────────────────
select pruebas.como_postgres();
select ok(
  exists (select 1 from public.bitacora b where b.tabla = 'public.citas' and b.fila_id = pruebas.id('cita_a_norte')
            and b.usuario_id = pruebas.id('recepcion_a_norte') and 'motivo_cancelacion' = any (b.campos)
            and b.despues ->> 'motivo_cancelacion' = 'El paciente avisó que no viene'),
  'la bitácora anota el motivo, con quién canceló');

select * from finish();
rollback;
