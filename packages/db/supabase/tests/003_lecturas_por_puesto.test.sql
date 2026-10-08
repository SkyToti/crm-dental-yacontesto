-- Qué ve cada puesto: la matriz de permisos que aprobó Diego el 7-oct-2026
-- (docs/decisiones/0005-matriz-de-permisos.md). (E) toda su empresa · (S) solo las sucursales donde
-- trabaja; el dueño, todas. Pacientes, doctores y servicios son de la empresa; citas, sillones y horarios,
-- de la sucursal. Datos ficticios (pruebas/escenario.sql).
begin;
select plan(45);
select pruebas.escenario();

-- ── La dueña de A: todo lo de su empresa ─────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select set_eq('select id from public.citas',
  array[pruebas.id('cita_a_centro'), pruebas.id('cita_a_norte')],
  'dueña: las citas de sus dos sucursales');
select set_eq('select id from public.sillones',
  array[pruebas.id('sillon_a_centro_1'), pruebas.id('sillon_a_centro_2'), pruebas.id('sillon_a_norte_1')],
  'dueña: los sillones de sus dos sucursales');
select set_eq('select id from public.horarios_doctor',
  array[pruebas.id('horario_dr_centro_lun'), pruebas.id('horario_dra_rota_mar_centro'), pruebas.id('horario_dra_rota_mie_norte')],
  'dueña: los horarios de sus dos sucursales');
select set_eq('select id from public.pacientes',
  array[pruebas.id('paciente_a_1'), pruebas.id('paciente_a_2')],
  'dueña: los pacientes de su empresa');
select set_eq('select id from public.doctores',
  array[pruebas.id('dr_centro'), pruebas.id('dra_rota')],
  'dueña: los doctores de su empresa');
select set_eq('select id from public.servicios', array[pruebas.id('limpieza_a')], 'dueña: el catálogo de su empresa');
select is((select count(*)::int from public.miembros), 6, 'dueña: todo su equipo, también quien está dado de baja');
select is((select count(*)::int from public.miembro_sucursales), 6, 'dueña: a qué sucursal va cada quien');
select ok((select bool_and(empresa_id = pruebas.id('empresa_a')) from public.bitacora),
  'dueña: la bitácora de su empresa, y nada de otra');

-- ── El doctor de Centro: la agenda de Centro y los pacientes de la empresa ───────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'));
select set_eq('select id from public.citas', array[pruebas.id('cita_a_centro')], 'doctor de Centro: solo las citas de Centro');
select set_eq('select id from public.sillones',
  array[pruebas.id('sillon_a_centro_1'), pruebas.id('sillon_a_centro_2')],
  'doctor de Centro: solo los sillones de Centro');
select set_eq('select id from public.horarios_doctor',
  array[pruebas.id('horario_dr_centro_lun'), pruebas.id('horario_dra_rota_mar_centro')],
  'doctor de Centro: los horarios de Centro, también el de la doctora que rota');
select set_eq('select id from public.pacientes',
  array[pruebas.id('paciente_a_1'), pruebas.id('paciente_a_2')],
  'doctor: los pacientes de toda su empresa');
select set_eq('select id from public.doctores',
  array[pruebas.id('dr_centro'), pruebas.id('dra_rota')],
  'doctor: los doctores de su empresa');
select set_eq('select usuario_id from public.miembros', array[pruebas.id('doctor_a_centro')],
  'doctor: de los miembros, solo su renglón');
select set_eq('select sucursal_id from public.miembro_sucursales', array[pruebas.id('a_centro')],
  'doctor: solo sus sucursales');
select is_empty('select 1 from public.bitacora', 'doctor: no ve la bitácora');
select is_empty('select 1 from public.consultas', 'doctor: no ve quién abrió cada expediente');

-- ── La doctora que rota: lo de sus dos sucursales ────────────────────────────────────────────────────
select pruebas.como(pruebas.id('doctora_a_rota'));
select set_eq('select id from public.citas',
  array[pruebas.id('cita_a_centro'), pruebas.id('cita_a_norte')],
  'la doctora que rota: las citas de sus dos sucursales');
select set_eq('select id from public.horarios_doctor',
  array[pruebas.id('horario_dr_centro_lun'), pruebas.id('horario_dra_rota_mar_centro'), pruebas.id('horario_dra_rota_mie_norte')],
  'y los horarios de las dos');

-- ── Recepción de Norte: la agenda de Norte y el contacto de los pacientes ────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select set_eq('select id from public.citas', array[pruebas.id('cita_a_norte')], 'recepción de Norte: solo las citas de Norte');
select set_eq('select id from public.sillones', array[pruebas.id('sillon_a_norte_1')], 'recepción de Norte: solo los sillones de Norte');
select set_eq('select id from public.horarios_doctor', array[pruebas.id('horario_dra_rota_mie_norte')],
  'recepción de Norte: solo los horarios de Norte');
select set_eq('select id from public.pacientes',
  array[pruebas.id('paciente_a_1'), pruebas.id('paciente_a_2')],
  'recepción: los pacientes de su empresa, con su contacto');
select set_eq('select id from public.sucursales',
  array[pruebas.id('a_centro'), pruebas.id('a_norte')],
  'recepción: la lista de sucursales de su empresa');
select set_eq('select id from public.servicios', array[pruebas.id('limpieza_a')], 'recepción: el catálogo');
select is_empty('select 1 from public.bitacora', 'recepción: no ve la bitácora');

-- ── El asistente de WhatsApp: solo la agenda de su sucursal ──────────────────────────────────────────
select pruebas.como(pruebas.id('asistente_a_centro'));
select set_eq('select id from public.citas', array[pruebas.id('cita_a_centro')], 'asistente: las citas de su sucursal');
select is_empty('select 1 from public.pacientes', 'asistente: no lee la lista de pacientes');
select set_eq('select id from public.doctores',
  array[pruebas.id('dr_centro'), pruebas.id('dra_rota')],
  'asistente: los doctores, para agendar');
select set_eq('select id from public.servicios', array[pruebas.id('limpieza_a')], 'asistente: el catálogo, para agendar');
select set_eq('select id from public.horarios_doctor',
  array[pruebas.id('horario_dr_centro_lun'), pruebas.id('horario_dra_rota_mar_centro')],
  'asistente: los horarios de su sucursal');
select set_eq('select id from public.sillones',
  array[pruebas.id('sillon_a_centro_1'), pruebas.id('sillon_a_centro_2')],
  'asistente: los sillones de su sucursal');
select set_eq('select usuario_id from public.miembros', array[pruebas.id('asistente_a_centro')],
  'asistente: de los miembros, solo su renglón');

-- ── Quien está dado de baja ya no ve nada ────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('baja_a'));
select is_empty('select 1 from public.citas', 'dada de baja: ya no ve citas');
select is_empty('select 1 from public.pacientes', 'ni pacientes');
select is_empty('select 1 from public.doctores', 'ni doctores');

-- ── La empresa B no ve nada de A ─────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('dueno_b'));
select set_eq('select id from public.citas', array[pruebas.id('cita_b_sur')], 'dueño de B: solo las citas de B');
select set_eq('select id from public.pacientes', array[pruebas.id('paciente_b_1')], 'dueño de B: solo los pacientes de B');
select ok((select bool_and(empresa_id = pruebas.id('empresa_b')) from public.bitacora),
  'dueño de B: ni un renglón de la bitácora de A');
select pruebas.como(pruebas.id('recepcion_b'));
select set_eq('select id from public.citas', array[pruebas.id('cita_b_sur')], 'recepción de B: solo las citas de B');
select set_eq('select id from public.doctores', array[pruebas.id('dr_b')], 'recepción de B: solo los doctores de B');

-- ── Sin sesión, nada ─────────────────────────────────────────────────────────────────────────────────
select pruebas.como_anonimo();
select throws_ok('select 1 from public.citas', '42501', null, 'sin sesión: ni las citas');
select throws_ok('select 1 from public.pacientes', '42501', null, 'ni los pacientes');
select throws_ok('select 1 from public.bitacora', '42501', null, 'ni la bitácora');

select * from finish();
rollback;
