-- El escenario de las pruebas de permisos (subfase 1.1). Solo existe en las pruebas (PGlite): el arnés lo
-- carga después de las migraciones, y cada archivo de supabase/tests lo arma con `select pruebas.escenario();`.
--
-- Dos empresas ficticias, con un usuario de cada puesto (docs/decisiones/0005-matriz-de-permisos.md):
--   A: la dueña; un doctor de Centro; una doctora que rota (Centro y Norte); recepción de Norte; el asistente
--      de WhatsApp de Centro, con su llave (1.5); y una recepcionista dada de baja.
--   B: su dueño y su recepcionista, en la sucursal Sur.
-- Desde F2.1, con días cerrados y abiertos por fecha en diciembre, lejos de las fechas de las demás pruebas.
-- Los ids se piden por nombre, pruebas.id('recepcion_a_norte'), para que cada prueba se lea como la matriz.

create table pruebas.ids (
  nombre text primary key,
  id uuid not null default gen_random_uuid()
);
grant select on pruebas.ids to anon, authenticated, service_role;

-- El id de algo del escenario, por su nombre. Un nombre que no existe truena: un error de dedo no debe pasar
-- por «no ve nada».
create function pruebas.id(p_nombre text) returns uuid language plpgsql stable as $$
declare
  v_id uuid;
begin
  select i.id into v_id from pruebas.ids i where i.nombre = p_nombre;
  if v_id is null then
    raise exception 'pruebas.id: «%» no está en el escenario', p_nombre;
  end if;
  return v_id;
end
$$;

-- Le pone nombre a algo que creó una prueba (una cita, una nota) para pedirlo después con pruebas.id().
-- Corre con permisos de su dueño para poder anotarlo, sea quien sea el que esté «del otro lado».
create function pruebas.nombrar(p_nombre text, p_id uuid) returns uuid language sql security definer as $$
  insert into pruebas.ids (nombre, id) values (p_nombre, p_id) returning id
$$;

-- Agenda una cita como quien esté «del otro lado» en ese momento, con sus permisos. Las horas son de
-- Cuernavaca (America/Mexico_City: UTC−6 todo el año desde 2022). Devuelve el id de la cita.
create function pruebas.agendar(
  p_doctor text, p_sillon text, p_desde text, p_hasta text,
  p_sucursal text default 'a_centro', p_paciente text default 'paciente_a_2', p_estado text default 'agendada'
) returns uuid language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.citas (empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, rango, estado)
  values (
    pruebas.id(case when left(p_sucursal, 2) = 'b_' then 'empresa_b' else 'empresa_a' end),
    pruebas.id(p_sucursal),
    pruebas.id(p_doctor),
    case when p_sillon is not null then pruebas.id(p_sillon) end,
    pruebas.id(p_paciente),
    tstzrange((p_desde || '-06')::timestamptz, (p_hasta || '-06')::timestamptz),
    p_estado::public.estado_cita
  )
  returning id into v_id;
  return v_id;
end
$$;

grant execute on function pruebas.id(text), pruebas.nombrar(text, uuid),
  pruebas.agendar(text, text, text, text, text, text, text) to anon, authenticated, service_role;

create function pruebas.escenario() returns void language plpgsql as $$
begin
  insert into pruebas.ids (nombre) values
    ('empresa_a'), ('empresa_b'), ('a_centro'), ('a_norte'), ('b_sur'),
    ('duena_a'), ('doctor_a_centro'), ('doctora_a_rota'), ('recepcion_a_norte'), ('asistente_a_centro'), ('baja_a'),
    ('dueno_b'), ('recepcion_b'),
    ('dr_centro'), ('dra_rota'), ('dr_b'),
    ('sillon_a_centro_1'), ('sillon_a_centro_2'), ('sillon_a_norte_1'), ('sillon_b_sur_1'),
    ('horario_dr_centro_lun'), ('horario_dra_rota_mar_centro'), ('horario_dra_rota_mie_norte'), ('horario_dr_b_lun'),
    ('limpieza_a'), ('limpieza_b'),
    ('paciente_a_1'), ('paciente_a_2'), ('paciente_b_1'),
    ('cita_a_centro'), ('cita_a_norte'), ('cita_b_sur'), ('llave_a_centro'), ('restablecimiento_a'),
    ('nota_cerrada'), ('nota_borrador'), ('historia_a_1'), ('diente_a_1'), ('consentimiento_a_1'),
    ('cierre_a_norte_navidad'), ('cierre_dr_centro_vacaciones'), ('apertura_dra_rota_norte'), ('cierre_b_sur');

  insert into auth.users (id, email)
  select i.id, i.nombre || '@ejemplo.test' from pruebas.ids i
  where i.nombre in ('duena_a', 'doctor_a_centro', 'doctora_a_rota', 'recepcion_a_norte', 'asistente_a_centro',
                     'baja_a', 'dueno_b', 'recepcion_b');

  insert into public.empresas (id, nombre) values
    (pruebas.id('empresa_a'), 'Clínica A (ficticia)'),
    (pruebas.id('empresa_b'), 'Clínica B (ficticia)');
  insert into public.sucursales (id, empresa_id, nombre) values
    (pruebas.id('a_centro'), pruebas.id('empresa_a'), 'Centro'),
    (pruebas.id('a_norte'), pruebas.id('empresa_a'), 'Norte'),
    (pruebas.id('b_sur'), pruebas.id('empresa_b'), 'Sur');

  insert into public.miembros (empresa_id, usuario_id, puesto, activo) values
    (pruebas.id('empresa_a'), pruebas.id('duena_a'), 'dueno', true),
    (pruebas.id('empresa_a'), pruebas.id('doctor_a_centro'), 'doctor', true),
    (pruebas.id('empresa_a'), pruebas.id('doctora_a_rota'), 'doctor', true),
    (pruebas.id('empresa_a'), pruebas.id('recepcion_a_norte'), 'recepcion', true),
    (pruebas.id('empresa_a'), pruebas.id('asistente_a_centro'), 'asistente', true),
    (pruebas.id('empresa_a'), pruebas.id('baja_a'), 'recepcion', false),
    (pruebas.id('empresa_b'), pruebas.id('dueno_b'), 'dueno', true),
    (pruebas.id('empresa_b'), pruebas.id('recepcion_b'), 'recepcion', true);
  -- El dueño ve todas las sucursales de su empresa sin renglones aquí; los demás, solo las suyas
  insert into public.miembro_sucursales (empresa_id, usuario_id, sucursal_id) values
    (pruebas.id('empresa_a'), pruebas.id('doctor_a_centro'), pruebas.id('a_centro')),
    (pruebas.id('empresa_a'), pruebas.id('doctora_a_rota'), pruebas.id('a_centro')),
    (pruebas.id('empresa_a'), pruebas.id('doctora_a_rota'), pruebas.id('a_norte')),
    (pruebas.id('empresa_a'), pruebas.id('recepcion_a_norte'), pruebas.id('a_norte')),
    (pruebas.id('empresa_a'), pruebas.id('asistente_a_centro'), pruebas.id('a_centro')),
    (pruebas.id('empresa_a'), pruebas.id('baja_a'), pruebas.id('a_centro')),
    (pruebas.id('empresa_b'), pruebas.id('recepcion_b'), pruebas.id('b_sur'));

  -- La llave del asistente de Centro (subfase 1.5): solo su hash y su prefijo, como la emite YaContesto
  insert into public.llaves_asistente (id, empresa_id, usuario_id, prefijo, hash) values
    (pruebas.id('llave_a_centro'), pruebas.id('empresa_a'), pruebas.id('asistente_a_centro'),
     'crm1.' || left(replace(pruebas.id('llave_a_centro')::text, '-', ''), 8), md5('llave de ejemplo') || md5('ficticia'));

  -- La dueña le restableció el código de la app a la doctora que rota (la holgura, CRM-H1): lo hizo la función de
  -- Vercel con su token; aquí, el renglón que dejó
  insert into public.restablecimientos (id, empresa_id, usuario_id, que, hecho_por) values
    (pruebas.id('restablecimiento_a'), pruebas.id('empresa_a'), pruebas.id('doctora_a_rota'), 'codigo', pruebas.id('duena_a'));

  -- Los doctores de A tienen usuario: sus notas quedan ligadas a su cédula. El de B no entra al CRM.
  insert into public.doctores (id, empresa_id, usuario_id, nombre, cedula, especialidad) values
    (pruebas.id('dr_centro'), pruebas.id('empresa_a'), pruebas.id('doctor_a_centro'), 'Dr. Centro (ficticio)', '1234567', 'Odontología general'),
    (pruebas.id('dra_rota'), pruebas.id('empresa_a'), pruebas.id('doctora_a_rota'), 'Dra. Rota (ficticia)', '7654321', 'Ortodoncia'),
    (pruebas.id('dr_b'), pruebas.id('empresa_b'), null, 'Dr. B (ficticio)', null, null);

  insert into public.sillones (id, empresa_id, sucursal_id, nombre) values
    (pruebas.id('sillon_a_centro_1'), pruebas.id('empresa_a'), pruebas.id('a_centro'), 'Sillón 1'),
    (pruebas.id('sillon_a_centro_2'), pruebas.id('empresa_a'), pruebas.id('a_centro'), 'Sillón 2'),
    (pruebas.id('sillon_a_norte_1'), pruebas.id('empresa_a'), pruebas.id('a_norte'), 'Sillón 1'),
    (pruebas.id('sillon_b_sur_1'), pruebas.id('empresa_b'), pruebas.id('b_sur'), 'Sillón 1');

  -- La doctora que rota: martes en Centro y miércoles en Norte (1 = lunes … 7 = domingo)
  insert into public.horarios_doctor (id, empresa_id, doctor_id, sucursal_id, dia, abre, cierra) values
    (pruebas.id('horario_dr_centro_lun'), pruebas.id('empresa_a'), pruebas.id('dr_centro'), pruebas.id('a_centro'), 1, '09:00', '14:00'),
    (pruebas.id('horario_dra_rota_mar_centro'), pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_centro'), 2, '09:00', '14:00'),
    (pruebas.id('horario_dra_rota_mie_norte'), pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_norte'), 3, '09:00', '14:00'),
    (pruebas.id('horario_dr_b_lun'), pruebas.id('empresa_b'), pruebas.id('dr_b'), pruebas.id('b_sur'), 1, '09:00', '14:00');

  -- Lo de por fecha (F2.1): Norte cierra en Navidad; el Dr. Centro se va de vacaciones a fin de año; la doctora que rota
  -- abre un sábado en Norte (una campaña); B cierra en Navidad. Fechas lejos de las que usan las demás pruebas
  insert into public.dias_cerrados (id, empresa_id, sucursal_id, doctor_id, desde, hasta, motivo) values
    (pruebas.id('cierre_a_norte_navidad'), pruebas.id('empresa_a'), pruebas.id('a_norte'), null, '2026-12-24', '2026-12-25', 'Navidad (ejemplo)'),
    (pruebas.id('cierre_dr_centro_vacaciones'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
     '2026-12-28', '2026-12-31', 'Vacaciones (ejemplo)'),
    (pruebas.id('cierre_b_sur'), pruebas.id('empresa_b'), pruebas.id('b_sur'), null, '2026-12-25', '2026-12-25', 'Navidad (ejemplo)');
  insert into public.dias_abiertos (id, empresa_id, sucursal_id, doctor_id, fecha, abre, cierra, motivo) values
    (pruebas.id('apertura_dra_rota_norte'), pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'),
     '2026-12-19', '09:00', '13:00', 'Campaña (ejemplo)');

  insert into public.servicios (id, empresa_id, nombre, duracion_min, precio) values
    (pruebas.id('limpieza_a'), pruebas.id('empresa_a'), 'Limpieza', 45, 600),
    (pruebas.id('limpieza_b'), pruebas.id('empresa_b'), 'Limpieza', 45, 650);

  insert into public.pacientes (id, empresa_id, nombre, telefono) values
    (pruebas.id('paciente_a_1'), pruebas.id('empresa_a'), 'Ana González Ruiz', '+520000000001'),
    (pruebas.id('paciente_a_2'), pruebas.id('empresa_a'), 'Luis Pérez Soto', '+520000000002'),
    (pruebas.id('paciente_b_1'), pruebas.id('empresa_b'), 'Marta Díaz León', '+520000000003');

  -- Lunes 12 y miércoles 14 de octubre de 2026, en la hora de Cuernavaca
  insert into public.citas (id, empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, servicio_id, rango) values
    (pruebas.id('cita_a_centro'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
     pruebas.id('sillon_a_centro_1'), pruebas.id('paciente_a_1'), pruebas.id('limpieza_a'),
     tstzrange('2026-10-12 10:00-06', '2026-10-12 11:00-06')),
    (pruebas.id('cita_a_norte'), pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('dra_rota'),
     pruebas.id('sillon_a_norte_1'), pruebas.id('paciente_a_2'), pruebas.id('limpieza_a'),
     tstzrange('2026-10-14 10:00-06', '2026-10-14 11:00-06')),
    (pruebas.id('cita_b_sur'), pruebas.id('empresa_b'), pruebas.id('b_sur'), pruebas.id('dr_b'),
     pruebas.id('sillon_b_sur_1'), pruebas.id('paciente_b_1'), pruebas.id('limpieza_b'),
     tstzrange('2026-10-12 10:00-06', '2026-10-12 11:00-06'));

  -- La cita de Norte se agendó primero en Centro (la holgura, CRM-H1): el renglón que dejó al cambiar de sucursal
  insert into public.cambios_de_sucursal (empresa_id, cita_id, de_sucursal, a_sucursal) values
    (pruebas.id('empresa_a'), pruebas.id('cita_a_norte'), pruebas.id('a_centro'), pruebas.id('a_norte'));

  -- El expediente de Ana (A): una nota cerrada y un borrador del Dr. Centro, su historia, un diente y un
  -- consentimiento. Se carga directo, como postgres; las pruebas de 1.6 escriben con las funciones.
  insert into clinico.notas (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, texto, estado, cerrada_en,
                             identificado_en) values
    (pruebas.id('nota_cerrada'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'),
     pruebas.id('dr_centro'), pruebas.id('doctor_a_centro'), 'Revisión de ejemplo (ficticia).', 'cerrada', now(), now()),
    (pruebas.id('nota_borrador'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'),
     pruebas.id('dr_centro'), pruebas.id('doctor_a_centro'), 'Borrador de ejemplo (ficticio).', 'borrador', null, null);
  insert into clinico.historia_clinica (id, empresa_id, paciente_id, seccion, version, datos, escrita_por) values
    (pruebas.id('historia_a_1'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), 'patologicos', 1,
     '{"alergias": "ninguna (ejemplo)"}', pruebas.id('doctor_a_centro'));
  insert into clinico.odontograma (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, pieza, cara, hallazgo, estado) values
    (pruebas.id('diente_a_1'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'),
     pruebas.id('dr_centro'), pruebas.id('doctor_a_centro'), 16, 'oclusal', 'caries', 'por_tratar');
  insert into clinico.consentimientos (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, tratamiento,
                                       contenido, identificado_en) values
    (pruebas.id('consentimiento_a_1'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'),
     pruebas.id('dr_centro'), pruebas.id('doctor_a_centro'), 'Extracción (ejemplo)', '{"lugar": "Centro (ejemplo)"}', now());
end
$$;

-- La ruta de una firma en la cubeta del expediente: <empresa>/<paciente>/<firma>.png (subfase 1.6)
create function pruebas.ruta(p_empresa text, p_paciente text, p_firma text) returns text language sql stable as $$
  select pruebas.id(p_empresa) || '/' || pruebas.id(p_paciente) || '/' || pruebas.id(p_firma) || '.png'
$$;
grant execute on function pruebas.ruta(text, text, text) to anon, authenticated, service_role;

-- Una firma de mentira para las pruebas: lo que la base revisa de un PNG (su firma de 8 bytes) y algo de tinta, en base64,
-- como la manda la app (F2.4)
create function pruebas.png() returns text language sql immutable as $$
  select encode('\x89504e470d0a1a0a'::bytea || convert_to('firma de ejemplo (ficticia)', 'UTF8'), 'base64')
$$;
grant execute on function pruebas.png() to anon, authenticated, service_role;

-- El dinero del escenario (F2.4; docs/decisiones/0017). Aparte de pruebas.escenario(): lo arman las pruebas que lo usan.
-- Se carga directo, como postgres; los disparadores ponen lo que pone la base (el precio de cada partida, el folio, el
-- corte y sus totales). Datos ficticios:
--   A: el presupuesto de Ana, aceptado con su firma (una resina en el 16 con 100 de descuento y una limpieza: 1,400); el
--      de Luis, propuesto (una corona en el 26 con 500 de descuento: 4,000). En Centro, un corte cerrado (500 en efectivo y
--      300 con tarjeta, a su presupuesto; contó 500) y uno abierto (200 por transferencia, a cuenta); en Norte, uno abierto
--      (150 en efectivo de Luis, a cuenta: un anticipo). Ana debe 400; Luis tiene 150 a favor.
--   B: el presupuesto de Marta, aceptado (una limpieza, 650), pagado en efectivo en Sur, en su corte abierto.
-- El id de un nombre que se dio dentro de la misma función: pruebas.id() es STABLE y en el WHERE de un UPDATE (o de un
-- subselect) no ve lo que la función acaba de insertar en pruebas.ids (lo encontró F2.4); este es VOLATILE y sí lo ve
create function pruebas.nuevo(p_nombre text) returns uuid language sql volatile as $$
  select i.id from pruebas.ids i where i.nombre = p_nombre
$$;

create function pruebas.dinero() returns void language plpgsql as $$
begin
  insert into pruebas.ids (nombre) values
    ('resina_a'), ('corona_a'), ('presupuesto_a_1'), ('presupuesto_a_2'), ('presupuesto_b_1'),
    ('pago_a_centro_1'), ('pago_a_centro_2'), ('pago_a_centro_3'), ('pago_a_norte_1'), ('pago_b_1');

  -- El nombre con que firman los recibos
  update public.miembros set nombre = 'Dueña A (ficticia)' where usuario_id = pruebas.id('duena_a');
  update public.miembros set nombre = 'Rocío Recepción (ficticia)' where usuario_id = pruebas.id('recepcion_a_norte');
  update public.miembros set nombre = 'Recepción B (ficticia)' where usuario_id = pruebas.id('recepcion_b');

  insert into public.servicios (id, empresa_id, nombre, duracion_min, precio) values
    (pruebas.id('resina_a'), pruebas.id('empresa_a'), 'Resina', 60, 900),
    (pruebas.id('corona_a'), pruebas.id('empresa_a'), 'Corona de zirconia', 90, 4500);

  insert into public.presupuestos (id, empresa_id, paciente_id, sucursal_id, doctor_id, creado_por) values
    (pruebas.id('presupuesto_a_1'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'),
     pruebas.id('dr_centro'), pruebas.id('doctor_a_centro')),
    (pruebas.id('presupuesto_a_2'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
     pruebas.id('dra_rota'), pruebas.id('doctora_a_rota')),
    (pruebas.id('presupuesto_b_1'), pruebas.id('empresa_b'), pruebas.id('paciente_b_1'), pruebas.id('b_sur'), pruebas.id('dr_b'), null);
  insert into public.partidas (empresa_id, presupuesto_id, orden, servicio_id, pieza, descuento) values
    (pruebas.id('empresa_a'), pruebas.id('presupuesto_a_1'), 1, pruebas.id('resina_a'), 16, 100),
    (pruebas.id('empresa_a'), pruebas.id('presupuesto_a_1'), 2, pruebas.id('limpieza_a'), null, 0),
    (pruebas.id('empresa_a'), pruebas.id('presupuesto_a_2'), 1, pruebas.id('corona_a'), 26, 500),
    (pruebas.id('empresa_b'), pruebas.id('presupuesto_b_1'), 1, pruebas.id('limpieza_b'), null, 0);
  insert into public.presupuesto_firmas (presupuesto_id, empresa_id, paciente_id, quien, nombre, png, recogida_por) values
    (pruebas.id('presupuesto_a_1'), pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), 'paciente', 'Ana González Ruiz',
     decode(pruebas.png(), 'base64'), pruebas.id('doctor_a_centro')),
    (pruebas.id('presupuesto_b_1'), pruebas.id('empresa_b'), pruebas.id('paciente_b_1'), 'paciente', 'Marta Díaz León',
     decode(pruebas.png(), 'base64'), null);
  update public.presupuestos set estado = 'aceptado', aceptado_en = now(), aceptado_por = creado_por
  where id in (select i.id from pruebas.ids i where i.nombre in ('presupuesto_a_1', 'presupuesto_b_1'));

  -- Centro: dos cobros y su corte, cerrado; luego otro cobro abre el siguiente
  insert into public.pagos (id, empresa_id, sucursal_id, paciente_id, presupuesto_id, monto, metodo, referencia, recibido_por, recibio) values
    (pruebas.id('pago_a_centro_1'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('paciente_a_1'),
     pruebas.id('presupuesto_a_1'), 500, 'efectivo', null, pruebas.id('duena_a'), 'Dueña A (ficticia)'),
    (pruebas.id('pago_a_centro_2'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('paciente_a_1'),
     pruebas.id('presupuesto_a_1'), 300, 'tarjeta', 'Aut. 123456 (ejemplo)', pruebas.id('duena_a'), 'Dueña A (ficticia)');
  update public.cortes set cerrado_en = now(), cerrado_por = pruebas.id('duena_a'), cerro = 'Dueña A (ficticia)',
         efectivo = 0, tarjeta = 0, transferencia = 0, cobros = 0, cancelados = 0, efectivo_contado = 500
  where sucursal_id = pruebas.id('a_centro') and cerrado_en is null;
  perform pruebas.nombrar('corte_a_centro_cerrado', (select corte_id from public.pagos where id = pruebas.nuevo('pago_a_centro_1')));

  insert into public.pagos (id, empresa_id, sucursal_id, paciente_id, presupuesto_id, monto, metodo, referencia, recibido_por, recibio) values
    (pruebas.id('pago_a_centro_3'), pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('paciente_a_1'), null,
     200, 'transferencia', 'SPEI (ejemplo)', pruebas.id('duena_a'), 'Dueña A (ficticia)'),
    (pruebas.id('pago_a_norte_1'), pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('paciente_a_2'), null,
     150, 'efectivo', null, pruebas.id('recepcion_a_norte'), 'Rocío Recepción (ficticia)'),
    (pruebas.id('pago_b_1'), pruebas.id('empresa_b'), pruebas.id('b_sur'), pruebas.id('paciente_b_1'), pruebas.id('presupuesto_b_1'),
     650, 'efectivo', null, pruebas.id('recepcion_b'), 'Recepción B (ficticia)');
  perform pruebas.nombrar('corte_a_centro', (select corte_id from public.pagos where id = pruebas.nuevo('pago_a_centro_3')));
  perform pruebas.nombrar('corte_a_norte', (select corte_id from public.pagos where id = pruebas.nuevo('pago_a_norte_1')));
  perform pruebas.nombrar('corte_b_sur', (select corte_id from public.pagos where id = pruebas.nuevo('pago_b_1')));
end
$$;
