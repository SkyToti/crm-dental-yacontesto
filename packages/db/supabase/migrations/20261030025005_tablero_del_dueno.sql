-- El tablero del dueño (F2.5, docs/PLAN-FASE-2.md).
--
-- Tres funciones que solo leen, y que cuentan en la base con los permisos de quien llama: las mismas reglas por fila que
-- ya ve el dueño en la agenda, los pacientes y el dinero. Solo el dueño de la empresa, con su sesión completa: a cualquier
-- otro puesto, o a una sucursal que no es de esa empresa, 42501. Sin p_sucursal, todas las de la empresa.
--
-- 1. Por semana (tablero_semanas): las citas sin las canceladas, las atendidas, las inasistencias, las canceladas, cuántas
--    entraron por WhatsApp, por recepción y por el doctor (lo que vale la recepcionista), y los pacientes nuevos. La semana
--    va de lunes a domingo en la zona de la sucursal de cada cita: la del domingo a las 23:30 es de ese domingo, aunque en
--    UTC ya sea lunes. Paciente nuevo es el que tiene en esa semana su primera cita no cancelada de toda la empresa (si
--    empatan, la de menor id), no el que se registró: una importación de 500 pacientes no es una semana de 500 nuevos.
-- 2. La ocupación (tablero_ocupacion): los minutos de las citas vivas (agendada, en el sillón, atendida) cuyo inicio cae en
--    el rango, por doctor y por sillón; la del doctor contra los minutos que abre, día por día, con la regla de
--    privado.en_horario: su horario de la semana si ni él ni su sucursal cerraron ese día, más sus días abiertos, sin
--    contar dos veces lo que se empalma. El sillón no tiene horario propio: sus minutos disponibles van nulos.
-- 3. El dinero (tablero_dinero): lo cobrado en el rango, sin los cobros cancelados, y lo que falta por cobrar hoy, que es
--    del paciente y no de la sucursal: la suma de los saldos de cada paciente cuando debe (como saldo_del_paciente). El
--    saldo a favor de uno no resta lo que debe otro.
--
-- Los días del rango y la fecha de cada cobro, en la zona de su sucursal.

create function privado.revisar_tablero(p_empresa uuid, p_sucursal uuid) returns void
  language plpgsql stable security invoker set search_path = ''
as $$
begin
  if p_empresa is null or p_empresa not in (select privado.empresas_como('{dueno}')) then
    raise exception 'el tablero es del dueño de la clínica' using errcode = '42501';
  end if;
  if p_sucursal is not null
     and not exists (select 1 from public.sucursales s where s.id = p_sucursal and s.empresa_id = p_empresa) then
    raise exception 'esa sucursal no es de tu clínica' using errcode = '42501';
  end if;
end
$$;

create function privado.revisar_rango(p_desde date, p_hasta date) returns void
  language plpgsql immutable security invoker set search_path = ''
as $$
begin
  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'el rango va de la fecha menor a la mayor' using errcode = '22023';
  end if;
end
$$;

create function public.tablero_semanas(p_empresa uuid, p_lunes date, p_semanas integer default 8, p_sucursal uuid default null)
returns table (semana date, citas integer, atendidas integer, no_llego integer, canceladas integer,
               por_whatsapp integer, por_recepcion integer, por_doctor integer, pacientes_nuevos integer)
  language plpgsql stable security invoker set search_path = ''
as $$
#variable_conflict use_column
begin
  perform privado.revisar_tablero(p_empresa, p_sucursal);
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'la semana empieza en lunes' using errcode = '22023';
  end if;
  if p_semanas is null or p_semanas not between 1 and 53 then
    raise exception 'se piden de 1 a 53 semanas' using errcode = '22023';
  end if;
  return query
  with semanas as (
    select (p_lunes - 7 * g)::date as lunes from generate_series(0, p_semanas - 1) g
  ),
  todas as (
    select c.id, c.paciente_id, c.sucursal_id, c.estado, c.origen, lower(c.rango) as inicio,
           date_trunc('week', lower(c.rango) at time zone s.zona_horaria)::date as lunes
    from public.citas c
    join public.sucursales s on s.id = c.sucursal_id
    where c.empresa_id = p_empresa
  ),
  cuentas as (
    select t.lunes,
           count(*) filter (where t.estado <> 'cancelada') as citas,
           count(*) filter (where t.estado = 'atendida') as atendidas,
           count(*) filter (where t.estado = 'no_llego') as no_llego,
           count(*) filter (where t.estado = 'cancelada') as canceladas,
           count(*) filter (where t.estado <> 'cancelada' and t.origen = 'whatsapp') as por_whatsapp,
           count(*) filter (where t.estado <> 'cancelada' and t.origen = 'recepcion') as por_recepcion,
           count(*) filter (where t.estado <> 'cancelada' and t.origen = 'doctor') as por_doctor
    from todas t
    where p_sucursal is null or t.sucursal_id = p_sucursal
    group by t.lunes
  ),
  primeras as (
    select distinct on (t.paciente_id) t.paciente_id, t.sucursal_id, t.lunes
    from todas t
    where t.estado <> 'cancelada'
    order by t.paciente_id, t.inicio, t.id
  ),
  nuevos as (
    select p.lunes, count(*) as pacientes_nuevos
    from primeras p
    where p_sucursal is null or p.sucursal_id = p_sucursal
    group by p.lunes
  )
  select w.lunes,
         coalesce(k.citas, 0)::integer, coalesce(k.atendidas, 0)::integer, coalesce(k.no_llego, 0)::integer,
         coalesce(k.canceladas, 0)::integer, coalesce(k.por_whatsapp, 0)::integer,
         coalesce(k.por_recepcion, 0)::integer, coalesce(k.por_doctor, 0)::integer,
         coalesce(n.pacientes_nuevos, 0)::integer
  from semanas w
  left join cuentas k on k.lunes = w.lunes
  left join nuevos n on n.lunes = w.lunes
  order by w.lunes;
end
$$;

create function public.tablero_ocupacion(p_empresa uuid, p_desde date, p_hasta date, p_sucursal uuid default null)
returns table (tipo text, id uuid, nombre text, sucursal_id uuid, minutos_ocupados integer, minutos_disponibles integer)
  language plpgsql stable security invoker set search_path = ''
as $$
#variable_conflict use_column
begin
  perform privado.revisar_tablero(p_empresa, p_sucursal);
  perform privado.revisar_rango(p_desde, p_hasta);
  return query
  with vivas as (
    select c.doctor_id, c.sillon_id, c.sucursal_id,
           extract(epoch from upper(c.rango) - lower(c.rango)) / 60 as minutos
    from public.citas c
    join public.sucursales s on s.id = c.sucursal_id
    where c.empresa_id = p_empresa
      and c.estado in ('agendada', 'en_sillon', 'atendida')
      and (p_sucursal is null or c.sucursal_id = p_sucursal)
      and (lower(c.rango) at time zone s.zona_horaria)::date between p_desde and p_hasta
  ),
  dias as (
    -- con timestamp sin zona: los días de calendario no dependen de la zona de la sesión
    select d::date as dia from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') d
  ),
  -- Lo que abre cada doctor, día por día y sucursal por sucursal, como tramos de reloj de ese día
  tramos as (
    select h.doctor_id, h.sucursal_id, d.dia, tsrange(d.dia + h.abre, d.dia + h.cierra) as tramo
    from public.horarios_doctor h
    join dias d on extract(isodow from d.dia) = h.dia
    where h.empresa_id = p_empresa
      and (p_sucursal is null or h.sucursal_id = p_sucursal)
      and not exists (
        select 1 from public.dias_cerrados x
        where x.sucursal_id = h.sucursal_id and (x.doctor_id is null or x.doctor_id = h.doctor_id)
          and d.dia between x.desde and x.hasta)
    union all
    select a.doctor_id, a.sucursal_id, a.fecha, tsrange(a.fecha + a.abre, a.fecha + a.cierra)
    from public.dias_abiertos a
    where a.empresa_id = p_empresa
      and (p_sucursal is null or a.sucursal_id = p_sucursal)
      and a.fecha between p_desde and p_hasta
  ),
  abiertos as (
    select u.doctor_id, sum(extract(epoch from upper(r) - lower(r)) / 60) as minutos
    from (select t.doctor_id, range_agg(t.tramo) as union_del_dia
          from tramos t group by t.doctor_id, t.sucursal_id, t.dia) u
    cross join lateral unnest(u.union_del_dia) r
    group by u.doctor_id
  ),
  por_doctor as (
    select v.doctor_id, sum(v.minutos) as minutos from vivas v group by v.doctor_id
  ),
  por_sillon as (
    select v.sillon_id, sum(v.minutos) as minutos from vivas v where v.sillon_id is not null group by v.sillon_id
  )
  select 'doctor'::text, d.id, d.nombre, null::uuid,
         coalesce(o.minutos, 0)::integer, coalesce(a.minutos, 0)::integer
  from public.doctores d
  left join por_doctor o on o.doctor_id = d.id
  left join abiertos a on a.doctor_id = d.id
  where d.empresa_id = p_empresa and (coalesce(o.minutos, 0) > 0 or coalesce(a.minutos, 0) > 0)
  union all
  select 'sillon'::text, s.id, s.nombre, s.sucursal_id, o.minutos::integer, null::integer
  from public.sillones s
  join por_sillon o on o.sillon_id = s.id
  where s.empresa_id = p_empresa and o.minutos > 0
  -- los doctores primero, por nombre; luego los sillones, por nombre y, si dos sucursales tienen uno que se llama igual,
  -- por el id de la sucursal: siempre el mismo orden, pero no el alfabético de las sucursales (eso lo ordena la pantalla)
  order by 1, 3, 4 nulls first, 2;
end
$$;

create function public.tablero_dinero(p_empresa uuid, p_desde date, p_hasta date, p_sucursal uuid default null)
returns table (cobrado numeric, cobros integer, por_cobrar numeric)
  language plpgsql stable security invoker set search_path = ''
as $$
#variable_conflict use_column
declare
  v_cobrado numeric;
  v_cobros integer;
  v_por_cobrar numeric;
begin
  perform privado.revisar_tablero(p_empresa, p_sucursal);
  perform privado.revisar_rango(p_desde, p_hasta);
  select coalesce(sum(g.monto), 0), count(*)::integer into v_cobrado, v_cobros
  from public.pagos g
  join public.sucursales s on s.id = g.sucursal_id
  where g.empresa_id = p_empresa and g.cancelado_en is null
    and (p_sucursal is null or g.sucursal_id = p_sucursal)
    and (g.recibido_en at time zone s.zona_horaria)::date between p_desde and p_hasta;
  select coalesce(sum(greatest(coalesce(a.aceptado, 0) - coalesce(p.pagado, 0), 0)), 0) into v_por_cobrar
  from public.pacientes pa
  left join (select pr.paciente_id, sum(x.precio - x.descuento) as aceptado
             from public.presupuestos pr join public.partidas x on x.presupuesto_id = pr.id
             where pr.empresa_id = p_empresa and pr.estado = 'aceptado'
             group by pr.paciente_id) a on a.paciente_id = pa.id
  left join (select g.paciente_id, sum(g.monto) as pagado
             from public.pagos g
             where g.empresa_id = p_empresa and g.cancelado_en is null
             group by g.paciente_id) p on p.paciente_id = pa.id
  where pa.empresa_id = p_empresa;
  return query select v_cobrado, v_cobros, v_por_cobrar;
end
$$;

grant execute on function
  privado.revisar_tablero(uuid, uuid), privado.revisar_rango(date, date),
  public.tablero_semanas(uuid, date, integer, uuid), public.tablero_ocupacion(uuid, date, date, uuid),
  public.tablero_dinero(uuid, date, date, uuid)
  to authenticated;
