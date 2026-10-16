-- La cita confirmada y el recordatorio por WhatsApp (F2.3, docs/PLAN-FASE-2.md; docs/decisiones/0016).
--
-- Si el paciente va o no puede, cuándo lo dijo y por dónde: lo anota confirmar_cita, y la base pone la hora y el
-- origen según el puesto de quien lo anota (la recepcionista de WhatsApp, recepción por teléfono o el doctor), como el
-- origen de la cita. Nadie escribe estas columnas directo. No suben la versión: no le estorban a otra pantalla. Mover la
-- cita a otra hora u otra sucursal, o cancelarla, las borra, y el recordatorio también: el paciente confirmó otra cosa.
-- El recordatorio lo aparta la recepcionista de WhatsApp antes de mandarlo (solo un corrido gana) y lo suelta si Meta
-- dice que no. Datos ficticios (pruebas/escenario.sql).
begin;
select plan(41);
select pruebas.escenario();

-- Mañana, a una hora de Cuernavaca: confirmar y apartar solo valen para citas por venir
create function pruebas.manana(p_hora text) returns timestamptz language sql stable as $$
  select (((now() at time zone 'America/Mexico_City')::date + 1) + p_hora::time) at time zone 'America/Mexico_City'
$$;
insert into pruebas.ids (nombre) values ('centro_manana'), ('norte_manana'), ('cancelada_manana');
insert into public.citas (id, empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, rango, estado) values
  (pruebas.id('centro_manana'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), pruebas.id('sillon_a_centro_1'),
   pruebas.id('paciente_a_1'), tstzrange(pruebas.manana('10:00'), pruebas.manana('10:45')), 'agendada'),
  (pruebas.id('norte_manana'), pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'), null,
   pruebas.id('paciente_a_2'), tstzrange(pruebas.manana('12:00'), pruebas.manana('12:30')), 'agendada'),
  (pruebas.id('cancelada_manana'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'), null,
   pruebas.id('paciente_a_2'), tstzrange(pruebas.manana('13:00'), pruebas.manana('13:30')), 'cancelada');

-- ── Las columnas ─────────────────────────────────────────────────────────────────────────────────────
select col_type_is('public', 'citas', 'confirmacion', 'confirmacion_cita', 'la cita guarda si el paciente va o no puede');
select has_column('public', 'citas', 'confirmacion_en', 'cuándo lo dijo');
select col_type_is('public', 'citas', 'confirmacion_origen', 'origen_cita', 'y por dónde: WhatsApp, recepción o el doctor');
select has_column('public', 'citas', 'recordatorio_en', 'y cuándo le salió el recordatorio por WhatsApp');

-- ── Nadie las escribe directo ────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$update public.citas set confirmacion = 'confirmada' where id = pruebas.id('norte_manana')$$, '42501', null,
  'recepción no escribe la confirmación directo: pasa por confirmar_cita');
select throws_ok($$update public.citas set recordatorio_en = now() where id = pruebas.id('norte_manana')$$, '42501', null,
  'ni el recordatorio');
select throws_ok(
  $$insert into public.citas (empresa_id, sucursal_id, doctor_id, paciente_id, rango, confirmacion)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'), pruebas.id('paciente_a_2'),
            tstzrange(pruebas.manana('16:00'), pruebas.manana('16:30')), 'confirmada')$$,
  '42501', null, 'ni una cita nace confirmada');

-- ── Recepción la confirma por teléfono ───────────────────────────────────────────────────────────────
select results_eq(
  $$select resultado, version from public.confirmar_cita(pruebas.id('norte_manana'), 1, 'confirmada')$$,
  $$values ('listo'::text, 1)$$,
  'recepción de Norte la confirma por teléfono, y la versión no sube: no le estorba a otra pantalla');
select results_eq(
  $$select confirmacion::text, confirmacion_origen::text, confirmacion_en = now() from public.citas where id = pruebas.id('norte_manana')$$,
  $$values ('confirmada'::text, 'recepcion'::text, true)$$,
  'queda confirmada por recepción, con su hora');
select results_eq(
  $$select resultado from public.confirmar_cita(pruebas.id('norte_manana'), 1, 'no_puede')$$,
  $$values ('listo'::text)$$,
  'el paciente vuelve a llamar: ya no puede ir');
select is((select confirmacion::text from public.citas where id = pruebas.id('norte_manana')), 'no_puede', 'y recepción lo cambia');
select throws_ok($$select * from public.confirmar_cita(pruebas.id('centro_manana'), 1, 'confirmada')$$, '42501', null,
  'recepción de Norte no confirma una cita de Centro');
select pruebas.como_postgres();
select results_eq(
  $$select usuario_id, campos from public.bitacora
    where tabla = 'public.citas' and fila_id = pruebas.id('norte_manana') and operacion = 'cambio' order by id limit 1$$,
  $$values (pruebas.id('recepcion_a_norte'), array['confirmacion', 'confirmacion_en', 'confirmacion_origen'])$$,
  'la bitácora anota la confirmación con quien la anotó');

-- ── La recepcionista de WhatsApp: el paciente contesta el recordatorio ───────────────────────────────
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq(
  $$select resultado, version from public.confirmar_cita(pruebas.id('centro_manana'), 1, 'confirmada')$$,
  $$values ('listo'::text, 1)$$,
  'la recepcionista de WhatsApp anota el «sí» del paciente');
select is((select confirmacion_origen::text from public.citas where id = pruebas.id('centro_manana')), 'whatsapp',
  'por WhatsApp: lo pone la base según el puesto');
select results_eq($$select resultado, version from public.confirmar_cita(pruebas.id('centro_manana'), 7, 'confirmada')$$,
  $$values ('cambio'::text, 1)$$, 'con una versión vieja contesta «cambio»: la movieron y el paciente confirmó otra hora');
select results_eq($$select resultado from public.confirmar_cita(pruebas.id('cancelada_manana'), 1, 'confirmada')$$,
  $$values ('no_se_puede'::text)$$, 'una cancelada no se confirma');
select results_eq($$select resultado from public.confirmar_cita(pruebas.id('cita_a_centro'), 1, 'confirmada')$$,
  $$values ('no_se_puede'::text)$$, 'ni una que ya pasó');
select throws_ok($$select * from public.confirmar_cita(pruebas.id('norte_manana'), 1, 'confirmada')$$, '42501', null,
  'ni una de otra sucursal');
select throws_ok($$select * from public.confirmar_cita(pruebas.id('centro_manana'), 1, null)$$, '22023', null, 'sin respuesta, nada');
select pruebas.como(pruebas.id('asistente_a_centro'), 'aal1');
select throws_ok($$select * from public.confirmar_cita(pruebas.id('centro_manana'), 1, 'confirmada')$$, '42501', null,
  'sin la sesión completa, nada');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select * from public.confirmar_cita(pruebas.id('centro_manana'), 1, 'confirmada')$$, '42501', null,
  'ni el dueño de otra empresa');
select pruebas.como(pruebas.id('doctor_a_centro'));
select results_eq($$select resultado from public.confirmar_cita(pruebas.id('centro_manana'), 1, 'confirmada')$$,
  $$values ('listo'::text)$$, 'el doctor también la puede anotar');
select is((select confirmacion_origen::text from public.citas where id = pruebas.id('centro_manana')), 'doctor', 'y queda a su nombre');

-- ── El recordatorio: lo aparta la recepcionista de WhatsApp, una sola vez ────────────────────────────
select pruebas.como(pruebas.id('asistente_a_centro'));
select is(public.recordatorio_de_cita(pruebas.id('centro_manana'), 1, true), 'listo', 'aparta el recordatorio antes de mandarlo');
select is((select recordatorio_en = now() from public.citas where id = pruebas.id('centro_manana')), true, 'con su hora');
select is(public.recordatorio_de_cita(pruebas.id('centro_manana'), 1, true), 'ya',
  'otro corrido que llega después oye «ya»: no sale dos veces');
select is((select version from public.citas where id = pruebas.id('centro_manana')), 1, 'y la versión no sube');
select is(public.recordatorio_de_cita(pruebas.id('centro_manana'), 1, false), 'listo', 'Meta dijo que no: lo suelta');
select is((select recordatorio_en from public.citas where id = pruebas.id('centro_manana')), null, 'y queda para el siguiente corrido');
select is(public.recordatorio_de_cita(pruebas.id('cancelada_manana'), 1, true), 'no_se_puede', 'a una cancelada no le sale recordatorio');
select is(public.recordatorio_de_cita(pruebas.id('centro_manana'), 9, true), 'cambio', 'con una versión vieja, «cambio»');
select throws_ok($$select public.recordatorio_de_cita(pruebas.id('norte_manana'), 1, true)$$, '42501', null, 'ni de otra sucursal');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select public.recordatorio_de_cita(pruebas.id('norte_manana'), 1, true)$$, '42501', null,
  'recepción no aparta recordatorios: los manda la recepcionista de WhatsApp');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is(public.recordatorio_de_cita(pruebas.id('centro_manana'), 1, true), 'listo', 'lo vuelve a apartar');
select pruebas.como_postgres();
select results_eq(
  $$select usuario_id, campos from public.bitacora
    where tabla = 'public.citas' and fila_id = pruebas.id('centro_manana') and operacion = 'cambio' and campos = array['recordatorio_en']
    order by id limit 1$$,
  $$values (pruebas.id('asistente_a_centro'), array['recordatorio_en'])$$,
  'la bitácora anota quién apartó el recordatorio');

-- ── Mover la cita o cancelarla borra la confirmación y el recordatorio ───────────────────────────────
update public.citas set sillon_id = pruebas.id('sillon_a_centro_2') where id = pruebas.id('centro_manana');
select results_eq(
  $$select confirmacion::text, recordatorio_en is not null from public.citas where id = pruebas.id('centro_manana')$$,
  $$values ('confirmada'::text, true)$$,
  'cambiarle el sillón no: el paciente va a la misma hora');
update public.citas set rango = tstzrange(pruebas.manana('11:00'), pruebas.manana('11:45')) where id = pruebas.id('centro_manana');
select results_eq(
  $$select confirmacion, confirmacion_en, confirmacion_origen, recordatorio_en from public.citas where id = pruebas.id('centro_manana')$$,
  $$values (null::public.confirmacion_cita, null::timestamptz, null::public.origen_cita, null::timestamptz)$$,
  'moverla a otra hora borra la confirmación y el recordatorio: el paciente confirmó otra hora, y le sale uno nuevo');
update public.citas set sucursal_id = pruebas.id('a_centro') where id = pruebas.id('norte_manana');
select is((select confirmacion from public.citas where id = pruebas.id('norte_manana')), null, 'llevarla a otra sucursal, también');
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq($$select resultado from public.confirmar_cita(pruebas.id('centro_manana'), 3, 'confirmada')$$,
  $$values ('listo'::text)$$, 'la vuelve a confirmar con la versión nueva');
select pruebas.como_postgres();
update public.citas set estado = 'cancelada' where id = pruebas.id('centro_manana');
select results_eq(
  $$select confirmacion, recordatorio_en from public.citas where id = pruebas.id('centro_manana')$$,
  $$values (null::public.confirmacion_cita, null::timestamptz)$$,
  'y cancelarla también');

select * from finish();
rollback;
