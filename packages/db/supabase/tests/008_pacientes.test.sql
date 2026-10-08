-- Los pacientes: la CURP es opcional y, si viene, se valida (la estructura de RENAPO y su dígito
-- verificador); el teléfono va en E.164; y el nombre se guarda también sin acentos, con su índice de
-- trigramas, para la búsqueda que perdona errores (subfase 1.3).
-- Datos ficticios: la CURP de prueba, XAXX000101HNEXXXA5, está armada con X; no es de nadie.
begin;
select plan(22);
select pruebas.escenario();

-- ── La CURP ──────────────────────────────────────────────────────────────────────────────────────────
select ok(privado.curp_valida('XAXX000101HNEXXXA5'), 'una CURP con su dígito verificador correcto');
select ok(not privado.curp_valida('XAXX000101HNEXXXA4'), 'la misma con otro dígito verificador: no');
select ok(not privado.curp_valida('XAXX001301HNEXXXA5'), 'mes 13: no');
select ok(not privado.curp_valida('XAXX000132HNEXXXA5'), 'día 32: no');
select ok(not privado.curp_valida('XAXX000101HZZXXXA5'), 'una entidad que no existe: no');
select ok(not privado.curp_valida('xaxx000101hnexxxa5'), 'en minúsculas: no (la pantalla la pasa a mayúsculas)');
select ok(not privado.curp_valida('XAXX000101HNEXXXA'), 'incompleta: no');
select is(privado.curp_valida(null), null, 'sin CURP no hay nada que validar: es opcional');

select pruebas.como(pruebas.id('recepcion_a_norte'));
select lives_ok(
  $$insert into public.pacientes (empresa_id, nombre, curp)
    values (pruebas.id('empresa_a'), 'Con CURP (ficticia)', 'XAXX000101HNEXXXA5')$$,
  'recepción guarda a un paciente con su CURP');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, curp)
    values (pruebas.id('empresa_a'), 'CURP mal (ficticia)', 'XAXX000101HNEXXXA4')$$,
  '23514', null, 'la base rechaza una CURP con el dígito equivocado');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, curp)
    values (pruebas.id('empresa_a'), 'Otra vez (ficticia)', 'XAXX000101HNEXXXA5')$$,
  '23505', null, 'la misma CURP dos veces en una empresa: no');
select pruebas.como(pruebas.id('recepcion_b'));
select lives_ok(
  $$insert into public.pacientes (empresa_id, nombre, curp)
    values (pruebas.id('empresa_b'), 'Con CURP en B (ficticia)', 'XAXX000101HNEXXXA5')$$,
  'en otra empresa sí: cada clínica lleva a sus pacientes');

-- ── El teléfono, en E.164: +, el código de país y hasta 15 dígitos ───────────────────────────────────
select pruebas.como(pruebas.id('recepcion_a_norte'));
select lives_ok(
  $$insert into public.pacientes (empresa_id, nombre, telefono) values (pruebas.id('empresa_a'), 'Tel bien (ficticio)', '+520000000020')$$,
  'un teléfono de México en E.164');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, telefono) values (pruebas.id('empresa_a'), 'Tel mal (ficticio)', '0000000021')$$,
  '23514', null, 'sin el + y el código de país: no');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, telefono) values (pruebas.id('empresa_a'), 'Tel mal (ficticio)', '+52 000 000 0022')$$,
  '23514', null, 'con espacios: no');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, telefono) values (pruebas.id('empresa_a'), 'Tel mal (ficticio)', '+5200000000230000')$$,
  '23514', null, 'más de 15 dígitos: no');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre, correo) values (pruebas.id('empresa_a'), 'Correo mal (ficticio)', 'ana@ejemplo')$$,
  '23514', null, 'un correo sin dominio completo: no');
select throws_ok(
  $$insert into public.pacientes (empresa_id, nombre) values (pruebas.id('empresa_a'), '   ')$$,
  '23514', null, 'un nombre en blanco: no');

-- ── El nombre para buscar ────────────────────────────────────────────────────────────────────────────
select is((select nombre_busqueda from public.pacientes where id = pruebas.id('paciente_a_1')), 'ana gonzalez ruiz',
  'el nombre se guarda también sin acentos y en minúsculas');
select is(privado.normalizar('  José   MARÍA  Ñúñez '), 'jose maria nunez', 'y sin espacios de más');
select has_index('public', 'pacientes', 'pacientes_nombre_busqueda_idx', 'con su índice de trigramas');
select results_eq(
  $$select nombre from public.pacientes where privado.normalizar('Gonzales') <% nombre_busqueda$$,
  $$values ('Ana González Ruiz'::text)$$,
  '«Gonzales» encuentra a «Ana González Ruiz»');

select * from finish();
rollback;
