-- Los recordatorios y la confirmación de las citas (F2.3, docs/PLAN-FASE-2.md; docs/decisiones/0016).
--
-- 1. La cita confirmada: si el paciente dijo que va o que no puede, cuándo, y por dónde. La hora y el origen los pone la
--    base según el puesto de quien lo anota (la recepcionista de WhatsApp, recepción por teléfono o el doctor), como el
--    origen de la cita. Nadie escribe estas columnas directo (la app solo escribe las columnas de citas que se le dan):
--    solo confirmar_cita. No suben la versión, para no estorbarle a otra pantalla; confirmar sí pide la versión que vio
--    quien confirma: si la movieron, el paciente confirmó otra hora y contesta «cambio».
-- 2. El recordatorio por WhatsApp: cuándo lo apartó la recepcionista de WhatsApp para mandarlo. Solo un corrido del cron
--    gana el apartado; si Meta dice que no, el bot lo suelta y el siguiente corrido lo reintenta.
-- 3. Mover la cita a otra hora u otra sucursal, o cancelarla, borra la confirmación y el recordatorio: el paciente
--    confirmó otra cosa, y a la hora nueva le toca su recordatorio.
-- 4. La frontera de la recepcionista de WhatsApp crece (decisión de Diego, 16-oct-2026): para mandar el recordatorio
--    necesita el teléfono y el primer nombre de quien tiene cita MAÑANA en su sucursal. Solo eso, y la base decide cuál
--    es mañana, en la hora de la sucursal: con una llave robada salen los de un día a la vez, nunca toda la agenda. Sigue
--    sin leer pacientes.

-- ── 1 y 2. Las columnas ──────────────────────────────────────────────────────────────────────────────

create type public.confirmacion_cita as enum ('confirmada', 'no_puede');

alter table public.citas
  add column confirmacion public.confirmacion_cita,
  add column confirmacion_en timestamptz,
  add column confirmacion_origen public.origen_cita,
  add column recordatorio_en timestamptz,
  add constraint citas_confirmacion_completa check (
    (confirmacion is null) = (confirmacion_en is null) and (confirmacion is null) = (confirmacion_origen is null));
comment on column public.citas.confirmacion is
  'Lo que dijo el paciente de su cita: confirmada o no_puede. Solo la escribe confirmar_cita; mover o cancelar la cita la borra.';
comment on column public.citas.confirmacion_origen is
  'Por dónde llegó la confirmación: whatsapp (la recepcionista de WhatsApp), recepcion (por teléfono) o doctor. Lo pone la base.';
comment on column public.citas.recordatorio_en is
  'Cuándo apartó la recepcionista de WhatsApp el recordatorio del día anterior (recordatorio_de_cita). Mover o cancelar la cita lo borra.';

-- ── 3. Mover o cancelar la cita borra la confirmación y el recordatorio ─────────────────────────────

create function privado.olvidar_confirmacion() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if (new.rango, new.sucursal_id) is distinct from (old.rango, old.sucursal_id)
     or (new.estado = 'cancelada' and old.estado is distinct from 'cancelada') then
    new.confirmacion := null;
    new.confirmacion_en := null;
    new.confirmacion_origen := null;
    new.recordatorio_en := null;
  end if;
  return new;
end
$$;
create trigger olvidar_confirmacion before update on public.citas
  for each row execute function privado.olvidar_confirmacion();

-- ── 1. Anotar lo que dijo el paciente ────────────────────────────────────────────────────────────────

-- Lo anota quien ve la cita en su sucursal (dueño, doctor, recepción o la recepcionista de WhatsApp) con la sesión
-- completa, en una cita agendada que no ha empezado. Con la versión que vio; con otra, «cambio». Con privilegios
-- porque nadie escribe estas columnas directo, y porque la regla por fila del asistente solo deja tocar citas dentro
-- del horario: una cita que el personal agendó fuera de horario (una urgencia) también se confirma. La bitácora la
-- anota con quien llama.
create function privado.confirmar_cita(p_cita uuid, p_version integer, p_respuesta public.confirmacion_cita)
returns table (resultado text, cita_id uuid, version integer)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_cita public.citas;
begin
  select * into v_cita from public.citas c where c.id = p_cita for update;
  if not found or v_cita.sucursal_id not in (select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')) then
    raise exception 'esa cita no existe o no es tuya' using errcode = '42501';
  end if;
  if p_respuesta is null then
    raise exception 'falta lo que dijo el paciente: confirmada o no_puede' using errcode = '22023';
  end if;
  if v_cita.version is distinct from p_version then
    return query select 'cambio'::text, p_cita, v_cita.version;
    return;
  end if;
  if v_cita.estado <> 'agendada' or v_cita.inicio <= now() then
    return query select 'no_se_puede'::text, p_cita, v_cita.version;
    return;
  end if;
  update public.citas c
  set confirmacion = p_respuesta,
      confirmacion_en = now(),
      confirmacion_origen = case privado.puesto_en(v_cita.empresa_id)
        when 'asistente' then 'whatsapp'::public.origen_cita
        when 'doctor' then 'doctor'::public.origen_cita
        else 'recepcion'::public.origen_cita
      end
  where c.id = p_cita;
  return query select 'listo'::text, p_cita, v_cita.version;
end
$$;

-- ── 2. Apartar el recordatorio ───────────────────────────────────────────────────────────────────────

-- Solo la recepcionista de WhatsApp de esa sucursal, con la sesión completa. p_apartar: true lo aparta (una sola vez:
-- la segunda contesta «ya»; una cita que no está agendada o ya empezó, «no_se_puede»); false lo suelta (Meta dijo que
-- no). Con la versión que vio la lista; con otra, «cambio».
create function privado.recordatorio_de_cita(p_cita uuid, p_version integer, p_apartar boolean) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  v_cita public.citas;
begin
  select * into v_cita from public.citas c where c.id = p_cita for update;
  if not found or v_cita.sucursal_id not in (select privado.sucursales_como('{asistente}')) then
    raise exception 'solo la recepcionista de WhatsApp de esa sucursal manda recordatorios' using errcode = '42501';
  end if;
  if v_cita.version is distinct from p_version then
    return 'cambio';
  end if;
  if not coalesce(p_apartar, false) then
    update public.citas c set recordatorio_en = null where c.id = p_cita and c.recordatorio_en is not null;
    return 'listo';
  end if;
  if v_cita.estado <> 'agendada' or v_cita.inicio <= now() then
    return 'no_se_puede';
  end if;
  if v_cita.recordatorio_en is not null then
    return 'ya';
  end if;
  update public.citas c set recordatorio_en = now() where c.id = p_cita;
  return 'listo';
end
$$;

-- ── 4. Las citas de mañana, con el teléfono y el primer nombre ───────────────────────────────────────

-- Solo para la recepcionista de WhatsApp con la sesión completa: las citas agendadas de MAÑANA (en la hora de cada
-- sucursal) de sus sucursales, sin recordatorio ni respuesta todavía, de pacientes con teléfono. Del paciente, solo el
-- teléfono y el primer nombre. Se piden por `inicio` (las próximas 48 h) y después se filtra el día: así entra al
-- índice (invariante 4e).
create function privado.citas_por_recordar(p_empresa uuid)
returns table (cita_id uuid, version integer, inicio timestamptz, fin timestamptz, telefono text, nombre text)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if privado.puesto_en(p_empresa) is distinct from 'asistente' then
    raise exception 'solo la recepcionista de WhatsApp manda recordatorios' using errcode = '42501';
  end if;
  return query
  select c.id, c.version, lower(c.rango), upper(c.rango), p.telefono,
         split_part(regexp_replace(btrim(p.nombre), '\s+', ' ', 'g'), ' ', 1)
  from public.citas c
  join public.sucursales s on s.id = c.sucursal_id and s.empresa_id = c.empresa_id
  join public.pacientes p on p.id = c.paciente_id and p.empresa_id = c.empresa_id
  where c.empresa_id = p_empresa
    and c.sucursal_id in (select privado.sucursales_como('{asistente}'))
    and c.inicio > now() and c.inicio < now() + interval '48 hours'
    and (c.inicio at time zone s.zona_horaria)::date = (now() at time zone s.zona_horaria)::date + 1
    and c.estado = 'agendada' and c.confirmacion is null and c.recordatorio_en is null
    and p.telefono is not null
  order by c.inicio, c.id;
end
$$;

-- ── Las envolturas que la API alcanza (/rest/v1/rpc/...), con los permisos de quien llama ────────────

create function public.confirmar_cita(p_cita uuid, p_version integer, p_respuesta public.confirmacion_cita)
returns table (resultado text, cita_id uuid, version integer)
  language sql security invoker set search_path = ''
as $$
  select * from privado.confirmar_cita(p_cita, p_version, p_respuesta)
$$;
create function public.recordatorio_de_cita(p_cita uuid, p_version integer, p_apartar boolean) returns text
  language sql security invoker set search_path = ''
as $$
  select privado.recordatorio_de_cita(p_cita, p_version, p_apartar)
$$;
create function public.citas_por_recordar(p_empresa uuid)
returns table (cita_id uuid, version integer, inicio timestamptz, fin timestamptz, telefono text, nombre text)
  language sql stable security invoker set search_path = ''
as $$
  select * from privado.citas_por_recordar(p_empresa)
$$;

grant execute on function
  privado.confirmar_cita(uuid, integer, public.confirmacion_cita), privado.recordatorio_de_cita(uuid, integer, boolean),
  privado.citas_por_recordar(uuid),
  public.confirmar_cita(uuid, integer, public.confirmacion_cita), public.recordatorio_de_cita(uuid, integer, boolean),
  public.citas_por_recordar(uuid)
  to authenticated;
