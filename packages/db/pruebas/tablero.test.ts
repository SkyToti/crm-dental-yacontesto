import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { centavosDeLaBase } from "@crm/dominio/dinero";
import { EMPRESA_EJEMPLO, semilla } from "../semilla/semilla";
import { baseNueva } from "./entorno";

/**
 * Las cifras del tablero del dueño (F2.5): cada columna de las tres funciones cuadra contra una consulta SQL propia, escrita
 * directo sobre las tablas y sin mirar la migración del tablero (la revisión independiente que pide el plan). El contrato es
 * `.pruebas/f2.5-contrato.md`; lo que este archivo supuso, 31 lo confirmó el 29-oct y quedó en el contrato:
 *   - un doctor sale si tiene minutos disponibles u ocupados en el rango; un sillón, solo si tiene ocupados; con p_sucursal
 *     cuentan solo el horario y las citas de esa sucursal; activo no importa; el sillón siempre trae disponibles nulo, y un
 *     doctor sin horario en el rango, 0;
 *   - lo cobrado se cuenta en la fecha local de la sucursal del pago; con p_sucursal, por pagos.sucursal_id;
 *   - la primera cita de un paciente es la de menor inicio y, si empatan, la de menor id;
 *   - 42501 también para la dueña con la sesión incompleta y para el dueño de otra empresa.
 *
 * Sobre la semilla (dos semanas desde el lunes 12-oct), con lo que la semilla no trae y el tablero necesita: una sucursal en
 * Cancún (UTC−5: su lunes 00:15 todavía es domingo en la Ciudad de México), una cita que cruza la medianoche, una cancelada y
 * una de no llegó en domingo, días cerrados y abiertos que se traslapan con el horario, y dinero con un cobro cancelado y un
 * saldo a favor. Además el escenario de permisos, con su dinero: otra empresa en la misma base, que no se debe colar (su cita
 * del lunes 12 y sus horarios caen en las mismas semanas, y sus cobros son de hoy, dentro del rango de 2000 a 2100).
 */

const E = EMPRESA_EJEMPLO;

/** Lo que la semilla no trae, cargado como postgres (los disparadores de la base ponen lo suyo) */
const EXTRAS = `
insert into pruebas.ids (nombre) values
  ('duena_ejemplo'), ('costa'), ('sillon_costa'), ('dra_costa'),
  ('paciente_costa'), ('paciente_medianoche'), ('paciente_no_llego'), ('paciente_retirado'), ('dr_retirado'),
  ('presupuesto_e_1'), ('presupuesto_e_2'), ('presupuesto_e_3'), ('presupuesto_e_4'), ('presupuesto_e_5'), ('pago_e_cancelado');

-- lo de la semilla, por nombre
select pruebas.nombrar('centro', (select id from public.sucursales where empresa_id = '${E}' and nombre = 'Centro'));
select pruebas.nombrar('norte', (select id from public.sucursales where empresa_id = '${E}' and nombre = 'Norte'));
select pruebas.nombrar('sillon_centro_1', (select id from public.sillones where sucursal_id = pruebas.id('centro') and nombre = 'Sillón 1'));
select pruebas.nombrar('sillon_centro_2', (select id from public.sillones where sucursal_id = pruebas.id('centro') and nombre = 'Sillón 2'));
select pruebas.nombrar('sillon_centro_3', (select id from public.sillones where sucursal_id = pruebas.id('centro') and nombre = 'Sillón 3'));
select pruebas.nombrar('sillon_norte_1', (select id from public.sillones where sucursal_id = pruebas.id('norte') and nombre = 'Sillón 1'));
select pruebas.nombrar(d.clave, (select id from public.doctores where empresa_id = '${E}' and cedula = d.cedula))
from (values ('ruiz', '0000001'), ('ibarra', '0000002'), ('ferrer', '0000003'), ('solis', '0000004')) as d (clave, cedula);
select pruebas.nombrar(s.clave, (select id from public.servicios where empresa_id = '${E}' and nombre = s.nombre))
from (values ('resina_e', 'Resina'), ('limpieza_e', 'Limpieza'), ('endodoncia_e', 'Endodoncia'),
             ('brackets_e', 'Colocación de brackets'), ('valoracion_e', 'Valoración'), ('extraccion_e', 'Extracción')) as s (clave, nombre);
select pruebas.nombrar('paciente_e_' || n, (select id from public.pacientes where empresa_id = '${E}' and telefono = '+5200000000' || lpad(n::text, 2, '0')))
from generate_series(1, 4) n;

-- la dueña de la Clínica Dental Ejemplo (la semilla no trae cuentas)
insert into auth.users (id, email) values (pruebas.id('duena_ejemplo'), 'duena_ejemplo@ejemplo.test');
insert into public.miembros (empresa_id, usuario_id, puesto, nombre) values
  ('${E}', pruebas.id('duena_ejemplo'), 'dueno', 'Dueña de ejemplo (ficticia)');

-- Costa, en Cancún (UTC−5 todo el año), con su doctora de los lunes y los domingos (dia 7, el isodow del domingo) y su sillón
insert into public.sucursales (id, empresa_id, nombre, zona_horaria) values (pruebas.id('costa'), '${E}', 'Costa (ficticia)', 'America/Cancun');
insert into public.sillones (id, empresa_id, sucursal_id, nombre) values (pruebas.id('sillon_costa'), '${E}', pruebas.id('costa'), 'Sillón 1');
insert into public.doctores (id, empresa_id, nombre, cedula, especialidad) values
  (pruebas.id('dra_costa'), '${E}', 'Dra. Marina Costa Pérez (ficticia)', '0000009', 'Odontología general');
insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra) values
  ('${E}', pruebas.id('dra_costa'), pruebas.id('costa'), 1, '09:00', '13:00'),
  ('${E}', pruebas.id('dra_costa'), pruebas.id('costa'), 7, '09:00', '11:00');

-- Un doctor que ya se fue (activo = false) y un sillón archivado: su historia cuenta igual. Martes de 8 a 9 en Centro
insert into public.doctores (id, empresa_id, nombre, cedula, especialidad, activo) values
  (pruebas.id('dr_retirado'), '${E}', 'Dr. Ramón Retirado Soto (ficticio)', '0000008', 'Odontología general', false);
insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra) values
  ('${E}', pruebas.id('dr_retirado'), pruebas.id('centro'), 2, '08:00', '09:00');
update public.sillones set activo = false where id = pruebas.id('sillon_centro_3');

insert into public.pacientes (id, empresa_id, nombre, telefono) values
  (pruebas.id('paciente_costa'), '${E}', 'Paciente de Costa (ficticia)', '+520009000001'),
  (pruebas.id('paciente_medianoche'), '${E}', 'Paciente de medianoche (ficticia)', '+520009000002'),
  (pruebas.id('paciente_no_llego'), '${E}', 'Paciente que no llegó (ficticia)', '+520009000003'),
  (pruebas.id('paciente_retirado'), '${E}', 'Paciente del doctor que se fue (ficticia)', '+520009000004');

-- Las citas de los bordes:
--   Costa: lunes 19 a las 00:15 en Cancún = domingo 18 a las 23:15 en la Ciudad de México = 05:15 UTC del lunes
--   la de medianoche: domingo 18 de 23:30 a 00:30 en Centro (empieza en la semana del 12; en UTC, ya es lunes 19)
--   una cancelada y una de no llegó, el domingo 18: no ocupan a nadie
--   la del doctor que se fue, el martes 13 a las 8 en el sillón archivado; y el sábado 17 de la Dra. Ruiz, una en el sillón
--   (en_sillon también ocupa) y otra sin sillón (ocupa al doctor y a ningún sillón)
insert into public.citas (empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, rango, estado, origen) values
  ('${E}', pruebas.id('costa'), pruebas.id('dra_costa'), pruebas.id('sillon_costa'), pruebas.id('paciente_costa'),
   tstzrange('2026-10-19 00:15-05', '2026-10-19 00:45-05'), 'atendida', 'whatsapp'),
  ('${E}', pruebas.id('centro'), pruebas.id('ruiz'), pruebas.id('sillon_centro_1'), pruebas.id('paciente_medianoche'),
   tstzrange('2026-10-18 23:30-06', '2026-10-19 00:30-06'), 'atendida', 'recepcion'),
  ('${E}', pruebas.id('centro'), pruebas.id('ibarra'), pruebas.id('sillon_centro_2'), pruebas.id('paciente_medianoche'),
   tstzrange('2026-10-18 10:00-06', '2026-10-18 11:00-06'), 'cancelada', 'whatsapp'),
  ('${E}', pruebas.id('norte'), pruebas.id('ferrer'), pruebas.id('sillon_norte_1'), pruebas.id('paciente_no_llego'),
   tstzrange('2026-10-18 12:00-06', '2026-10-18 13:00-06'), 'no_llego', 'doctor'),
  ('${E}', pruebas.id('centro'), pruebas.id('dr_retirado'), pruebas.id('sillon_centro_3'), pruebas.id('paciente_retirado'),
   tstzrange('2026-10-13 08:00-06', '2026-10-13 08:30-06'), 'atendida', 'recepcion'),
  ('${E}', pruebas.id('centro'), pruebas.id('ruiz'), pruebas.id('sillon_centro_2'), pruebas.id('paciente_retirado'),
   tstzrange('2026-10-17 19:00-06', '2026-10-17 19:45-06'), 'en_sillon', 'recepcion'),
  ('${E}', pruebas.id('centro'), pruebas.id('ruiz'), null, pruebas.id('paciente_retirado'),
   tstzrange('2026-10-17 20:00-06', '2026-10-17 20:30-06'), 'agendada', 'whatsapp');

-- Lo cerrado y lo abierto, en la semana del 12: Centro cierra el miércoles 14 (las citas de la semilla se quedan) y Solís el
-- viernes 16 y el sábado 17; la Dra. Ruiz abre el 14 de 10 a 11 (lo abierto le gana a lo cerrado) y el sábado 17; Ibarra el
-- lunes 12 de 18 a 20, encima de su horario de 11 a 19 (el traslape cuenta una vez); Ferrer el martes 13 en Norte, mientras
-- su horario de ese día es en Centro (cada sucursal cuenta aparte)
insert into public.dias_cerrados (empresa_id, sucursal_id, doctor_id, desde, hasta, motivo) values
  ('${E}', pruebas.id('centro'), null, '2026-10-14', '2026-10-14', 'Fumigación (ejemplo)'),
  ('${E}', pruebas.id('norte'), pruebas.id('solis'), '2026-10-16', '2026-10-17', 'Congreso (ejemplo)');
insert into public.dias_abiertos (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra, motivo) values
  ('${E}', pruebas.id('centro'), pruebas.id('ruiz'), '2026-10-14', '10:00', '11:00', 'Urgencias (ejemplo)'),
  ('${E}', pruebas.id('centro'), pruebas.id('ruiz'), '2026-10-17', '09:00', '12:00', 'Sábado de campaña (ejemplo)'),
  ('${E}', pruebas.id('centro'), pruebas.id('ibarra'), '2026-10-12', '18:00', '20:00', 'Se queda tarde (ejemplo)'),
  ('${E}', pruebas.id('norte'), pruebas.id('ferrer'), '2026-10-13', '16:00', '17:00', 'Visita a Norte (ejemplo)');

-- El dinero: 1 (Centro) aceptado por 1,400, pagó 800 y un cobro de 200 se canceló: debe 600. 2 (Norte) aceptado por 3,500,
-- pagó 4,000: 500 a favor. 3 (Norte) propuesto por 9,000, anticipo de 100 el domingo 18 a las 23:30: 100 a favor. 4 (Costa)
-- aceptado por 300, pagó 250 el lunes 19 a las 00:15 de Cancún: debe 50; su otro presupuesto, aceptado y luego cancelado, no
-- cuenta. Por cobrar: 650
insert into public.presupuestos (id, empresa_id, paciente_id, sucursal_id, doctor_id) values
  (pruebas.id('presupuesto_e_1'), '${E}', pruebas.id('paciente_e_1'), pruebas.id('centro'), pruebas.id('ruiz')),
  (pruebas.id('presupuesto_e_2'), '${E}', pruebas.id('paciente_e_2'), pruebas.id('norte'), pruebas.id('solis')),
  (pruebas.id('presupuesto_e_3'), '${E}', pruebas.id('paciente_e_3'), pruebas.id('norte'), pruebas.id('ferrer')),
  (pruebas.id('presupuesto_e_4'), '${E}', pruebas.id('paciente_e_4'), pruebas.id('costa'), pruebas.id('dra_costa')),
  (pruebas.id('presupuesto_e_5'), '${E}', pruebas.id('paciente_e_4'), pruebas.id('centro'), pruebas.id('ruiz'));
insert into public.partidas (empresa_id, presupuesto_id, orden, servicio_id, pieza, descuento) values
  ('${E}', pruebas.id('presupuesto_e_1'), 1, pruebas.id('resina_e'), 16, 50),
  ('${E}', pruebas.id('presupuesto_e_1'), 2, pruebas.id('limpieza_e'), null, 0),
  ('${E}', pruebas.id('presupuesto_e_2'), 1, pruebas.id('endodoncia_e'), 36, 0),
  ('${E}', pruebas.id('presupuesto_e_3'), 1, pruebas.id('brackets_e'), null, 0),
  ('${E}', pruebas.id('presupuesto_e_4'), 1, pruebas.id('valoracion_e'), null, 0),
  ('${E}', pruebas.id('presupuesto_e_5'), 1, pruebas.id('extraccion_e'), 48, 0);
insert into public.presupuesto_firmas (presupuesto_id, empresa_id, paciente_id, quien, nombre, png)
select pruebas.id(p), '${E}', pruebas.id(pa), 'paciente', 'Paciente de ejemplo (ficticia)', decode(pruebas.png(), 'base64')
from (values ('presupuesto_e_1', 'paciente_e_1'), ('presupuesto_e_2', 'paciente_e_2'), ('presupuesto_e_4', 'paciente_e_4'),
             ('presupuesto_e_5', 'paciente_e_4')) as f (p, pa);
update public.presupuestos set estado = 'aceptado', aceptado_en = now()
where id in (pruebas.id('presupuesto_e_1'), pruebas.id('presupuesto_e_2'), pruebas.id('presupuesto_e_4'), pruebas.id('presupuesto_e_5'));
update public.presupuestos set estado = 'cancelado', cancelado_en = now(), motivo_cancelacion = 'Lo pensó mejor (ejemplo)'
where id = pruebas.id('presupuesto_e_5');

insert into public.pagos (id, empresa_id, sucursal_id, paciente_id, presupuesto_id, monto, metodo, referencia, recibio, recibido_en) values
  (gen_random_uuid(), '${E}', pruebas.id('centro'), pruebas.id('paciente_e_1'), pruebas.id('presupuesto_e_1'), 500, 'efectivo', null,
   'Recepción de ejemplo (ficticia)', '2026-10-13 10:00-06'),
  (pruebas.id('pago_e_cancelado'), '${E}', pruebas.id('centro'), pruebas.id('paciente_e_1'), pruebas.id('presupuesto_e_1'), 200,
   'efectivo', null, 'Recepción de ejemplo (ficticia)', '2026-10-14 12:00-06'),
  (gen_random_uuid(), '${E}', pruebas.id('centro'), pruebas.id('paciente_e_1'), pruebas.id('presupuesto_e_1'), 300, 'tarjeta',
   'Aut. 654321 (ejemplo)', 'Recepción de ejemplo (ficticia)', '2026-10-15 17:00-06'),
  (gen_random_uuid(), '${E}', pruebas.id('norte'), pruebas.id('paciente_e_2'), pruebas.id('presupuesto_e_2'), 4000, 'transferencia',
   'SPEI (ejemplo)', 'Recepción de ejemplo (ficticia)', '2026-10-16 11:00-06'),
  (gen_random_uuid(), '${E}', pruebas.id('norte'), pruebas.id('paciente_e_3'), null, 100, 'efectivo', null,
   'Recepción de ejemplo (ficticia)', '2026-10-18 23:30-06'),
  (gen_random_uuid(), '${E}', pruebas.id('costa'), pruebas.id('paciente_e_4'), pruebas.id('presupuesto_e_4'), 250, 'efectivo', null,
   'Recepción de ejemplo (ficticia)', '2026-10-19 00:15-05');
update public.pagos set cancelado_en = '2026-10-14 13:00-06', cancelo = 'Recepción de ejemplo (ficticia)',
       motivo_cancelacion = 'Se cobró dos veces (ejemplo)'
where id = pruebas.id('pago_e_cancelado');
`;

// ── Lo esperado, con SQL propio sobre las tablas (como postgres: sin reglas por fila) ────────────────────────────────────
// $1 empresa · $2 lunes o desde · $3 semanas o hasta · $4 sucursal (nula: todas)

/** El lunes de la semana local de un instante, en la zona de la sucursal */
const lunesLocal = (instante: string, zona: string) =>
  `((${instante} at time zone ${zona})::date - (extract(isodow from ${instante} at time zone ${zona})::int - 1))`;

const ESPERADO_SEMANAS = `
with semanas as (
  select ($2::date - 7 * g)::date as semana from generate_series($3::int - 1, 0, -1) g
),
c as (
  select c.estado::text as estado, c.origen::text as origen, ${lunesLocal("lower(c.rango)", "s.zona_horaria")} as semana
  from public.citas c join public.sucursales s on s.id = c.sucursal_id
  where c.empresa_id = $1 and ($4::uuid is null or c.sucursal_id = $4::uuid)
),
primeras as (
  select distinct on (c.paciente_id) c.paciente_id, c.sucursal_id, ${lunesLocal("lower(c.rango)", "s.zona_horaria")} as semana
  from public.citas c join public.sucursales s on s.id = c.sucursal_id
  where c.empresa_id = $1 and c.estado <> 'cancelada'
  order by c.paciente_id, lower(c.rango), c.id
)
select w.semana::text as semana,
  (select count(*) from c where c.semana = w.semana and c.estado <> 'cancelada')::int as citas,
  (select count(*) from c where c.semana = w.semana and c.estado = 'atendida')::int as atendidas,
  (select count(*) from c where c.semana = w.semana and c.estado = 'no_llego')::int as no_llego,
  (select count(*) from c where c.semana = w.semana and c.estado = 'cancelada')::int as canceladas,
  (select count(*) from c where c.semana = w.semana and c.estado <> 'cancelada' and c.origen = 'whatsapp')::int as por_whatsapp,
  (select count(*) from c where c.semana = w.semana and c.estado <> 'cancelada' and c.origen = 'recepcion')::int as por_recepcion,
  (select count(*) from c where c.semana = w.semana and c.estado <> 'cancelada' and c.origen = 'doctor')::int as por_doctor,
  (select count(*) from primeras p where p.semana = w.semana and ($4::uuid is null or p.sucursal_id = $4::uuid))::int as pacientes_nuevos
from semanas w
order by w.semana`;

const ESPERADO_OCUPACION = `
with suc as (
  select s.id, s.zona_horaria from public.sucursales s where s.empresa_id = $1 and ($4::uuid is null or s.id = $4::uuid)
),
dias as (select d::date as fecha from generate_series($2::date, $3::date, interval '1 day') d),
vivas as (
  select c.doctor_id, c.sillon_id, (extract(epoch from upper(c.rango) - lower(c.rango)) / 60)::int as minutos
  from public.citas c join suc s on s.id = c.sucursal_id
  where c.estado in ('agendada', 'en_sillon', 'atendida')
    and (lower(c.rango) at time zone s.zona_horaria)::date between $2::date and $3::date
),
-- cada tramo abierto de un doctor, por día y sucursal: su semana si ese día no lo cerró ni él ni su sucursal, y lo abierto
tramos as (
  select h.doctor_id, h.sucursal_id, d.fecha, tsrange(d.fecha + h.abre, d.fecha + h.cierra) as tramo
  from public.horarios_doctor h join suc s on s.id = h.sucursal_id join dias d on extract(isodow from d.fecha) = h.dia
  where not exists (select 1 from public.dias_cerrados x
                    where x.sucursal_id = h.sucursal_id and (x.doctor_id is null or x.doctor_id = h.doctor_id)
                      and d.fecha between x.desde and x.hasta)
  union all
  select a.doctor_id, a.sucursal_id, a.fecha, tsrange(a.fecha + a.abre, a.fecha + a.cierra)
  from public.dias_abiertos a join suc s on s.id = a.sucursal_id
  where a.fecha between $2::date and $3::date
),
-- la unión de los tramos de cada día y sucursal: un traslape cuenta una vez
disponibles as (
  select u.doctor_id, sum(extract(epoch from upper(r) - lower(r)) / 60)::int as minutos
  from (select doctor_id, sucursal_id, fecha, range_agg(tramo) as m from tramos group by doctor_id, sucursal_id, fecha) u
  cross join lateral unnest(u.m) as r
  group by u.doctor_id
),
filas as (
  select 'doctor'::text as tipo, d.id::text as id, d.nombre, null::text as sucursal_id,
         coalesce((select sum(v.minutos) from vivas v where v.doctor_id = d.id), 0)::int as minutos_ocupados,
         coalesce((select x.minutos from disponibles x where x.doctor_id = d.id), 0)::int as minutos_disponibles
  from public.doctores d where d.empresa_id = $1
  union all
  select 'sillon', si.id::text, si.nombre, si.sucursal_id::text,
         coalesce((select sum(v.minutos) from vivas v where v.sillon_id = si.id), 0)::int, null::int
  from public.sillones si where si.empresa_id = $1
)
select * from filas where minutos_ocupados > 0 or minutos_disponibles > 0
order by tipo, id`;

const ESPERADO_DINERO = `
with vigentes as (
  select g.* from public.pagos g join public.sucursales s on s.id = g.sucursal_id
  where g.empresa_id = $1 and g.cancelado_en is null and ($4::uuid is null or g.sucursal_id = $4::uuid)
    and (g.recibido_en at time zone s.zona_horaria)::date between $2::date and $3::date
),
saldos as (
  select coalesce((select sum(pa.precio - pa.descuento) from public.partidas pa
                   join public.presupuestos pr on pr.id = pa.presupuesto_id
                   where pr.paciente_id = p.id and pr.estado = 'aceptado'), 0)
       - coalesce((select sum(g.monto) from public.pagos g where g.paciente_id = p.id and g.cancelado_en is null), 0) as saldo
  from public.pacientes p where p.empresa_id = $1
)
select (select coalesce(sum(monto), 0) from vigentes)::text as cobrado,
       (select count(*) from vigentes)::int as cobros,
       (select coalesce(sum(greatest(saldo, 0)), 0) from saldos)::text as por_cobrar`;

// ── Lo que contesta el tablero, como la dueña ────────────────────────────────────────────────────────────────────────────

const DEL_TABLERO_SEMANAS = `select semana::text as semana, citas, atendidas, no_llego, canceladas, por_whatsapp, por_recepcion,
  por_doctor, pacientes_nuevos from public.tablero_semanas($1, $2, $3, $4)`;
const DEL_TABLERO_OCUPACION = `select tipo, id::text as id, nombre, sucursal_id::text as sucursal_id, minutos_ocupados,
  minutos_disponibles from public.tablero_ocupacion($1, $2, $3, $4)`;
const DEL_TABLERO_DINERO = `select cobrado::text as cobrado, cobros, por_cobrar::text as por_cobrar
  from public.tablero_dinero($1, $2, $3, $4)`;

interface Semana {
  semana: string;
  citas: number;
  atendidas: number;
  no_llego: number;
  canceladas: number;
  por_whatsapp: number;
  por_recepcion: number;
  por_doctor: number;
  pacientes_nuevos: number;
}
interface Ocupacion {
  tipo: string;
  id: string;
  nombre: string;
  sucursal_id: string | null;
  minutos_ocupados: number;
  minutos_disponibles: number | null;
}
interface Dinero {
  cobrado: string;
  cobros: number;
  por_cobrar: string;
}

describe("las cifras del tablero del dueño cuadran contra SQL propio (F2.5)", () => {
  let db: PGlite;
  const id = async (nombre: string) => (await db.query<{ id: string }>("select pruebas.id($1)::text as id", [nombre])).rows[0]!.id;

  /** Una consulta como alguien de la app, con su token; la transacción se lleva su sesión */
  const como = <T>(usuario: string, sql: string, params: unknown[], aal = "aal2") =>
    db.transaction(async (tx) => {
      await tx.query("select pruebas.como(pruebas.id($1), $2)", [usuario, aal]);
      return (await tx.query<T>(sql, params)).rows;
    });
  const esperado = async <T>(sql: string, params: unknown[]) => (await db.query<T>(sql, params)).rows;
  /** El código de error de PostgreSQL con que truena una consulta (o «sin error») */
  const codigo = (p: Promise<unknown>) => p.then(() => "sin error", (e: { code?: string }) => e.code ?? String(e));
  const porId = <T extends Ocupacion>(filas: T[]) => [...filas].sort((a, b) => `${a.tipo} ${a.id}`.localeCompare(`${b.tipo} ${b.id}`));
  /**
   * Las cifras a mano valen para las dos fuentes: primero para el SQL de arriba (si no, lo esperado estaría mal) y luego
   * para el tablero, como la dueña
   */
  const FUENTES = ["el SQL propio", "el tablero"] as const;
  type Fuente = (typeof FUENTES)[number];
  const de = <T>(fuente: Fuente, usuario: string, esperadoSql: string, delTablero: string, params: unknown[]) =>
    fuente === "el SQL propio" ? esperado<T>(esperadoSql, params) : como<T>(usuario, delTablero, params);
  const enCentavos = (d: Dinero) => ({ cobrado: centavosDeLaBase(d.cobrado), cobros: d.cobros, por_cobrar: centavosDeLaBase(d.por_cobrar) });

  let sucursales: Record<"todas" | "centro" | "norte" | "costa", string | null>;

  beforeAll(async () => {
    db = await baseNueva();
    await db.exec(semilla({ lunes: "2026-10-12", ahora: "2026-10-19T12:00:00-06:00" }).sql);
    await db.exec("select pruebas.escenario(); select pruebas.dinero();");
    await db.exec(EXTRAS);
    sucursales = { todas: null, centro: await id("centro"), norte: await id("norte"), costa: await id("costa") };
  });
  afterAll(async () => {
    await db?.close();
  });

  it("las columnas y sus tipos son los del contrato", async () => {
    const tipos = async (sql: string) =>
      (await db.transaction(async (tx) => {
        await tx.query("select pruebas.como(pruebas.id('duena_ejemplo'))");
        return tx.query(sql, [E]);
      })).fields.map((f) => [f.name, f.dataTypeID]);
    // 23 integer · 25 text · 1082 date · 1700 numeric · 2950 uuid
    expect(await tipos("select * from public.tablero_semanas($1, '2026-10-19', 1) limit 0")).toEqual([
      ["semana", 1082], ["citas", 23], ["atendidas", 23], ["no_llego", 23], ["canceladas", 23],
      ["por_whatsapp", 23], ["por_recepcion", 23], ["por_doctor", 23], ["pacientes_nuevos", 23],
    ]);
    expect(await tipos("select * from public.tablero_ocupacion($1, '2026-10-12', '2026-10-18') limit 0")).toEqual([
      ["tipo", 25], ["id", 2950], ["nombre", 25], ["sucursal_id", 2950], ["minutos_ocupados", 23], ["minutos_disponibles", 23],
    ]);
    expect(await tipos("select * from public.tablero_dinero($1, '2026-10-12', '2026-10-18') limit 0")).toEqual([
      ["cobrado", 1700], ["cobros", 23], ["por_cobrar", 1700],
    ]);
  });

  describe("tablero_semanas", () => {
    it("cada columna de cada semana cuadra, con todas las sucursales y con cada una", async () => {
      for (const [lunes, semanas] of [["2026-10-19", 8], ["2026-10-26", 3], ["2026-10-12", 1], ["2026-10-19", 1], ["2026-10-26", 1]] as const) {
        for (const [nombre, sucursal] of Object.entries(sucursales)) {
          const params = [E, lunes, semanas, sucursal];
          const deLaFuncion = await como<Semana>("duena_ejemplo", DEL_TABLERO_SEMANAS, params);
          expect(deLaFuncion, `${lunes}, ${semanas} semanas, ${nombre}`).toEqual(await esperado<Semana>(ESPERADO_SEMANAS, params));
        }
      }
    });

    it("lo esperado no está vacío, y los bordes caen donde deben", async () => {
      const todas = await esperado<Semana>(ESPERADO_SEMANAS, [E, "2026-10-19", 8, null]);
      expect(todas.map((s) => s.semana)).toEqual(
        ["2026-08-31", "2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19"],
      );
      for (const s of todas.slice(-2)) {
        expect(s.citas, s.semana).toBeGreaterThan(50);
        expect(Math.min(s.atendidas, s.canceladas, s.por_whatsapp, s.por_recepcion, s.por_doctor, s.pacientes_nuevos), s.semana).toBeGreaterThan(0);
      }
      // nadie tenía cita antes del 12: cada paciente con una cita viva es nuevo una sola vez
      const conCita = (await db.query<{ n: number }>(
        `select count(distinct paciente_id)::int as n from public.citas where empresa_id = $1 and estado <> 'cancelada'`, [E],
      )).rows[0]!.n;
      expect(todas.reduce((n, s) => n + s.pacientes_nuevos, 0)).toBe(conCita);

      // Costa: su cita del lunes 00:15 de Cancún es de la semana del 19, aunque en la Ciudad de México todavía sea domingo
      for (const fuente of FUENTES) {
        expect(await de<Semana>(fuente, "duena_ejemplo", ESPERADO_SEMANAS, DEL_TABLERO_SEMANAS, [E, "2026-10-19", 2, sucursales.costa]), fuente).toEqual([
        { semana: "2026-10-12", citas: 0, atendidas: 0, no_llego: 0, canceladas: 0, por_whatsapp: 0, por_recepcion: 0, por_doctor: 0, pacientes_nuevos: 0 },
        { semana: "2026-10-19", citas: 1, atendidas: 1, no_llego: 0, canceladas: 0, por_whatsapp: 1, por_recepcion: 0, por_doctor: 0, pacientes_nuevos: 1 },
        ]);
      }
    });

    it("una semana sin nada viene en ceros, y siempre con p_semanas filas", async () => {
      const vacia = await como<Semana>("duena_ejemplo", DEL_TABLERO_SEMANAS, [E, "2025-01-06", 8, null]);
      expect(vacia).toHaveLength(8);
      expect(vacia[0]!.semana).toBe("2024-11-18");
      expect(vacia[7]!.semana).toBe("2025-01-06");
      for (const s of vacia) {
        expect({ ...s, semana: "" }).toEqual({ semana: "", citas: 0, atendidas: 0, no_llego: 0, canceladas: 0, por_whatsapp: 0,
          por_recepcion: 0, por_doctor: 0, pacientes_nuevos: 0 });
      }
      expect(await como("duena_ejemplo", DEL_TABLERO_SEMANAS, [E, "2026-10-19", 1, null])).toHaveLength(1);
      expect(await como("duena_ejemplo", DEL_TABLERO_SEMANAS, [E, "2026-10-19", 53, null])).toHaveLength(53);
      expect(await como("duena_ejemplo", "select * from public.tablero_semanas($1, '2026-10-19')", [E]), "por omisión, 8").toHaveLength(8);
    });
  });

  describe("tablero_ocupacion", () => {
    it("cada doctor y cada sillón cuadran, con todas las sucursales y con cada una", async () => {
      const rangos = [["2026-10-12", "2026-10-18"], ["2026-10-19", "2026-10-25"], ["2026-10-12", "2026-10-25"], ["2026-10-14", "2026-10-14"]];
      for (const [desde, hasta] of rangos) {
        for (const [nombre, sucursal] of Object.entries(sucursales)) {
          const params = [E, desde, hasta, sucursal];
          const deLaFuncion = await como<Ocupacion>("duena_ejemplo", DEL_TABLERO_OCUPACION, params);
          expect(porId(deLaFuncion), `${desde} a ${hasta}, ${nombre}`).toEqual(porId(await esperado<Ocupacion>(ESPERADO_OCUPACION, params)));
        }
      }
    });

    it.each(FUENTES)("lo cerrado, lo abierto y los traslapes, a mano: %s", async (fuente) => {
      const disponibles = async (desde: string, hasta: string) =>
        Object.fromEntries((await de<Ocupacion>(fuente, "duena_ejemplo", ESPERADO_OCUPACION, DEL_TABLERO_OCUPACION, [E, desde, hasta, null]))
          .filter((f) => f.tipo === "doctor").map((f) => [f.nombre.split(" ")[1], f.minutos_disponibles]));
      // el 14 Centro cerró: Ruiz solo su apertura de 10 a 11; Ferrer y Solís atienden en Norte; Costa no tiene nada ese día
      expect(await disponibles("2026-10-14", "2026-10-14")).toMatchObject({ Elena: 60, Paula: 360, Andrés: 480 });
      expect(await disponibles("2026-10-14", "2026-10-14")).not.toHaveProperty("Marina");
      // Ibarra el 12: de 11 a 19 y de 18 a 20 son de 11 a 20
      expect(await disponibles("2026-10-12", "2026-10-12")).toMatchObject({ Tomás: 540 });
      // Ferrer el 13: de 10 a 18 en Centro y de 16 a 17 en Norte, cada sucursal aparte
      expect(await disponibles("2026-10-13", "2026-10-13")).toMatchObject({ Paula: 540 });
      // Solís cerró el 16 y el 17; Ruiz abre el sábado 17 de 9 a 12
      expect(await disponibles("2026-10-16", "2026-10-17")).toMatchObject({ Andrés: 0, Elena: 360 + 180 });
    });

    it.each(FUENTES)("la cita que cruza la medianoche cuenta completa en el día que empieza; la cancelada y la de no llegó no ocupan: %s", async (fuente) => {
      // (y el domingo la Dra. Costa abre de 9 a 11: isodow 7)
      const ocupacion = async (desde: string, hasta: string, sucursal: string | null) =>
        porId(await de<Ocupacion>(fuente, "duena_ejemplo", ESPERADO_OCUPACION, DEL_TABLERO_OCUPACION, [E, desde, hasta, sucursal]));
      // el domingo 18 solo está la de medianoche (60 minutos, de Ruiz en el Sillón 1 de Centro): la cancelada de Ibarra y la
      // de no llegó de Ferrer no hacen salir a nadie, y la de Costa ya es del lunes 19 en Cancún
      expect(await ocupacion("2026-10-18", "2026-10-18", null)).toEqual(porId([
        { tipo: "doctor", id: await id("ruiz"), nombre: "Dra. Elena Ruiz Campos", sucursal_id: null, minutos_ocupados: 60, minutos_disponibles: 0 },
        { tipo: "doctor", id: await id("dra_costa"), nombre: "Dra. Marina Costa Pérez (ficticia)", sucursal_id: null, minutos_ocupados: 0, minutos_disponibles: 120 },
        { tipo: "sillon", id: await id("sillon_centro_1"), nombre: "Sillón 1", sucursal_id: sucursales.centro, minutos_ocupados: 60, minutos_disponibles: null },
      ]));
      expect(await ocupacion("2026-10-19", "2026-10-19", sucursales.costa)).toEqual(porId([
        { tipo: "doctor", id: await id("dra_costa"), nombre: "Dra. Marina Costa Pérez (ficticia)", sucursal_id: null, minutos_ocupados: 30, minutos_disponibles: 240 },
        { tipo: "sillon", id: await id("sillon_costa"), nombre: "Sillón 1", sucursal_id: sucursales.costa, minutos_ocupados: 30, minutos_disponibles: null },
      ]));
    });
  });

  it.each(FUENTES)("en el sillón también ocupa, la cita sin sillón solo al doctor, y lo archivado cuenta: %s", async (fuente) => {
    const ocupacion = async (desde: string, hasta: string) =>
      porId(await de<Ocupacion>(fuente, "duena_ejemplo", ESPERADO_OCUPACION, DEL_TABLERO_OCUPACION, [E, desde, hasta, sucursales.centro]));
    // el sábado 17 en Centro solo está la Dra. Ruiz: 45 en el sillón 2 y 30 sin sillón, contra su apertura de 9 a 12
    expect(await ocupacion("2026-10-17", "2026-10-17")).toEqual(porId([
      { tipo: "doctor", id: await id("ruiz"), nombre: "Dra. Elena Ruiz Campos", sucursal_id: null, minutos_ocupados: 75, minutos_disponibles: 180 },
      { tipo: "sillon", id: await id("sillon_centro_2"), nombre: "Sillón 2", sucursal_id: sucursales.centro, minutos_ocupados: 45, minutos_disponibles: null },
    ]));
    // el doctor que se fue y el sillón archivado, con su cita del martes 13 a las 8
    const martes = await ocupacion("2026-10-13", "2026-10-13");
    expect(martes).toContainEqual({ tipo: "doctor", id: await id("dr_retirado"), nombre: "Dr. Ramón Retirado Soto (ficticio)", sucursal_id: null,
      minutos_ocupados: 30, minutos_disponibles: 60 });
    expect(martes.find((f) => f.tipo === "sillon" && f.nombre === "Sillón 3")?.minutos_ocupados).toBeGreaterThanOrEqual(30);
  });

  describe("tablero_dinero", () => {
    it("lo cobrado, cuántos y lo que falta cuadran, con todas las sucursales y con cada una", async () => {
      const rangos = [["2026-10-12", "2026-10-18"], ["2026-10-19", "2026-10-25"], ["2000-01-01", "2100-12-31"], ["2026-10-14", "2026-10-14"]];
      for (const [desde, hasta] of rangos) {
        for (const [nombre, sucursal] of Object.entries(sucursales)) {
          const params = [E, desde, hasta, sucursal];
          const deLaFuncion = await como<Dinero>("duena_ejemplo", DEL_TABLERO_DINERO, params);
          expect(deLaFuncion, `${desde} a ${hasta}, ${nombre}`).toHaveLength(1);
          expect(enCentavos(deLaFuncion[0]!), `${desde} a ${hasta}, ${nombre}`).toEqual(
            enCentavos((await esperado<Dinero>(ESPERADO_DINERO, params))[0]!),
          );
        }
      }
    });

    it.each(FUENTES)("a mano, el cobro cancelado no cuenta, la fecha es la de la sucursal y el saldo a favor no resta: %s", async (fuente) => {
      const dinero = async (desde: string, hasta: string, sucursal: string | null, usuario = "duena_ejemplo", empresa = E) =>
        enCentavos((await de<Dinero>(fuente, usuario, ESPERADO_DINERO, DEL_TABLERO_DINERO, [empresa, desde, hasta, sucursal]))[0]!);
      // 500 + 300 + 4,000 + el anticipo de 100 del domingo 23:30; el de 200 se canceló y el de Costa ya es lunes en Cancún
      expect(await dinero("2026-10-12", "2026-10-18", null)).toEqual({ cobrado: 490_000, cobros: 4, por_cobrar: 65_000 });
      expect(await dinero("2026-10-14", "2026-10-14", sucursales.centro)).toEqual({ cobrado: 0, cobros: 0, por_cobrar: 65_000 });
      expect(await dinero("2026-10-19", "2026-10-25", sucursales.costa)).toEqual({ cobrado: 25_000, cobros: 1, por_cobrar: 65_000 });
      // y la otra empresa no se cuela: el escenario cobró 1,150 (hoy) y le deben 400
      const a = await id("empresa_a");
      expect(await dinero("2000-01-01", "2100-12-31", null, "duena_a", a)).toEqual({ cobrado: 115_000, cobros: 4, por_cobrar: 40_000 });
      expect(await dinero("2000-01-01", "2100-12-31", await id("a_norte"), "duena_a", a)).toEqual({ cobrado: 15_000, cobros: 1, por_cobrar: 40_000 });
    });
  });

  describe("quién lo ve", () => {
    const llamadas = [
      "select * from public.tablero_semanas($1, '2026-10-19', 8, $2)",
      "select * from public.tablero_ocupacion($1, '2026-10-12', '2026-10-18', $2)",
      "select * from public.tablero_dinero($1, '2026-10-12', '2026-10-18', $2)",
    ];

    it("solo la dueña de esa empresa, con la sesión completa: los demás reciben 42501", async () => {
      const a = await id("empresa_a");
      const casos: [string, string, string, string | null, string?][] = [
        ["recepción", "recepcion_a_norte", a, null],
        ["un doctor", "doctor_a_centro", a, null],
        ["la doctora que rota", "doctora_a_rota", a, null],
        ["el asistente de WhatsApp", "asistente_a_centro", a, null],
        ["la recepcionista dada de baja", "baja_a", a, null],
        ["la dueña sin el segundo factor", "duena_a", a, null, "aal1"],
        ["la dueña de otra empresa", "duena_a", E, null],
        ["el dueño de B en A", "dueno_b", a, null],
        ["una sucursal de otra empresa", "duena_ejemplo", E, await id("a_centro")],
      ];
      for (const sql of llamadas) {
        expect(await codigo(como("duena_ejemplo", sql, [E, null])), `la dueña: ${sql}`).toBe("sin error");
        expect(await codigo(como("duena_a", sql, [a, null])), `la dueña de A: ${sql}`).toBe("sin error");
        for (const [quien, usuario, empresa, sucursal, aal] of casos) {
          expect(await codigo(como(usuario, sql, [empresa, sucursal], aal)), `${quien}: ${sql}`).toBe("42501");
        }
      }
    });

    it("lo que no es un rango que sirva: 22023", async () => {
      const malas = [
        "select * from public.tablero_semanas($1, '2026-10-20', 8)", // martes
        "select * from public.tablero_semanas($1, '2026-10-19', 0)",
        "select * from public.tablero_semanas($1, '2026-10-19', 54)",
        "select * from public.tablero_ocupacion($1, '2026-10-19', '2026-10-18')",
        "select * from public.tablero_dinero($1, '2026-10-19', '2026-10-18')",
      ];
      for (const sql of malas) expect(await codigo(como("duena_ejemplo", sql, [E])), sql).toBe("22023");
    });
  });
});
