-- Presupuestos y cobros (F2.4, docs/PLAN-FASE-2.md; docs/decisiones/0017). Con D6, que Diego decidió el 16-oct-2026:
--   ver el presupuesto, sus precios, lo pagado y el saldo: dueño, doctor y recepción, de toda la empresa; el asistente, nada;
--   armar el presupuesto y dar descuento: el dueño y el doctor; registrar que el paciente lo acepta, con su firma: los tres;
--   cobrar: el dueño y recepción; cancelar un cobro (con su motivo, y se queda): recepción, los del corte abierto de sus
--   sucursales, y el dueño, los de cualquier corte abierto; ver la caja y cerrar el corte: recepción, la de sus sucursales,
--   y el dueño, todas; cancelar un presupuesto aceptado: solo el dueño, con su motivo.
-- En la base, como el expediente: el dinero en numeric; nadie escribe directo, solo las funciones; el precio de cada partida
-- lo copia la base del catálogo; un cobro no se cambia ni se borra; un corte cerrado no cambia y sus totales los pone la
-- base; todo a la bitácora; la empresa A no ve el dinero de la B. Datos ficticios (pruebas/escenario.sql, pruebas.dinero()).
begin;
select plan(117);
select pruebas.escenario();
select pruebas.dinero();

-- Cuánto dinero ve, en cada tabla, quien esté «del otro lado»
create function pruebas.dinero_visible()
returns table (presupuestos bigint, partidas bigint, firmas bigint, pagos bigint, cortes bigint) language sql as $$
  select (select count(*) from public.presupuestos), (select count(*) from public.partidas),
         (select count(*) from public.presupuesto_firmas), (select count(*) from public.pagos), (select count(*) from public.cortes)
$$;
grant execute on function pruebas.dinero_visible() to authenticated;

-- Lo que hace la API con la llave secreta: el rol service_role, también en el token
create function pg_temp.con_la_llave_secreta() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end
$$;

-- ── Las tablas, y el dinero en numeric ───────────────────────────────────────────────────────────────
select has_table('public', 'presupuestos', 'los presupuestos: el plan de tratamiento del paciente con sus precios');
select has_table('public', 'partidas', 'sus partidas: un servicio, en una pieza o en ninguna, con su descuento');
select has_table('public', 'presupuesto_firmas', 'la firma con que el paciente lo acepta');
select has_table('public', 'pagos', 'los cobros');
select has_table('public', 'cortes', 'los cortes de caja');
select col_type_is('public', 'partidas', 'precio', 'numeric(12,2)', 'el dinero va en numeric: el precio');
select col_type_is('public', 'partidas', 'descuento', 'numeric(12,2)', 'el descuento');
select col_type_is('public', 'pagos', 'monto', 'numeric(12,2)', 'lo cobrado');
select col_type_is('public', 'cortes', 'efectivo_contado', 'numeric(12,2)', 'y lo contado en la caja');
select enum_has_labels('public', 'metodo_pago', array['efectivo', 'tarjeta', 'transferencia'],
  'se cobra en efectivo, con tarjeta o por transferencia');

-- ── Nadie escribe directo: solo las funciones ────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$insert into public.pagos (empresa_id, sucursal_id, paciente_id, monto, metodo, recibio)
    values (pruebas.id('empresa_a'), pruebas.id('a_norte'), pruebas.id('paciente_a_2'), 100, 'efectivo', 'Alguien')$$,
  '42501', null, 'recepción no escribe un cobro directo: pasa por registrar_pago');
select throws_ok($$update public.pagos set monto = 1 where id = pruebas.id('pago_a_norte_1')$$, '42501', null, 'ni lo cambia');
select throws_ok($$delete from public.pagos where id = pruebas.id('pago_a_norte_1')$$, '42501', null, 'ni lo borra');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok(
  $$insert into public.presupuestos (empresa_id, paciente_id, sucursal_id)
    values (pruebas.id('empresa_a'), pruebas.id('paciente_a_1'), pruebas.id('a_centro'))$$,
  '42501', null, 'ni la dueña arma un presupuesto directo');
select throws_ok($$update public.cortes set efectivo_contado = 0 where id = pruebas.id('corte_a_centro')$$, '42501', null,
  'ni cierra un corte directo');

-- ── Quién ve qué (D6) ────────────────────────────────────────────────────────────────────────────────
select results_eq('select * from pruebas.dinero_visible()', $$values (2::bigint, 3::bigint, 1::bigint, 4::bigint, 3::bigint)$$,
  'la dueña ve todo el dinero de su empresa, con los 3 cortes de sus dos sucursales');
select pruebas.como(pruebas.id('doctor_a_centro'));
select results_eq('select * from pruebas.dinero_visible()', $$values (2::bigint, 3::bigint, 1::bigint, 4::bigint, 0::bigint)$$,
  'el doctor ve los presupuestos, sus firmas y lo pagado de toda la empresa, pero no la caja');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq('select * from pruebas.dinero_visible()', $$values (2::bigint, 3::bigint, 1::bigint, 4::bigint, 1::bigint)$$,
  'recepción de Norte ve lo de toda la empresa, y de la caja solo la de Norte');
select pruebas.como(pruebas.id('asistente_a_centro'));
select results_eq('select * from pruebas.dinero_visible()', $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'el asistente de WhatsApp no ve nada de dinero');
select pruebas.como(pruebas.id('dueno_b'));
select results_eq('select * from pruebas.dinero_visible()', $$values (1::bigint, 1::bigint, 1::bigint, 1::bigint, 1::bigint)$$,
  'el dueño de B ve solo lo de B');
select pruebas.como(pruebas.id('recepcion_b'));
select results_eq('select * from pruebas.dinero_visible()', $$values (1::bigint, 1::bigint, 1::bigint, 1::bigint, 1::bigint)$$,
  'y su recepción también');
select pruebas.como(pruebas.id('baja_a'));
select results_eq('select * from pruebas.dinero_visible()', $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'quien está dado de baja no ve nada');

-- ── El saldo es la suma (lo aceptado menos lo pagado vigente), y lo calcula la base ───────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq($$select aceptado, pagado, saldo from public.saldo_del_paciente(pruebas.id('paciente_a_1'))$$,
  $$values (1400.00, 1000.00, 400.00)$$, 'Ana debe 400: lo aceptado (1,400) menos lo pagado (1,000)');
select results_eq($$select aceptado, pagado, saldo from public.saldo_del_paciente(pruebas.id('paciente_a_2'))$$,
  $$values (0.00, 150.00, -150.00)$$, 'Luis dejó un anticipo sin presupuesto aceptado: 150 a favor');
select results_eq(
  $$select presupuesto_id, subtotal, descuento, total, pagado from public.totales_de_presupuestos(pruebas.id('paciente_a_1'))$$,
  $$values (pruebas.id('presupuesto_a_1'), 1500.00, 100.00, 1400.00, 800.00)$$,
  'el presupuesto de Ana: subtotal, descuento, total y lo abonado a él (lo de la transferencia fue a cuenta)');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from public.saldo_del_paciente(pruebas.id('paciente_a_1'))$$, '42501', null, 'el asistente no pide saldos');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select * from public.saldo_del_paciente(pruebas.id('paciente_a_1'))$$, '42501', null,
  'ni el dueño de otra empresa');

-- ── El doctor arma el presupuesto ────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('doctora_a_rota'));
select pruebas.nombrar('presupuesto_luis', (select g.presupuesto_id from public.guardar_presupuesto(
  null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
  jsonb_build_array(jsonb_build_object('servicio', pruebas.id('resina_a'), 'pieza', 36, 'descuento', '50.00', 'precio', '1.00'),
                    jsonb_build_object('servicio', pruebas.id('limpieza_a'))),
  'Vigente 30 días (ejemplo)') g));
select results_eq(
  $$select estado::text, doctor_id, creado_por, version, nota from public.presupuestos where id = pruebas.id('presupuesto_luis')$$,
  $$values ('propuesto'::text, pruebas.id('dra_rota'), pruebas.id('doctora_a_rota'), 1, 'Vigente 30 días (ejemplo)'::text)$$,
  'la doctora arma el presupuesto de Luis: nace propuesto, con su ficha de doctora y su versión');
select results_eq(
  $$select orden::int, servicio, pieza::int, precio, descuento from public.partidas
    where presupuesto_id = pruebas.id('presupuesto_luis') order by orden$$,
  $$values (1, 'Resina'::text, 36, 900.00, 50.00), (2, 'Limpieza'::text, null::int, 600.00, 0.00)$$,
  'cada partida con su pieza FDI (o ninguna); el precio lo copió la base del catálogo, y el «1.00» de quien llama no contó');
select results_eq(
  $$select subtotal, descuento, total, pagado from public.totales_de_presupuestos(pruebas.id('paciente_a_2'))
    where presupuesto_id = pruebas.id('presupuesto_luis')$$,
  $$values (1500.00, 50.00, 1450.00, 0.00)$$, 'su total: 1,500 menos 50 de descuento');
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('resina_a'), 'descuento', '900.01')))$$,
  '22023', null, 'un descuento no pasa del precio');
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('resina_a'), 'descuento', '12.345')))$$,
  '22023', null, 'el dinero viaja como texto, con hasta dos decimales');
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('resina_a'), 'descuento', '-5')))$$,
  '22023', null, 'y nunca negativo');
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('resina_a'), 'pieza', 19)))$$,
  '22023', null, 'la pieza va en notación FDI: el 19 no existe');
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_b'))))$$,
  '22023', null, 'un servicio de otra clínica no entra');
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '[]'::jsonb)$$,
  '22023', null, 'un presupuesto lleva al menos una partida');
select results_eq(
  $$select version from public.guardar_presupuesto(pruebas.id('presupuesto_luis'), pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('resina_a'), 'pieza', 36, 'descuento', '100.00'),
                        jsonb_build_object('servicio', pruebas.id('limpieza_a'))),
      'Vigente 30 días (ejemplo)', 1)$$,
  $$values (2)$$, 'mientras está propuesto se vuelve a armar, y su versión sube');
select throws_ok(
  $$select * from public.guardar_presupuesto(pruebas.id('presupuesto_luis'), pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_a'))), null, 1)$$,
  '40001', null, 'con una versión vieja contesta 40001: otra pantalla lo cambió');
select is((select total from public.totales_de_presupuestos(pruebas.id('paciente_a_2')) where presupuesto_id = pruebas.id('presupuesto_luis')),
  1400.00, 'ahora suma 1,400');
select pruebas.como_postgres();
insert into public.partidas (empresa_id, presupuesto_id, orden, servicio_id, precio, descuento)
values (pruebas.id('empresa_a'), pruebas.id('presupuesto_a_2'), 2, pruebas.id('resina_a'), 1, 0);
select is((select precio from public.partidas where presupuesto_id = pruebas.id('presupuesto_a_2') and orden = 2), 900.00,
  'aun con la llave maestra, el precio de una partida es el del catálogo: el 1 que se mandó no cuenta');
select pruebas.como(pruebas.id('doctor_a_centro'));
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_a'))))$$,
  '42501', null, 'el doctor de Centro no arma en Norte: no es su sucursal');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_a'))))$$,
  '42501', null, 'recepción no arma presupuestos ni da descuentos (D6)');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('a_centro'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_a'))))$$,
  '42501', null, 'ni el asistente');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok(
  $$select * from public.guardar_presupuesto(null, pruebas.id('paciente_a_2'), pruebas.id('b_sur'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_b'))))$$,
  '42501', null, 'ni el dueño de otra empresa, ni en su propia sucursal');
select pruebas.como(pruebas.id('duena_a'));
select pruebas.nombrar('presupuesto_ana_duena', (select g.presupuesto_id from public.guardar_presupuesto(
  null, pruebas.id('paciente_a_1'), pruebas.id('a_centro'), jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_a')))) g));
select results_eq($$select doctor_id, creado_por from public.presupuestos where id = pruebas.id('presupuesto_ana_duena')$$,
  $$values (null::uuid, pruebas.id('duena_a'))$$, 'la dueña también arma; sin ficha de doctora, el presupuesto no lleva doctor');

-- ── El paciente lo acepta con su firma ───────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok(
  $$select public.aceptar_presupuesto(pruebas.id('presupuesto_luis'), 1,
      jsonb_build_object('quien', 'paciente', 'nombre', 'Luis Pérez Soto', 'png', pruebas.png()))$$,
  '40001', null, 'el paciente firma la versión que vio: con una vieja, 40001');
select throws_ok($$select public.aceptar_presupuesto(pruebas.id('presupuesto_luis'), 2, null)$$, '22023', null,
  'sin firma no se acepta');
select throws_ok(
  $$select public.aceptar_presupuesto(pruebas.id('presupuesto_luis'), 2,
      jsonb_build_object('quien', 'testigo', 'nombre', 'Un testigo (ficticio)', 'png', pruebas.png()))$$,
  '22023', null, 'lo firma el paciente o su representante, no un testigo');
select throws_ok(
  $$select public.aceptar_presupuesto(pruebas.id('presupuesto_luis'), 2,
      jsonb_build_object('quien', 'paciente', 'nombre', 'Luis Pérez Soto', 'png', encode(convert_to('no es una imagen', 'UTF8'), 'base64')))$$,
  '22023', null, 'la firma es una imagen PNG');
select lives_ok(
  $$select public.aceptar_presupuesto(pruebas.id('presupuesto_luis'), 2,
      jsonb_build_object('quien', 'representante', 'nombre', 'María Soto (ficticia)', 'parentesco', 'Madre', 'png', pruebas.png()))$$,
  'recepción registra que lo aceptó, con la firma de su representante');
select results_eq($$select estado::text, aceptado_por from public.presupuestos where id = pruebas.id('presupuesto_luis')$$,
  $$values ('aceptado'::text, pruebas.id('recepcion_a_norte'))$$, 'queda aceptado, y la base anota quién recogió la firma');
select results_eq(
  $$select quien, nombre, parentesco, huella = encode(sha256(decode(pruebas.png(), 'base64')), 'hex'), recogida_por
    from public.presupuesto_firmas where presupuesto_id = pruebas.id('presupuesto_luis')$$,
  $$values ('representante'::text, 'María Soto (ficticia)'::text, 'Madre'::text, true, pruebas.id('recepcion_a_norte'))$$,
  'la firma, con su huella SHA-256 que calcula la base');
select throws_ok(
  $$select public.aceptar_presupuesto(pruebas.id('presupuesto_luis'), 2,
      jsonb_build_object('quien', 'paciente', 'nombre', 'Luis Pérez Soto', 'png', pruebas.png()))$$,
  '55000', null, 'un presupuesto aceptado no se vuelve a aceptar');
select pruebas.como(pruebas.id('doctora_a_rota'));
select throws_ok(
  $$select * from public.guardar_presupuesto(pruebas.id('presupuesto_luis'), pruebas.id('paciente_a_2'), pruebas.id('a_norte'),
      jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_a'))), null, 2)$$,
  '55000', null, 'ni la doctora lo vuelve a armar ya aceptado');
select pruebas.como_postgres();
select throws_ok($$update public.presupuestos set nota = 'Otra (ficticia)' where id = pruebas.id('presupuesto_luis')$$, 'P0001', null,
  'ni la llave maestra cambia un presupuesto aceptado');
select throws_ok($$delete from public.partidas where presupuesto_id = pruebas.id('presupuesto_luis')$$, 'P0001', null,
  'ni le quita partidas');
select throws_ok(
  $$insert into public.partidas (empresa_id, presupuesto_id, orden, servicio_id)
    values (pruebas.id('empresa_a'), pruebas.id('presupuesto_luis'), 3, pruebas.id('limpieza_a'))$$,
  'P0001', null, 'ni le agrega');
select throws_ok($$update public.presupuesto_firmas set nombre = 'Otra (ficticia)' where presupuesto_id = pruebas.id('presupuesto_luis')$$,
  'P0001', null, 'ni cambia su firma');
select throws_ok($$delete from public.presupuesto_firmas where presupuesto_id = pruebas.id('presupuesto_luis')$$, 'P0001', null,
  'ni la borra');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok(
  $$select public.aceptar_presupuesto(pruebas.id('presupuesto_a_2'), 1,
      jsonb_build_object('quien', 'paciente', 'nombre', 'Luis Pérez Soto', 'png', pruebas.png()))$$,
  '42501', null, 'el asistente no registra aceptaciones');

-- ── Cobrar ───────────────────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select pruebas.nombrar('cobro_luis_1', (select c.pago_id from public.registrar_pago(
  pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '500.00', 'efectivo', null, pruebas.id('presupuesto_luis')) c));
select results_eq(
  $$select folio, corte_id = pruebas.id('corte_a_norte'), recibido_por, recibio, monto, metodo::text, presupuesto_id
    from public.pagos where id = pruebas.id('cobro_luis_1')$$,
  $$values (2, true, pruebas.id('recepcion_a_norte'), 'Rocío Recepción (ficticia)'::text, 500.00, 'efectivo'::text, pruebas.id('presupuesto_luis'))$$,
  'recepción de Norte cobra 500 en efectivo a su presupuesto: folio 2 de Norte, en su corte abierto, con su nombre');
select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '0.10', 'tarjeta', 'Aut. 445566 (ejemplo)');
select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '0.20', 'transferencia');
select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '0.30', 'efectivo');
select is((select pagado from public.saldo_del_paciente(pruebas.id('paciente_a_2'))), 650.60,
  'tres cobros de 0.10, 0.20 y 0.30 suman 0.60 exactos: numeric, no flotantes');
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '0', 'efectivo')$$,
  '22023', null, 'un cobro es de más de cero');
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '1,000.00', 'efectivo')$$,
  '22023', null, 'el monto viaja como texto sin comas');
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '10.005', 'efectivo')$$,
  '22023', null, 'ni con más de dos decimales');
select throws_ok(
  $$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '10.00', 'tarjeta', '4111 1111 1111 1111')$$,
  '22023', null, 'nunca el número completo de la tarjeta en la referencia');
select lives_ok(
  $$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '1.00', 'transferencia', 'MBAN01002610160012345678')$$,
  'la clave de rastreo de una transferencia sí entra, aunque traiga muchos dígitos');
select throws_ok(
  $$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '10.00', 'efectivo', null, pruebas.id('presupuesto_a_1'))$$,
  '22023', null, 'un abono va a un presupuesto del mismo paciente');
select throws_ok(
  $$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '10.00', 'efectivo', null, pruebas.id('presupuesto_a_2'))$$,
  '55000', null, 'y solo a uno aceptado');
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_1'), pruebas.id('a_centro'), '10.00', 'efectivo')$$,
  '42501', null, 'recepción de Norte no cobra en Centro');
select pruebas.como(pruebas.id('doctora_a_rota'));
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '10.00', 'efectivo')$$,
  '42501', null, 'el doctor no cobra (D6)');
select pruebas.como(pruebas.id('asistente_a_centro'));
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_1'), pruebas.id('a_centro'), '10.00', 'efectivo')$$,
  '42501', null, 'ni el asistente');
select pruebas.como(pruebas.id('dueno_b'));
select throws_ok($$select * from public.registrar_pago(pruebas.id('paciente_a_1'), pruebas.id('b_sur'), '10.00', 'efectivo')$$,
  '42501', null, 'ni el dueño de otra empresa');
select pruebas.como(pruebas.id('duena_a'));
select pruebas.nombrar('cobro_ana', (select c.pago_id from public.registrar_pago(
  pruebas.id('paciente_a_1'), pruebas.id('a_centro'), '350.00', 'tarjeta', 'Aut. 778899 (ejemplo)', pruebas.id('presupuesto_a_1')) c));
select results_eq($$select folio, corte_id = pruebas.id('corte_a_centro') from public.pagos where id = pruebas.id('cobro_ana')$$,
  $$values (4, true)$$, 'la dueña cobra en Centro: el folio sigue el de Centro (4), en su corte abierto');

-- ── Un cobro no se cambia ni se borra: se cancela con su motivo, y se queda ──────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select public.cancelar_pago(pruebas.id('cobro_luis_1'), '  ')$$, '22023', null, 'un cobro se cancela con su motivo');
select lives_ok($$select public.cancelar_pago(pruebas.id('cobro_luis_1'), 'Se cobró dos veces (ejemplo)')$$,
  'recepción cancela un cobro del corte abierto de Norte');
select results_eq(
  $$select cancelado_por, cancelo, motivo_cancelacion, monto from public.pagos where id = pruebas.id('cobro_luis_1')$$,
  $$values (pruebas.id('recepcion_a_norte'), 'Rocío Recepción (ficticia)'::text, 'Se cobró dos veces (ejemplo)'::text, 500.00)$$,
  'el cobro se queda, con quién lo canceló y por qué');
select throws_ok($$select public.cancelar_pago(pruebas.id('cobro_luis_1'), 'Otra vez (ejemplo)')$$, '55000', null,
  'un cobro cancelado no se vuelve a cancelar');
select is((select pagado from public.saldo_del_paciente(pruebas.id('paciente_a_2'))), 151.60,
  'cancelado, ya no cuenta en lo pagado (151.60: 150 + 0.60 + 1.00)');
select throws_ok($$select public.cancelar_pago(pruebas.id('pago_a_centro_3'), 'No es mío (ejemplo)')$$, '42501', null,
  'recepción de Norte no cancela un cobro de Centro');
select pruebas.como(pruebas.id('doctora_a_rota'));
select throws_ok($$select public.cancelar_pago(pruebas.id('pago_a_norte_1'), 'Error (ejemplo)')$$, '42501', null,
  'el doctor no cancela cobros');
select pruebas.como_postgres();
select throws_ok($$update public.pagos set monto = 1 where id = pruebas.id('pago_a_norte_1')$$, 'P0001', null,
  'ni la llave maestra cambia un cobro');
select throws_ok(
  $$update public.pagos set cancelado_en = null, cancelado_por = null, cancelo = null, motivo_cancelacion = null
    where id = pruebas.id('cobro_luis_1')$$,
  'P0001', null, 'ni le quita la cancelación');
select throws_ok($$delete from public.pagos where id = pruebas.id('pago_a_norte_1')$$, 'P0001', null, 'ni lo borra');
select throws_ok('truncate public.pagos', 'P0001', null, 'ni vacía la tabla');
select pg_temp.con_la_llave_secreta();
select throws_ok($$update public.pagos set monto = 1 where id = pruebas.id('pago_a_norte_1')$$, '42501', null,
  'la llave secreta no tiene permiso de cambiar un cobro');
select throws_ok($$delete from public.pagos where id = pruebas.id('pago_a_norte_1')$$, '42501', null, 'ni de borrarlo');

-- ── El corte de caja ─────────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq($$select * from public.totales_del_corte(pruebas.id('corte_a_norte'))$$,
  $$values (150.30, 0.10, 1.20, 5, 1)$$,
  'el corte abierto de Norte, en vivo: lo vigente por método (efectivo, tarjeta, transferencia), los cobros y el cancelado');
select throws_ok($$select * from public.cerrar_corte(pruebas.id('a_norte'), '-1')$$, '22023', null, 'lo contado no es negativo');
select results_eq(
  $$select efectivo, tarjeta, transferencia, cobros, cancelados, efectivo_contado, diferencia
    from public.cerrar_corte(pruebas.id('a_norte'), '150.00', 'Faltaron 30 centavos (ejemplo)')$$,
  $$values (150.30, 0.10, 1.20, 5, 1, 150.00, -0.30)$$,
  'recepción cierra el corte de Norte contando 150.00 en efectivo: faltan 30 centavos, y queda dicho');
select results_eq($$select cerrado_por, cerro, nota from public.cortes where id = pruebas.id('corte_a_norte')$$,
  $$values (pruebas.id('recepcion_a_norte'), 'Rocío Recepción (ficticia)'::text, 'Faltaron 30 centavos (ejemplo)'::text)$$,
  'con quién lo cerró y su nota');
select throws_ok($$select public.cancelar_pago(pruebas.id('pago_a_norte_1'), 'Tarde (ejemplo)')$$, '55000', null,
  'un cobro de un corte cerrado ya no se cancela');
select throws_ok($$select * from public.cerrar_corte(pruebas.id('a_norte'), '0')$$, '55000', null,
  'sin cobros nuevos no hay corte abierto que cerrar');
select pruebas.nombrar('cobro_luis_2', (select c.pago_id from public.registrar_pago(
  pruebas.id('paciente_a_2'), pruebas.id('a_norte'), '80.00', 'efectivo') c));
select pruebas.nombrar('corte_a_norte_2', (select corte_id from public.pagos where id = pruebas.id('cobro_luis_2')));
select results_eq(
  $$select folio, corte_id <> pruebas.id('corte_a_norte') from public.pagos where id = pruebas.id('cobro_luis_2')$$,
  $$values (7, true)$$, 'el siguiente cobro abre otro corte, y el folio de Norte sigue (7)');
select pruebas.como(pruebas.id('doctora_a_rota'));
select throws_ok($$select * from public.cerrar_corte(pruebas.id('a_norte'), '0')$$, '42501', null, 'el doctor no cierra cortes');
select throws_ok($$select * from public.totales_del_corte(pruebas.id('corte_a_norte_2'))$$, '42501', null, 'ni ve la caja');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select * from public.cerrar_corte(pruebas.id('a_centro'), '0')$$, '42501', null,
  'recepción de Norte no cierra el corte de Centro');
select pruebas.como(pruebas.id('recepcion_b'));
select throws_ok($$select * from public.totales_del_corte(pruebas.id('corte_a_norte'))$$, '42501', null,
  'ni recepción de otra empresa ve un corte de A');
select pruebas.como(pruebas.id('duena_a'));
select results_eq(
  $$select efectivo, tarjeta, transferencia, cobros, cancelados, efectivo_contado, diferencia
    from public.cerrar_corte(pruebas.id('a_centro'), '0.00')$$,
  $$values (0.00, 350.00, 200.00, 2, 0, 0.00, 0.00)$$, 'la dueña cierra el de Centro: cuadra');
select pruebas.como_postgres();
select throws_ok($$update public.cortes set efectivo_contado = 999 where id = pruebas.id('corte_a_norte')$$, 'P0001', null,
  'ni la llave maestra cambia un corte cerrado');
select throws_ok($$delete from public.cortes where id = pruebas.id('corte_a_norte')$$, 'P0001', null, 'ni lo borra');
select throws_ok(
  $$update public.pagos set cancelado_en = now(), motivo_cancelacion = 'Tarde (ejemplo)' where id = pruebas.id('pago_a_norte_1')$$,
  'P0001', null, 'ni cancela un cobro de un corte cerrado');
update public.cortes set cerrado_en = now(), efectivo = 1, tarjeta = 1, transferencia = 1, cobros = 9, cancelados = 9,
       efectivo_contado = 650
where id = pruebas.id('corte_b_sur');
select results_eq($$select efectivo, tarjeta, transferencia, cobros, cancelados, diferencia from public.cortes where id = pruebas.id('corte_b_sur')$$,
  $$values (650.00, 0.00, 0.00, 1, 0, 0.00)$$,
  'los totales de un corte los pone la base al cerrarlo: ni la llave maestra los escribe');

-- ── Cancelar un presupuesto ──────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('doctora_a_rota'));
select throws_ok($$select public.cancelar_presupuesto(pruebas.id('presupuesto_luis'), 'No quiere (ejemplo)')$$, '42501', null,
  'el doctor no cancela un presupuesto aceptado: solo el dueño');
select pruebas.como(pruebas.id('recepcion_a_norte'));
select throws_ok($$select public.cancelar_presupuesto(pruebas.id('presupuesto_luis'), 'No quiere (ejemplo)')$$, '42501', null,
  'ni recepción');
select pruebas.como(pruebas.id('duena_a'));
select throws_ok($$select public.cancelar_presupuesto(pruebas.id('presupuesto_luis'), null)$$, '22023', null,
  'el dueño lo cancela con su motivo');
select lives_ok($$select public.cancelar_presupuesto(pruebas.id('presupuesto_luis'), 'El paciente decidió no tratarse (ejemplo)')$$,
  'la dueña cancela el presupuesto aceptado de Luis');
select results_eq($$select aceptado, pagado, saldo from public.saldo_del_paciente(pruebas.id('paciente_a_2'))$$,
  $$values (0.00, 231.60, -231.60)$$, 'deja de contar: lo pagado se queda y el saldo queda a favor');
select throws_ok($$select public.cancelar_presupuesto(pruebas.id('presupuesto_luis'), 'Otra vez (ejemplo)')$$, '55000', null,
  'un presupuesto cancelado no se vuelve a cancelar');
select pruebas.como(pruebas.id('doctora_a_rota'));
select pruebas.nombrar('borrador_luis', (select g.presupuesto_id from public.guardar_presupuesto(
  null, pruebas.id('paciente_a_2'), pruebas.id('a_norte'), jsonb_build_array(jsonb_build_object('servicio', pruebas.id('limpieza_a')))) g));
select lives_ok($$select public.cancelar_presupuesto(pruebas.id('borrador_luis'))$$,
  'la doctora descarta un presupuesto propuesto, sin motivo');
select results_eq($$select estado::text, motivo_cancelacion from public.presupuestos where id = pruebas.id('borrador_luis')$$,
  $$values ('cancelado'::text, null::text)$$, 'queda cancelado, a la vista');

-- ── La bitácora ──────────────────────────────────────────────────────────────────────────────────────
select pruebas.como_postgres();
select results_eq(
  $$select usuario_id, despues ->> 'monto' from public.bitacora
    where tabla = 'public.pagos' and fila_id = pruebas.id('cobro_luis_1') and operacion = 'alta'$$,
  $$values (pruebas.id('recepcion_a_norte'), '500.00'::text)$$, 'cada cobro queda en la bitácora con quién lo hizo y su monto');
select ok(exists (select 1 from public.bitacora
                  where tabla = 'public.pagos' and fila_id = pruebas.id('cobro_luis_1') and operacion = 'cambio'
                    and usuario_id = pruebas.id('recepcion_a_norte') and campos @> array['cancelado_en', 'motivo_cancelacion']),
  'y su cancelación, con quién y qué cambió');
select results_eq(
  $$select usuario_id, despues is null from public.bitacora
    where tabla = 'public.presupuesto_firmas' and fila_id = pruebas.id('presupuesto_luis') and operacion = 'alta'$$,
  $$values (pruebas.id('recepcion_a_norte'), true)$$, 'la firma se anota sin su imagen');
select ok(exists (select 1 from public.bitacora
                  where tabla = 'public.cortes' and fila_id = pruebas.id('corte_a_norte') and operacion = 'cambio'
                    and usuario_id = pruebas.id('recepcion_a_norte')),
  'y el cierre del corte, con quién lo cerró');

-- ── El saldo de cada paciente es la suma, centavo por centavo ────────────────────────────────────────
-- Lo que dice la función, contra lo que suman las tablas con las mismas reglas por fila
create function pruebas.saldos_por_suma()
returns table (paciente uuid, aceptado numeric, pagado numeric, saldo numeric) language sql as $$
  with t as (
    select p.id,
           coalesce((select sum(pa.precio - pa.descuento) from public.partidas pa
                     join public.presupuestos pr on pr.id = pa.presupuesto_id
                     where pr.paciente_id = p.id and pr.estado = 'aceptado'), 0) as aceptado,
           coalesce((select sum(g.monto) from public.pagos g where g.paciente_id = p.id and g.cancelado_en is null), 0) as pagado
    from public.pacientes p
  )
  select id, aceptado, pagado, aceptado - pagado from t order by id
$$;
grant execute on function pruebas.saldos_por_suma() to authenticated;
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq(
  $$select p.id, s.aceptado, s.pagado, s.saldo from public.pacientes p cross join lateral public.saldo_del_paciente(p.id) s order by p.id$$,
  'select * from pruebas.saldos_por_suma()',
  'en A, el saldo de cada paciente es lo aceptado menos lo pagado vigente, centavo por centavo');
select pruebas.como(pruebas.id('dueno_b'));
select results_eq(
  $$select p.id, s.aceptado, s.pagado, s.saldo from public.pacientes p cross join lateral public.saldo_del_paciente(p.id) s order by p.id$$,
  'select * from pruebas.saldos_por_suma()',
  'y en B, igual');

select * from finish();
rollback;
