-- Buscar pacientes y avisar de duplicados (subfase 1.3; docs/decisiones/0007). Las dos funciones corren con los
-- permisos de quien las llama: las reglas por fila de pacientes, y con ellas la sesión completa, deciden qué ve
-- cada quien. La búsqueda perdona errores de dedo y acentos con pg_trgm sobre nombre_busqueda y su índice, con
-- el umbral de fábrica (0.6): la nube no deja fijar otro dentro de la función.
-- Datos ficticios (pruebas/escenario.sql, más los de abajo).
begin;
select plan(37);
select pruebas.escenario();

-- Más pacientes de A para buscar. Ya están Ana González Ruiz (+520000000001) y Luis Pérez Soto (+520000000002).
-- Pedro es hermano de Ana: el mismo teléfono (el de la mamá) y los mismos apellidos. En B hay otra Ana González
-- Ruiz con ese mismo teléfono: nunca debe salir en A. La CURP de Sofía es la de prueba, armada con X; el teléfono
-- de Luisa termina en 0001015, los dígitos de esa CURP: buscar la CURP no debe traerla como si fuera teléfono.
insert into pruebas.ids (nombre) values ('pedro_a'), ('jorge_a'), ('sofia_a'), ('luisa_a'), ('ximena_a'), ('ana_b');
insert into public.pacientes (id, empresa_id, nombre, telefono, curp) values
  (pruebas.id('pedro_a'), pruebas.id('empresa_a'), 'Pedro González Ruiz', '+520000000001', null),
  (pruebas.id('jorge_a'), pruebas.id('empresa_a'), 'Jorge Hernández Lugo', '+520000000011', null),
  (pruebas.id('sofia_a'), pruebas.id('empresa_a'), 'Sofía Jiménez Castillo', '+520000000012', 'XAXX000101HNEXXXA5'),
  (pruebas.id('luisa_a'), pruebas.id('empresa_a'), 'Luisa Ruiz Moreno', '+520000001015', null),
  (pruebas.id('ximena_a'), pruebas.id('empresa_a'), 'Ximena Cruz Ortega', '+520000000014', null),
  (pruebas.id('ana_b'), pruebas.id('empresa_b'), 'Ana González Ruiz', '+520000000001', null);

-- Lo que encuentra quien esté «del otro lado»: los nombres, en el orden en que los da la base
create function pruebas.buscar(p_texto text, p_empresa text default 'empresa_a', p_cuantos integer default 30)
returns text[] language sql as $$
  select coalesce(array_agg(b.nombre order by b.ordinality), '{}')
  from public.buscar_pacientes(pruebas.id(p_empresa), p_texto, p_cuantos) with ordinality as b
$$;
-- El plan de una consulta, para ver si usa el índice
create function pruebas.plan(p_sql text) returns setof text language plpgsql as $$
begin
  return query execute 'explain ' || p_sql;
end
$$;
grant execute on function pruebas.buscar(text, text, integer), pruebas.plan(text) to authenticated;

-- ── La búsqueda, como recepción de Norte (los pacientes son de la empresa) ───────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select is(pruebas.buscar('Gonzales'), array['Ana González Ruiz', 'Pedro González Ruiz'],
  '«Gonzales» encuentra a los González de su empresa, y no a la Ana de B');
select is(pruebas.buscar('hernandes'), array['Jorge Hernández Lugo'], '«hernandes» encuentra a Hernández');
select is(pruebas.buscar('GONZÁLEZ'), array['Ana González Ruiz', 'Pedro González Ruiz'],
  'las mayúsculas y los acentos dan igual');
select is(pruebas.buscar('ruiz ana'), array['Ana González Ruiz'],
  'las palabras van en cualquier orden, y deben coincidir todas: Pedro también es Ruiz, pero no Ana');
select is(pruebas.buscar('Luis'), array['Luis Pérez Soto', 'Luisa Ruiz Moreno'], 'lo que coincide mejor va primero');
select is(pruebas.buscar('Jimena'), array['Sofía Jiménez Castillo'],
  '«Jimena» encuentra a Jiménez (0.71), pero no a Ximena (0.57, bajo el umbral de fábrica de 0.6)');
select is(pruebas.buscar('Go'), array['Ana González Ruiz', 'Pedro González Ruiz'], 'busca desde dos letras');
select is(pruebas.buscar('g'), '{}'::text[], 'con una sola letra no busca');
select is(pruebas.buscar('ana g'), array['Ana González Ruiz'], 'una letra suelta al final, a media escritura, no estorba');
select is(pruebas.buscar('000 000 0011'), array['Jorge Hernández Lugo'], 'por teléfono, escrito como venga');
select is(pruebas.buscar('0011'), array['Jorge Hernández Lugo'], 'con 4 dígitos del teléfono basta');
select is(pruebas.buscar('xaxx000101hnexxxa5'), array['Sofía Jiménez Castillo'],
  'por CURP, aunque venga en minúsculas (y sus dígitos no se confunden con un teléfono)');
select is(pruebas.buscar('Gonzales', p_cuantos => 1), array['Ana González Ruiz'], 'devuelve hasta cuántos se le pide');
select is(pruebas.buscar('   '), '{}'::text[], 'sin texto, nada');
select is(pruebas.buscar(null), '{}'::text[], 'con null, nada');
select is(pruebas.buscar('_%_'), '{}'::text[], 'los comodines de LIKE no se cuelan');

-- ── Quién encuentra qué ──────────────────────────────────────────────────────────────────────────────
select pruebas.como(pruebas.id('duena_a'));
select is(pruebas.buscar('Gonzales'), array['Ana González Ruiz', 'Pedro González Ruiz'], 'la dueña busca en su empresa');
select pruebas.como(pruebas.id('doctor_a_centro'));
select is(pruebas.buscar('Gonzales'), array['Ana González Ruiz', 'Pedro González Ruiz'], 'el doctor también');
select pruebas.como(pruebas.id('recepcion_b'));
select set_eq($$select id from public.buscar_pacientes(pruebas.id('empresa_b'), 'Gonzales')$$, array[pruebas.id('ana_b')],
  'recepción de B encuentra a la Ana de B');
select is(pruebas.buscar('Gonzales', 'empresa_a'), '{}'::text[], 'y nada de A, aunque pida la empresa A');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is(pruebas.buscar('Gonzales'), '{}'::text[], 'el asistente de WhatsApp no ve la lista, tampoco buscando');
select is(pruebas.buscar('0000000011'), '{}'::text[], 'ni por teléfono');
select pruebas.como(pruebas.id('baja_a'));
select is(pruebas.buscar('Gonzales'), '{}'::text[], 'quien está dado de baja no encuentra a nadie');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal1');
select is(pruebas.buscar('Gonzales'), '{}'::text[], 'con solo la contraseña (aal1), nada');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal2', '{"contrasena_temporal": true}');
select is(pruebas.buscar('Gonzales'), '{}'::text[], 'con la contraseña temporal, nada');
select pruebas.como_anonimo();
select throws_ok($$select * from public.buscar_pacientes(pruebas.id('empresa_a'), 'Gonzales')$$, '42501', null,
  'sin sesión no se puede llamar');

-- ── Los posibles duplicados: por CURP o por teléfono, y si el nombre es el mismo ─────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select results_eq(
  $$select n, paciente_id, por, mismo_nombre from public.posibles_duplicados(pruebas.id('empresa_a'), jsonb_build_array(
      jsonb_build_object('n', 1, 'nombre', 'ana gonzalez  ruiz', 'telefono', '+520000000001'),
      jsonb_build_object('n', 2, 'nombre', 'Alguien Nuevo (ficticio)', 'telefono', '+520000000099'),
      jsonb_build_object('n', 3, 'nombre', 'Otra Persona (ficticia)', 'curp', 'XAXX000101HNEXXXA5'),
      jsonb_build_object('n', 4, 'nombre', 'Marta Díaz León', 'telefono', '+520000000003')))
    order by n, mismo_nombre desc$$,
  $$values (1, pruebas.id('paciente_a_1'), 'telefono', true), (1, pruebas.id('pedro_a'), 'telefono', false),
           (3, pruebas.id('sofia_a'), 'curp', false)$$,
  'el teléfono de Ana trae a Ana (mismo nombre, sin acentos ni espacios de más) y a su hermano; la CURP, a Sofía; '
  'y la paciente de B no sale');
select results_eq(
  $$select n, paciente_id, por, mismo_nombre from public.posibles_duplicados(pruebas.id('empresa_a'),
      '[{"n": 1, "nombre": "Ana González Ruiz", "telefono": "+520000000001"}]', pruebas.id('paciente_a_1'))$$,
  $$values (1, pruebas.id('pedro_a'), 'telefono', false)$$,
  'al editar a Ana no sale ella misma, solo su hermano');
select results_eq(
  $$select n, paciente_id, por, mismo_nombre from public.posibles_duplicados(pruebas.id('empresa_a'),
      '[{"n": 7, "nombre": "SOFIA JIMENEZ CASTILLO", "telefono": "+520000000012", "curp": " xaxx000101hnexxxa5 "}]')$$,
  $$values (7, pruebas.id('sofia_a'), 'curp', true)$$,
  'si coincide por CURP y por teléfono sale una vez, por CURP (la CURP se lee en mayúsculas y sin espacios, y el '
  'nombre, sin acentos)');
select is_empty($$select * from public.posibles_duplicados(pruebas.id('empresa_a'), '[]')$$, 'sin candidatos, nada');
select is_empty($$select * from public.posibles_duplicados(pruebas.id('empresa_a'), '{"n": 1}')$$,
  'si no le llega una lista, nada (no truena)');
select is_empty(
  $$select * from public.posibles_duplicados(pruebas.id('empresa_b'), '[{"n": 1, "nombre": "x", "telefono": "+520000000001"}]')$$,
  'recepción de A no ve los duplicados de B');
select pruebas.como(pruebas.id('asistente_a_centro'));
select is_empty(
  $$select * from public.posibles_duplicados(pruebas.id('empresa_a'), '[{"n": 1, "nombre": "x", "telefono": "+520000000001"}]')$$,
  'el asistente no ve duplicados: no ve pacientes');
select pruebas.como(pruebas.id('recepcion_a_norte'), 'aal1');
select is_empty(
  $$select * from public.posibles_duplicados(pruebas.id('empresa_a'), '[{"n": 1, "nombre": "x", "telefono": "+520000000001"}]')$$,
  'con aal1, nada');
select pruebas.como_anonimo();
select throws_ok($$select * from public.posibles_duplicados(pruebas.id('empresa_a'), '[]')$$, '42501', null,
  'sin sesión no se puede llamar');

-- ── Cómo están hechas ────────────────────────────────────────────────────────────────────────────────
select pruebas.como_postgres();
select is_empty(
  $$select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('buscar_pacientes', 'posibles_duplicados') and p.prosecdef$$,
  'las dos corren con los permisos de quien llama (SECURITY INVOKER), así que deciden las reglas por fila');
set local enable_seqscan = off;
select ok(
  (select string_agg(l, ' ') from pruebas.plan(
    $$select id from public.pacientes where 'gonzales' operator(extensions.<%) nombre_busqueda$$) l)
    ~ 'pacientes_nombre_busqueda_idx',
  'la comparación de la búsqueda («palabra <% nombre») puede usar el índice de trigramas');
reset enable_seqscan;

select * from finish();
rollback;
