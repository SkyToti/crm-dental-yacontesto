-- La agenda de verdad (subfase 1.4, docs/PLAN-FASE-1.md; docs/decisiones/0008).
--
-- 1. El inicio de cada cita, como columna con su índice. Con las reglas por fila, PostgreSQL no deja que un filtro con
--    «&&» entre al índice (range_overlaps no es leakproof), y la consulta del día recorría la tabla entera: medido en la
--    nube el 8-oct-2026 con 14,551 citas, unos 6 ms que crecen con la historia; con «inicio», menos de 1 ms. El índice
--    de rangos (citas_sucursal_rango_idx) ya no lo usa ninguna consulta con sesión: se quita. Ninguna cita dura más de
--    12 h (su restricción), así que «las citas de un día» son las que empiezan entre 12 h antes del día y su fin.
-- 2. Un paciente no está en dos citas vivas a la vez (decisión de Diego, 8-oct): la tercera restricción de exclusión.
-- 3. La versión de cada cita, que sube la base en cada cambio: con una vieja, las funciones contestan «cambio» en vez de
--    pisar lo que hizo otra pantalla. Así «Deshacer» no deshace lo de otra persona.
-- 4. Lo abierto de cada doctor (privado.en_horario). El asistente de WhatsApp nunca agenda ni mueve fuera de horario: lo
--    impide su regla por fila. El personal sí, marcándolo (decisión de Diego, 8-oct): urgencias, un doctor que se queda.
-- 5. Agendar, mover y cambiar de estado, con los permisos de quien llama (SECURITY INVOKER): deciden las reglas por fila
--    y la sesión completa. Si chocan no truenan: contestan con qué chocó y la cita, si quien llama la puede ver.
-- 6. Las citas viajan en vivo (Realtime), y cada pantalla recibe solo lo que sus reglas por fila le dejan ver.

-- ── 1. El inicio, con su índice ──────────────────────────────────────────────────────────────────────

alter table public.citas add column inicio timestamptz generated always as (lower(rango)) stored;
comment on column public.citas.inicio is
  'lower(rango), para filtrar la agenda por el índice: con las reglas por fila, «&&» no entra al índice (no es leakproof).';
create index citas_sucursal_inicio_idx on public.citas (sucursal_id, inicio);
drop index public.citas_sucursal_rango_idx;

-- ── 2. Un paciente no está en dos citas a la vez ─────────────────────────────────────────────────────

alter table public.citas add constraint citas_sin_choque_de_paciente exclude using gist (paciente_id with =, rango with &&)
  where (estado in ('agendada', 'en_sillon', 'atendida'));

-- ── 3. La versión ────────────────────────────────────────────────────────────────────────────────────

alter table public.citas add column version integer not null default 1;
comment on column public.citas.version is
  'Sube en cada cambio (la pone privado.sellar_cita). Las funciones de la agenda la piden: con una vieja, contestan «cambio».';

-- Como antes (el origen y el autor los pone la base), y además la versión: nace en 1 y sube solo si algo cambió.
-- CREATE OR REPLACE conserva la función y su disparador.
create or replace function privado.sellar_cita() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  v_usuario uuid;
begin
  if tg_op = 'INSERT' then
    v_usuario := (select auth.uid());
    if v_usuario is not null then
      new.creada_por := v_usuario;
      new.origen := case privado.puesto_en(new.empresa_id)
        when 'asistente' then 'whatsapp'::public.origen_cita
        when 'doctor' then 'doctor'::public.origen_cita
        else 'recepcion'::public.origen_cita
      end;
    end if;
    new.version := 1;
  else
    new.origen := old.origen;
    new.creada_por := old.creada_por;
    new.creada_en := old.creada_en;
    new.version := old.version
      + case when (new.sucursal_id, new.doctor_id, new.sillon_id, new.paciente_id, new.servicio_id, new.rango, new.estado)
                  is distinct from
                  (old.sucursal_id, old.doctor_id, old.sillon_id, old.paciente_id, old.servicio_id, old.rango, old.estado)
             then 1 else 0 end;
  end if;
  return new;
end
$$;

-- ── 4. Lo abierto de cada doctor ─────────────────────────────────────────────────────────────────────

-- ¿La cita cae entera dentro de un horario del doctor en esa sucursal, ese día de la semana? Todo en la hora de la
-- sucursal: sus horarios son locales. Con los permisos de quien llama: la usan la regla por fila del asistente y las
-- funciones de la agenda. La pantalla usa la misma regla (@crm/dominio/agenda); pruebas/agenda.test.ts las compara.
create function privado.en_horario(p_doctor uuid, p_sucursal uuid, p_rango tstzrange) returns boolean
  language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1
    from public.sucursales s
    cross join lateral (select lower(p_rango) at time zone s.zona_horaria as desde,
                               upper(p_rango) at time zone s.zona_horaria as hasta) l
    join public.horarios_doctor h
      on h.sucursal_id = s.id and h.doctor_id = p_doctor and h.dia = extract(isodow from l.desde)
    where s.id = p_sucursal
      and l.desde >= l.desde::date + h.abre
      and l.hasta <= l.desde::date + h.cierra
  )
$$;
grant execute on function privado.en_horario(uuid, uuid, tstzrange) to authenticated;

-- La regla por fila del asistente: además de solo «agendada» (y cancelar), solo dentro del horario del doctor. La del
-- personal no cambia: puede agendar fuera de horario si lo marca (lo revisan las funciones de abajo).
alter policy "agendan en sus sucursales" on public.citas
  with check (
    sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion}'))
    or (sucursal_id in (select privado.sucursales_como('{asistente}')) and estado = 'agendada'
        and privado.en_horario(doctor_id, sucursal_id, rango))
  );
alter policy "mueven y cambian de estado las de sus sucursales" on public.citas
  with check (
    sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion}'))
    or (sucursal_id in (select privado.sucursales_como('{asistente}'))
        and (estado = 'cancelada' or (estado = 'agendada' and privado.en_horario(doctor_id, sucursal_id, rango))))
  );

-- ── 5. Agendar, mover y cambiar de estado ────────────────────────────────────────────────────────────

-- Con qué cita viva chocó un cambio, según la restricción que lo detuvo: la primera que se empalma por ese lado (el
-- doctor, el sillón o el paciente). Con los permisos de quien llama: si no la puede ver (es de una sucursal que no es
-- suya), el id queda vacío, pero se sabe con qué chocó.
create function privado.con_que_choca(
  p_restriccion text, p_cita uuid, p_doctor uuid, p_sillon uuid, p_paciente uuid, p_rango tstzrange
) returns table (por text, cita_id uuid)
  language sql stable security invoker set search_path = ''
as $$
  with lado as (
    select case p_restriccion
      when 'citas_sin_choque_de_doctor' then 'doctor'
      when 'citas_sin_choque_de_sillon' then 'sillon'
      when 'citas_sin_choque_de_paciente' then 'paciente'
    end as por
  )
  select lado.por, (
    select c.id
    from public.citas c
    where c.estado in ('agendada', 'en_sillon', 'atendida') and c.rango && p_rango and c.id is distinct from p_cita
      and case lado.por
        when 'doctor' then c.doctor_id = p_doctor
        when 'sillon' then c.sillon_id = p_sillon
        else c.paciente_id = p_paciente
      end
    order by c.inicio, c.id
    limit 1)
  from lado
$$;
grant execute on function privado.con_que_choca(text, uuid, uuid, uuid, uuid, tstzrange) to authenticated;

-- Agenda una cita. Con los permisos de quien llama: las reglas por fila deciden si puede, y la base pone el origen, el
-- autor y la versión. Contesta un renglón:
--   listo             entró (cita_id, versión 1)
--   fuera_de_horario  el doctor no atiende ahí a esa hora; no se guardó. El personal puede marcar p_fuera_de_horario
--   choque            se empalma con otra cita viva del doctor, del sillón o del paciente; no se guardó. choque_por
--                     dice con qué, y choque_id cuál, si quien llama la ve
-- Si quien llama no puede agendar en esa sucursal, truena con 42501.
create function public.agendar_cita(
  p_sucursal uuid, p_doctor uuid, p_sillon uuid, p_paciente uuid, p_servicio uuid,
  p_inicio timestamptz, p_fin timestamptz, p_fuera_de_horario boolean default false
) returns table (resultado text, cita_id uuid, version integer, choque_por text, choque_id uuid)
  language plpgsql security invoker set search_path = ''
as $$
declare
  v_empresa uuid;
  v_rango tstzrange := tstzrange(p_inicio, p_fin);
  v_id uuid;
  v_restriccion text;
begin
  -- Primero, que trabaje ahí: si no, ni siquiera ve sus horarios, y contestaría «fuera de horario»
  select s.empresa_id into v_empresa from public.sucursales s
  where s.id = p_sucursal and s.id in (select privado.sucursales_como('{dueno,doctor,recepcion,asistente}'));
  if v_empresa is null then
    raise exception 'no agendas en esa sucursal' using errcode = '42501';
  end if;
  if not coalesce(p_fuera_de_horario, false) and not privado.en_horario(p_doctor, p_sucursal, v_rango) then
    return query select 'fuera_de_horario'::text, null::uuid, null::integer, null::text, null::uuid;
    return;
  end if;
  begin
    insert into public.citas as c (empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, servicio_id, rango)
    values (v_empresa, p_sucursal, p_doctor, p_sillon, p_paciente, p_servicio, v_rango)
    returning c.id into v_id;
  exception when exclusion_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    return query select 'choque'::text, null::uuid, null::integer, x.por, x.cita_id
      from privado.con_que_choca(v_restriccion, null, p_doctor, p_sillon, p_paciente, v_rango) x;
    return;
  end;
  return query select 'listo'::text, v_id, 1, null::text, null::uuid;
end
$$;

-- Mueve una cita: la hora, el doctor y el sillón (la sucursal no cambia). p_version es la que vio la pantalla: si otra
-- persona la cambió después, contesta «cambio» con la versión de ahora y no la toca. Lo demás, como agendar_cita. Si la
-- cita no existe, no la ve o no la puede cambiar (el asistente, una que ya está en el sillón), truena con 42501.
create function public.mover_cita(
  p_cita uuid, p_version integer, p_doctor uuid, p_sillon uuid, p_inicio timestamptz, p_fin timestamptz,
  p_fuera_de_horario boolean default false
) returns table (resultado text, cita_id uuid, version integer, choque_por text, choque_id uuid)
  language plpgsql security invoker set search_path = ''
as $$
declare
  v_actual public.citas;
  v_rango tstzrange := tstzrange(p_inicio, p_fin);
  v_version integer;
  v_restriccion text;
begin
  select * into v_actual from public.citas c where c.id = p_cita;
  if not found then
    raise exception 'esa cita no existe o no es tuya' using errcode = '42501';
  end if;
  if v_actual.version is distinct from p_version then
    return query select 'cambio'::text, p_cita, v_actual.version, null::text, null::uuid;
    return;
  end if;
  if not coalesce(p_fuera_de_horario, false) and not privado.en_horario(p_doctor, v_actual.sucursal_id, v_rango) then
    return query select 'fuera_de_horario'::text, p_cita, v_actual.version, null::text, null::uuid;
    return;
  end if;
  begin
    update public.citas c set doctor_id = p_doctor, sillon_id = p_sillon, rango = v_rango
    where c.id = p_cita and c.version = p_version
    returning c.version into v_version;
  exception when exclusion_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    return query select 'choque'::text, p_cita, v_actual.version, x.por, x.cita_id
      from privado.con_que_choca(v_restriccion, p_cita, p_doctor, p_sillon, v_actual.paciente_id, v_rango) x;
    return;
  end;
  if v_version is null then
    -- No se cambió: o alguien la cambió en el mismo instante, o las reglas por fila no se la dejan cambiar
    select c.version into v_version from public.citas c where c.id = p_cita;
    if v_version is distinct from p_version then
      return query select 'cambio'::text, p_cita, v_version, null::text, null::uuid;
      return;
    end if;
    raise exception 'no puedes mover esta cita' using errcode = '42501';
  end if;
  return query select 'listo'::text, p_cita, v_version, null::text, null::uuid;
end
$$;

-- Cambia el estado de una cita: en sillón, atendida, no llegó, cancelada, y de vuelta a agendada (así se deshace). Con
-- la versión que vio la pantalla, como mover_cita. Reactivar una cita encima de otra contesta «choque».
create function public.cambiar_estado_cita(p_cita uuid, p_version integer, p_estado public.estado_cita)
returns table (resultado text, cita_id uuid, version integer, choque_por text, choque_id uuid)
  language plpgsql security invoker set search_path = ''
as $$
declare
  v_actual public.citas;
  v_version integer;
  v_restriccion text;
begin
  select * into v_actual from public.citas c where c.id = p_cita;
  if not found then
    raise exception 'esa cita no existe o no es tuya' using errcode = '42501';
  end if;
  if v_actual.version is distinct from p_version then
    return query select 'cambio'::text, p_cita, v_actual.version, null::text, null::uuid;
    return;
  end if;
  begin
    update public.citas c set estado = p_estado
    where c.id = p_cita and c.version = p_version
    returning c.version into v_version;
  exception when exclusion_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    return query select 'choque'::text, p_cita, v_actual.version, x.por, x.cita_id
      from privado.con_que_choca(v_restriccion, p_cita, v_actual.doctor_id, v_actual.sillon_id, v_actual.paciente_id,
                                 v_actual.rango) x;
    return;
  end;
  if v_version is null then
    select c.version into v_version from public.citas c where c.id = p_cita;
    if v_version is distinct from p_version then
      return query select 'cambio'::text, p_cita, v_version, null::text, null::uuid;
      return;
    end if;
    raise exception 'no puedes cambiar el estado de esta cita' using errcode = '42501';
  end if;
  return query select 'listo'::text, p_cita, v_version, null::text, null::uuid;
end
$$;

grant execute on function
  public.agendar_cita(uuid, uuid, uuid, uuid, uuid, timestamptz, timestamptz, boolean),
  public.mover_cita(uuid, integer, uuid, uuid, timestamptz, timestamptz, boolean),
  public.cambiar_estado_cita(uuid, integer, public.estado_cita)
  to authenticated;

-- ── 6. En vivo ───────────────────────────────────────────────────────────────────────────────────────

-- Realtime revisa cada cambio con el token completo de quien escucha (realtime.apply_rls, verificado en la nube el
-- 8-oct): cada pantalla recibe lo que sus reglas por fila le dejan ver, y sin la sesión completa, nada. Los borrados no
-- pasan por las reglas (Realtime manda solo el id): en la app nadie borra citas.
alter publication supabase_realtime add table public.citas;
