-- La empresa de demostración (subfase 1.7; decisión de Diego, D1: el sello de demo). La «Clínica Dental Ejemplo» se
-- reinicia para las demos, pero lo del expediente no se borra (1.1 y 1.6). El sello se pone al crear la empresa, nadie lo
-- cambia después y solo puede haber una. Solo ella se puede borrar entera con su expediente, y solo por una puerta:
-- public.reiniciar_la_demostracion(), que solo ejecuta la llave secreta (el rol service_role del token, como lo pone la
-- API); sus firmas en Storage, solo con la llave secreta. Lo del expediente nunca se cambia, ni en la demo. Para cualquier
-- otra empresa, todo sigue igual: ni la llave maestra ni la secreta borran lo cerrado. La bitácora y las consultas no se
-- borran nunca, tampoco en la demo. Datos ficticios.
begin;
select plan(37);
select pruebas.escenario();
select pruebas.dinero();
select pruebas.nombrar(n, gen_random_uuid())
from unnest(array['demo', 'demo_centro', 'demo_dr', 'demo_paciente', 'demo_nota', 'demo_historia', 'demo_marca',
                  'demo_consentimiento', 'demo_firma', 'demo_doctor_usuario', 'otra_demo', 'a_nota', 'a_firma']) n;

-- Lo que hace la API con la llave secreta: el rol service_role, también en el token (auth.role())
create function pg_temp.con_la_llave_secreta() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end
$$;

-- ── El sello ─────────────────────────────────────────────────────────────────────────────────────────
select col_not_null('public', 'empresas', 'demostracion', 'toda empresa dice si es de demostración');
select col_default_is('public', 'empresas', 'demostracion', 'false', 'y por omisión no lo es: una clínica real');

select lives_ok(
  $$insert into public.empresas (id, nombre, demostracion) values (pruebas.id('demo'), 'Clínica de demostración (ficticia)', true)$$,
  'YaContesto crea la empresa de demostración con su sello');
select throws_ok(
  $$insert into public.empresas (id, nombre, demostracion) values (pruebas.id('otra_demo'), 'Otra demostración (ficticia)', true)$$,
  '23505', null, 'solo puede haber una');
select throws_ok($$update public.empresas set demostracion = true where id = pruebas.id('empresa_a')$$, '42501', null,
  'una clínica real no se vuelve de demostración');
select throws_ok($$update public.empresas set demostracion = false where id = pruebas.id('demo')$$, '42501', null,
  'ni la de demostración deja de serlo');
select lives_ok($$update public.empresas set nombre = 'Clínica de demostración (ficticia, 2)' where id = pruebas.id('demo')$$,
  'lo demás de la empresa sí cambia');

-- ── La demo escribe en su expediente como cualquier clínica (como postgres, para no depender de las pantallas) ──
insert into public.sucursales (id, empresa_id, nombre) values (pruebas.id('demo_centro'), pruebas.id('demo'), 'Centro');
insert into public.doctores (id, empresa_id, nombre) values (pruebas.id('demo_dr'), pruebas.id('demo'), 'Dra. Demo (ficticia)');
insert into public.pacientes (id, empresa_id, nombre) values (pruebas.id('demo_paciente'), pruebas.id('demo'), 'Paciente de demo (ficticio)');
insert into clinico.notas (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, texto)
values (pruebas.id('demo_nota'), pruebas.id('demo'), pruebas.id('demo_paciente'), pruebas.id('demo_centro'), pruebas.id('demo_dr'),
        pruebas.id('demo_doctor_usuario'), 'Nota de demostración (ficticia).');
insert into storage.objects (bucket_id, name, owner_id) values ('expediente', pruebas.ruta('demo', 'demo_paciente', 'demo_firma'), 'x');
insert into clinico.firmas (id, empresa_id, paciente_id, nota_id, quien, nombre, archivo, huella, subida_por)
values (pruebas.id('demo_firma'), pruebas.id('demo'), pruebas.id('demo_paciente'), pruebas.id('demo_nota'), 'paciente',
        'Paciente de demo (ficticio)', pruebas.ruta('demo', 'demo_paciente', 'demo_firma'), repeat('a', 64), pruebas.id('demo_doctor_usuario'));
update clinico.notas set estado = 'cerrada', cerrada_en = now(), identificado_en = now() where id = pruebas.id('demo_nota');
insert into clinico.historia_clinica (id, empresa_id, paciente_id, seccion, version, datos, escrita_por)
values (pruebas.id('demo_historia'), pruebas.id('demo'), pruebas.id('demo_paciente'), 'motivo', 1, '{"motivo": "Revisión (ficticio)"}',
        pruebas.id('demo_doctor_usuario'));
insert into clinico.odontograma (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, pieza, cara, hallazgo, estado)
values (pruebas.id('demo_marca'), pruebas.id('demo'), pruebas.id('demo_paciente'), pruebas.id('demo_centro'), pruebas.id('demo_dr'),
        pruebas.id('demo_doctor_usuario'), 16, 'oclusal', 'caries', 'por_tratar');
insert into clinico.consentimientos (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, tratamiento, contenido, identificado_en)
values (pruebas.id('demo_consentimiento'), pruebas.id('demo'), pruebas.id('demo_paciente'), pruebas.id('demo_centro'), pruebas.id('demo_dr'),
        pruebas.id('demo_doctor_usuario'), 'Limpieza (ficticio)', '{"descripcion": "Limpieza (ficticio)"}', now());
insert into public.consultas (empresa_id, paciente_id, usuario_id, puesto, que)
values (pruebas.id('demo'), pruebas.id('demo_paciente'), pruebas.id('demo_doctor_usuario'), 'doctor', 'notas');

-- y su dinero (F2.4): un presupuesto aceptado con su firma, un cobro en un corte ya cerrado y otro, cancelado, en el abierto
insert into pruebas.ids (nombre) values ('demo_servicio'), ('demo_presupuesto'), ('demo_pago_1'), ('demo_pago_2');
insert into public.servicios (id, empresa_id, nombre, duracion_min, precio)
values (pruebas.id('demo_servicio'), pruebas.id('demo'), 'Limpieza (ficticia)', 45, 500);
insert into public.presupuestos (id, empresa_id, paciente_id, sucursal_id)
values (pruebas.id('demo_presupuesto'), pruebas.id('demo'), pruebas.id('demo_paciente'), pruebas.id('demo_centro'));
insert into public.partidas (empresa_id, presupuesto_id, orden, servicio_id)
values (pruebas.id('demo'), pruebas.id('demo_presupuesto'), 1, pruebas.id('demo_servicio'));
insert into public.presupuesto_firmas (presupuesto_id, empresa_id, paciente_id, quien, nombre, png)
values (pruebas.id('demo_presupuesto'), pruebas.id('demo'), pruebas.id('demo_paciente'), 'paciente', 'Paciente de demo (ficticio)',
        decode(pruebas.png(), 'base64'));
update public.presupuestos set estado = 'aceptado', aceptado_en = now() where id = pruebas.id('demo_presupuesto');
insert into public.pagos (id, empresa_id, sucursal_id, paciente_id, presupuesto_id, monto, metodo, recibio)
values (pruebas.id('demo_pago_1'), pruebas.id('demo'), pruebas.id('demo_centro'), pruebas.id('demo_paciente'), pruebas.id('demo_presupuesto'),
        300, 'efectivo', 'Recepción de demo (ficticia)');
update public.cortes set cerrado_en = now(), efectivo_contado = 300 where empresa_id = pruebas.id('demo') and cerrado_en is null;
insert into public.pagos (id, empresa_id, sucursal_id, paciente_id, monto, metodo, recibio)
values (pruebas.id('demo_pago_2'), pruebas.id('demo'), pruebas.id('demo_centro'), pruebas.id('demo_paciente'), 200, 'tarjeta',
        'Recepción de demo (ficticia)');
update public.pagos set cancelado_en = now(), motivo_cancelacion = 'Prueba de la demo (ficticia)' where id = pruebas.id('demo_pago_2');

-- y una clínica real, con su nota cerrada y su firma
insert into clinico.notas (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, texto)
values (pruebas.id('a_nota'), pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
        pruebas.id('doctor_a_centro'), 'Nota de una clínica real (ficticia).');
insert into storage.objects (bucket_id, name, owner_id) values ('expediente', pruebas.ruta('empresa_a', 'paciente_a_2', 'a_firma'), 'x');
update clinico.notas set estado = 'cerrada', cerrada_en = now(), identificado_en = now() where id = pruebas.id('a_nota');

-- ── Sin la llave secreta, ni en la demo ──────────────────────────────────────────────────────────────
select throws_ok($$delete from clinico.notas where id = pruebas.id('demo_nota')$$, 'P0001', null,
  'como postgres (la llave maestra), ni en la demo se borra una nota cerrada');
select throws_ok($$delete from clinico.historia_clinica where id = pruebas.id('demo_historia')$$, 'P0001', null, 'ni la historia');
select throws_ok($$delete from public.empresas where id = pruebas.id('demo')$$, 'P0001', null, 'ni la empresa de demostración entera');
select set_config('crm.borrando_demostracion', pruebas.id('demo')::text, true);
select throws_ok($$delete from public.empresas where id = pruebas.id('demo')$$, 'P0001', null,
  'ni poniendo a mano la marca del reinicio: hace falta el token de la llave secreta');
select set_config('crm.borrando_demostracion', '', true);
select throws_ok($$delete from storage.objects where name = pruebas.ruta('demo', 'demo_paciente', 'demo_firma')$$, '42501', null,
  'ni sus firmas en Storage');
select throws_ok($$delete from public.pagos where id = pruebas.id('demo_pago_1')$$, 'P0001', null,
  'ni un cobro de la demo se borra sin su puerta (F2.4)');

-- ── Con la llave secreta, en una clínica real: nada cambia ───────────────────────────────────────────
select pg_temp.con_la_llave_secreta();
select throws_ok($$delete from clinico.notas where id = pruebas.id('demo_nota')$$, '42501', null,
  'la llave secreta sigue sin entrar al esquema del expediente: no borra fila por fila');
select throws_ok($$delete from public.empresas where id = pruebas.id('empresa_a')$$, 'P0001', null,
  'una clínica real con expediente no se borra ni con la llave secreta');
select throws_ok($$delete from storage.objects where name = pruebas.ruta('empresa_a', 'paciente_a_2', 'a_firma')$$, '42501', null,
  'ni sus firmas en Storage');
select throws_ok($$delete from public.pagos where id = pruebas.id('pago_a_norte_1')$$, '42501', null,
  'ni sus cobros: la llave secreta no tiene ese permiso (F2.4)');
select throws_ok($$update public.empresas set demostracion = false where id = pruebas.id('demo')$$, '42501', null,
  'ni le quita el sello a la demo');
select throws_ok($$delete from public.empresas where id = pruebas.id('demo')$$, 'P0001', null,
  'ni borra la demo directo: solo por su puerta');

-- ── Con la llave secreta, en la demo: sus firmas, y por su puerta la empresa entera ───────────────────
select lives_ok($$delete from storage.objects where name = pruebas.ruta('demo', 'demo_paciente', 'demo_firma')$$,
  'las firmas de la demo se borran de Storage con la llave secreta');
select is(public.reiniciar_la_demostracion(), pruebas.id('demo'),
  'public.reiniciar_la_demostracion() borra la empresa de demostración, con todo lo suyo, y dice cuál fue');
select pruebas.como_postgres();
select is((select count(*)::int from clinico.notas where empresa_id = pruebas.id('demo')), 0, 'sin sus notas');
select is((select count(*)::int from clinico.firmas where empresa_id = pruebas.id('demo')), 0, 'ni sus firmas');
select is(
  (select count(*)::int from clinico.historia_clinica where empresa_id = pruebas.id('demo'))
    + (select count(*)::int from clinico.odontograma where empresa_id = pruebas.id('demo'))
    + (select count(*)::int from clinico.consentimientos where empresa_id = pruebas.id('demo')),
  0, 'ni su historia, su odontograma ni sus consentimientos');
select is((select count(*)::int from public.pacientes where empresa_id = pruebas.id('demo')), 0, 'ni sus pacientes');
select is(
  (select count(*)::int from public.presupuestos where empresa_id = pruebas.id('demo'))
    + (select count(*)::int from public.partidas where empresa_id = pruebas.id('demo'))
    + (select count(*)::int from public.presupuesto_firmas where empresa_id = pruebas.id('demo'))
    + (select count(*)::int from public.pagos where empresa_id = pruebas.id('demo'))
    + (select count(*)::int from public.cortes where empresa_id = pruebas.id('demo')),
  0, 'ni su dinero: presupuestos, firmas, cobros (también el cancelado) y cortes (también el cerrado)');
select ok((select count(*) from public.bitacora where empresa_id = pruebas.id('demo') and tabla = 'public.pagos' and operacion = 'baja') = 2,
  'la bitácora se queda con la baja de sus dos cobros');
select ok((select count(*) from public.bitacora where empresa_id = pruebas.id('demo') and tabla = 'clinico.notas' and operacion = 'baja') = 1,
  'la bitácora se queda, con la baja de la nota anotada');
select is((select count(*)::int from public.consultas where empresa_id = pruebas.id('demo')), 1,
  'y quién abrió su expediente, también');

-- La clínica real sigue intacta
select is((select count(*)::int from public.pagos where empresa_id = pruebas.id('empresa_a')), 4, 'sus cobros siguen ahí');
select is((select estado from clinico.notas where id = pruebas.id('a_nota')), 'cerrada', 'la nota de la clínica real sigue ahí, cerrada');
select throws_ok($$delete from clinico.notas where id = pruebas.id('a_nota')$$, 'P0001', null, 'y no se borra');
set constraints all immediate; -- la revisión diferida de las firmas pendiente choca con truncate (55006), como en 1.6
select throws_ok('truncate clinico.notas cascade', 'P0001', null, 'ni se vacía la tabla, en ninguna empresa');

-- Nadie de la app ejecuta la puerta; sin demo, no borra nada
select pruebas.como(pruebas.id('duena_a'));
select throws_ok('select public.reiniciar_la_demostracion()', '42501', null, 'ningún usuario de la app la ejecuta, ni el dueño');
select pruebas.como_postgres();
select throws_ok('select public.reiniciar_la_demostracion()', '42501', null, 'ni la llave maestra sin el token de la llave secreta');
select pg_temp.con_la_llave_secreta();
select is(public.reiniciar_la_demostracion(), null, 'sin empresa de demostración no borra nada');
select pruebas.como_postgres();

-- Reiniciada, se vuelve a crear con su sello
select lives_ok(
  $$insert into public.empresas (id, nombre, demostracion) values (pruebas.id('otra_demo'), 'Clínica de demostración (ficticia)', true)$$,
  'después del reinicio, la demo se vuelve a crear');

select * from finish();
rollback;
