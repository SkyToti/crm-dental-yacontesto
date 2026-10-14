-- Mover una cita a otra sucursal y cambiarle el doctor desde su ficha (la holgura de la fase 1, CRM-H1; decisión de
-- Diego del 13-oct: es la misma cita, con su id, su origen y quién la agendó; docs/decisiones/0012).
--
-- 1. public.mover_cita recibe la sucursal, opcional: sin ella la cita se queda donde está, como en 1.4, así que el
--    bot de WhatsApp, que no la manda, no cambia. A otra sucursal la mueve solo quien agenda en ella (y su regla por fila
--    ya pide que agende en la de antes); el doctor tiene que atender ahí a esa hora, o se marca fuera de horario; el
--    sillón tiene que ser de ella. Los choques y la versión, como siempre.
-- 2. De qué sucursal salió cada cita: public.cambios_de_sucursal. Realtime revisa cada cambio contra la cita como quedó
--    y con las reglas por fila de quien escucha, así que la pantalla de la sucursal de antes no se enteraba: la cita se
--    le quedaba pintada hasta recargar (medido en la nube el 13-oct: al pasar una cita de Norte a Centro, recepción de
--    Norte no recibió nada; al regresarla, sí). El disparador de las citas deja este renglón, que ve solo la sucursal de
--    antes (solo dice qué cita salió y a dónde) y viaja en vivo: con él, esa pantalla la quita.

-- ── 1. mover_cita, con la sucursal ───────────────────────────────────────────────────────────────────

-- Con la sucursal en el permiso: mover_cita corre con los permisos de quien llama, y la regla por fila decide (agenda en
-- la sucursal de antes y en la nueva; el asistente, solo en la suya)
grant update (sucursal_id) on public.citas to authenticated;

drop function public.mover_cita(uuid, integer, uuid, uuid, timestamptz, timestamptz, boolean);

-- Mueve una cita: la hora, el doctor, el sillón y, si se le pasa, la sucursal. p_version es la que vio la pantalla: si
-- otra persona la cambió después, contesta «cambio» con la versión de ahora y no la toca. Lo demás, como agendar_cita.
-- Si la cita no existe, no la ve o no la puede cambiar (el asistente, una que ya está en el sillón), o la sucursal nueva
-- no es suya, truena con 42501; un sillón que no es de la sucursal, con 22023.
create function public.mover_cita(
  p_cita uuid, p_version integer, p_doctor uuid, p_sillon uuid, p_inicio timestamptz, p_fin timestamptz,
  p_fuera_de_horario boolean default false, p_sucursal uuid default null
) returns table (resultado text, cita_id uuid, version integer, choque_por text, choque_id uuid)
  language plpgsql security invoker set search_path = ''
as $$
declare
  v_actual public.citas;
  v_sucursal uuid;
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
  v_sucursal := coalesce(p_sucursal, v_actual.sucursal_id);
  -- A otra sucursal, solo quien agenda en ella: si no, ni siquiera vería sus horarios y contestaría «fuera de horario»
  if v_sucursal is distinct from v_actual.sucursal_id
     and v_sucursal not in (select privado.sucursales_como('{dueno,doctor,recepcion}')) then
    raise exception 'no agendas en esa sucursal' using errcode = '42501';
  end if;
  if p_sillon is not null and not exists (
       select 1 from public.sillones s where s.id = p_sillon and s.sucursal_id = v_sucursal) then
    raise exception 'ese sillón no es de esa sucursal' using errcode = '22023';
  end if;
  if not coalesce(p_fuera_de_horario, false) and not privado.en_horario(p_doctor, v_sucursal, v_rango) then
    return query select 'fuera_de_horario'::text, p_cita, v_actual.version, null::text, null::uuid;
    return;
  end if;
  begin
    update public.citas c set sucursal_id = v_sucursal, doctor_id = p_doctor, sillon_id = p_sillon, rango = v_rango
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
grant execute on function public.mover_cita(uuid, integer, uuid, uuid, timestamptz, timestamptz, boolean, uuid) to authenticated;

-- ── 2. De qué sucursal salió cada cita ───────────────────────────────────────────────────────────────

create table public.cambios_de_sucursal (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  cita_id uuid not null references public.citas (id) on delete cascade,
  de_sucursal uuid not null,
  a_sucursal uuid not null,
  en timestamptz not null default now(),
  foreign key (empresa_id, de_sucursal) references public.sucursales (empresa_id, id),
  foreign key (empresa_id, a_sucursal) references public.sucursales (empresa_id, id)
);
comment on table public.cambios_de_sucursal is
  'Cada vez que una cita cambia de sucursal: de cuál salió y a cuál fue. Lo escribe el disparador de las citas; lo ve '
  'la sucursal de antes y viaja en vivo, para que su pantalla quite la cita (Realtime no le avisa el cambio de una cita '
  'que ya no puede ver). Quién la movió y cómo está en la bitácora.';
create index cambios_de_sucursal_cita_idx on public.cambios_de_sucursal (cita_id);

alter table public.cambios_de_sucursal enable row level security;
create policy "ven las citas que salieron de sus sucursales" on public.cambios_de_sucursal
  for select to authenticated
  using (de_sucursal in (select privado.sucursales_como('{dueno,doctor,recepcion}')));
grant select on public.cambios_de_sucursal to authenticated;

create trigger bitacora after insert or update or delete on public.cambios_de_sucursal
  for each row execute function privado.anotar_en_bitacora();

-- El renglón lo deja la base al cambiar la sucursal de una cita, por la función o por donde sea. Corre con permisos de
-- su dueño: nadie de la API escribe en la tabla.
create function privado.anotar_cambio_de_sucursal() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.cambios_de_sucursal (empresa_id, cita_id, de_sucursal, a_sucursal)
  values (new.empresa_id, new.id, old.sucursal_id, new.sucursal_id);
  return null;
end
$$;
create trigger cambio_de_sucursal after update of sucursal_id on public.citas
  for each row when (old.sucursal_id is distinct from new.sucursal_id)
  execute function privado.anotar_cambio_de_sucursal();

alter publication supabase_realtime add table public.cambios_de_sucursal;
