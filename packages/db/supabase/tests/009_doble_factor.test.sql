-- Sin la sesión completa, nada (subfase 1.2; docs/decisiones/0006). La sesión está completa cuando el token
-- dice que ya pasó el segundo factor (aal2) y ya no trae la contraseña temporal. Si no: con solo la
-- contraseña (aal1), con un token sin ese dato o con la contraseña temporal, cada puesto ve 0 filas en cada
-- tabla de public, no abre el expediente y no escribe. Lo exigen las funciones de permisos de privado y las
-- dos reglas de «solo su renglón». Datos ficticios (pruebas/escenario.sql; desde F2.4, con su dinero).
begin;
select plan(36);
select pruebas.escenario();
select pruebas.dinero();

-- Las tablas de public, exactas: una tabla nueva hace fallar la primera aserción hasta que alguien la
-- agregue aquí, y desde ese momento todas las de abajo la revisan solas. Desde F2.4, 22: los presupuestos, sus
-- partidas y sus firmas, los cobros y los cortes.
create function pruebas.tablas() returns text[] language sql immutable as $$
  select array['bitacora', 'cambios_de_sucursal', 'citas', 'consultas', 'cortes', 'dias_abiertos', 'dias_cerrados', 'doctores',
               'empresas', 'horarios_doctor', 'llaves_asistente', 'miembro_sucursales', 'miembros', 'pacientes', 'pagos', 'partidas',
               'presupuesto_firmas', 'presupuestos', 'restablecimientos', 'servicios', 'sillones', 'sucursales']
$$;
-- Cuántas filas ve, en cada tabla, quien esté «del otro lado» en ese momento
create function pruebas.filas_por_tabla() returns table (tabla text, filas bigint) language plpgsql as $$
declare
  t text;
begin
  foreach t in array pruebas.tablas() loop
    tabla := t;
    execute format('select count(*) from public.%I', t) into filas;
    return next;
  end loop;
end
$$;
grant execute on function pruebas.tablas(), pruebas.filas_por_tabla() to authenticated;

select set_eq(
  $$select tablename::text from pg_tables where schemaname = 'public'$$,
  $$select unnest(pruebas.tablas())$$,
  'la lista de tablas de public está completa'
);

-- ── Que lo de abajo no pase en vacío: con la sesión completa, la dueña ve filas en las 22 tablas ─────
select pruebas.como(pruebas.id('doctor_a_centro'));
select lives_ok($$select privado.leer_notas(pruebas.id('paciente_a_1'))$$,
  'con aal2, el doctor abre el expediente (y deja su renglón en consultas)');
select pruebas.como(pruebas.id('duena_a'));
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas = 0$$,
  'con aal2, la dueña ve filas en cada tabla');

-- ── Con solo la contraseña (aal1): 0 filas en cada tabla, para cada puesto ───────────────────────────
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'la dueña con aal1: 0 filas en cada tabla');
select is_empty($$select privado.mis_empresas()$$, 'y las funciones de permisos no le dan nada: ni sus empresas');
select is_empty($$select privado.empresas_como('{dueno}')$$, 'ni las empresas donde es dueña');
select is_empty($$select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')$$, 'ni sus sucursales');
select pruebas.como(pruebas.id('doctor_a_centro'), 'aal1');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$,
  'el doctor de Centro con aal1: 0 filas, tampoco su propio renglón de miembros');
select pruebas.como(pruebas.id('doctora_a_rota'), 'aal1');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'la doctora que rota con aal1: 0 filas');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal1');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'recepción de Norte con aal1: 0 filas');
select pruebas.como(pruebas.id('asistente_a_centro'), 'aal1');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'el asistente de WhatsApp con aal1: 0 filas');
select pruebas.como(pruebas.id('dueno_b'), 'aal1');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'el dueño de B con aal1: 0 filas');
select pruebas.como(pruebas.id('recepcion_b'), 'aal1');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'recepción de B con aal1: 0 filas');

-- ── Un token sin el dato cuenta como aal1 (así lo documenta Supabase) ────────────────────────────────
select pruebas.como(pruebas.id('duena_a'), null);
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'la dueña con un token sin aal: 0 filas');
select pruebas.como(pruebas.id('doctor_a_centro'), null);
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'el doctor con un token sin aal: 0 filas');

-- ── Con la contraseña temporal, aunque ya pasó el segundo factor: 0 filas ────────────────────────────
select pruebas.como(pruebas.id('duena_a'), 'aal2', '{"contrasena_temporal": true}');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$,
  'la dueña con la contraseña temporal: 0 filas hasta que la cambie');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal2', '{"contrasena_temporal": true}');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'recepción con la contraseña temporal: 0 filas');
select pruebas.como(pruebas.id('asistente_a_centro'), 'aal2', '{"contrasena_temporal": true}');
select is_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$, 'el asistente con la contraseña temporal: 0 filas');
select pruebas.como(pruebas.id('duena_a'), 'aal2', '{"contrasena_temporal": false}');
select isnt_empty($$select tabla from pruebas.filas_por_tabla() where filas > 0$$,
  'ya cambiada (la marca en false), la dueña vuelve a ver lo suyo');

-- ── El expediente no se abre sin la sesión completa ──────────────────────────────────────────────────
select pruebas.como(pruebas.id('doctor_a_centro'), 'aal1');
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'el doctor con aal1 no lee las notas');
select throws_ok($$select * from privado.leer_historia(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni la historia clínica');
select throws_ok($$select * from privado.leer_odontograma(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni el odontograma');
select throws_ok($$select * from privado.leer_consentimientos(pruebas.id('paciente_a_1'))$$, '42501', null, 'ni los consentimientos');
select throws_ok($$select privado.escribir_nota(pruebas.id('paciente_a_1'), pruebas.id('a_centro'), 'Con aal1')$$,
  '42501', null, 'ni escribe una nota');
select throws_ok($$select privado.editar_nota(pruebas.id('nota_borrador'), 'Con aal1')$$, '42501', null,
  'ni edita su propio borrador');
select throws_ok($$select privado.cerrar_nota(pruebas.id('nota_borrador'))$$, '42501', null, 'ni lo cierra');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'la dueña con aal1 tampoco abre el expediente');
select pruebas.como(pruebas.id('doctor_a_centro'), null);
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'ni el doctor con un token sin aal');
select pruebas.como(pruebas.id('doctor_a_centro'), 'aal2', '{"contrasena_temporal": true}');
select throws_ok($$select * from privado.leer_notas(pruebas.id('paciente_a_1'))$$, '42501', null,
  'ni el doctor con la contraseña temporal');

-- ── Ni escribe ───────────────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal1');
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-14 12:00', '2026-10-14 13:00', 'a_norte')$$,
  '42501', null, 'recepción con aal1 no agenda');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, telefono)
    values (pruebas.id('empresa_a'), 'Paciente con aal1 (ficticio)', '+520000000020')$$,
  '42501', null, 'ni da de alta pacientes');
select is_empty($$update public.citas set estado = 'cancelada' where id = pruebas.id('cita_a_norte') returning id$$,
  'ni cancela: con aal1 la cita no existe para ella');
select pruebas.como(pruebas.id('duena_a'), 'aal1');
select throws_ok(
  $$insert into public.sillones (empresa_id, sucursal_id, nombre) values (pruebas.id('empresa_a'), pruebas.id('a_norte'), 'Sillón 9')$$,
  '42501', null, 'la dueña con aal1 no da de alta sillones');
select pruebas.como(pruebas.id('asistente_a_centro'), 'aal1');
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_centro_2', '2026-10-13 12:00', '2026-10-13 13:00')$$,
  '42501', null, 'el asistente con aal1 no agenda');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal2', '{"contrasena_temporal": true}');
select throws_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-14 12:00', '2026-10-14 13:00', 'a_norte')$$,
  '42501', null, 'recepción con la contraseña temporal tampoco agenda');

-- La misma cita, con la sesión completa, sí entra: lo de arriba falló por la sesión y no por otra cosa
select pruebas.como(pruebas.id('recepcion_a_norte'));
select lives_ok(
  $$select pruebas.agendar('dra_rota', 'sillon_a_norte_1', '2026-10-14 12:00', '2026-10-14 13:00', 'a_norte')$$,
  'con la sesión completa, recepción agenda esa misma cita');

select * from finish();
rollback;
