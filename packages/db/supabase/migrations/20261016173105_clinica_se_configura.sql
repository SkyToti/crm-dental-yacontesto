-- La clínica se configura sola (F2.1, docs/PLAN-FASE-2.md; docs/decisiones/0014). El dueño cambia desde «Clínica» lo que
-- la matriz 0005 ya le dejaba (sucursales, horarios, servicios y sillones), y esto es lo nuevo:
--
-- 1. Los días cerrados y abiertos por fecha, de cada sucursal: un festivo de toda la sucursal o las vacaciones de un
--    doctor, y el sábado de una campaña o la urgencia de un día cerrado, sin tocar el horario de la semana (lo abierto de
--    1.4). Los de cada sucursal los leen (el asistente también: sin ellos ofrecería un día cerrado); el dueño los da de
--    alta, los cambia y los quita, como los horarios, y la bitácora lo anota.
-- 2. privado.en_horario los toma en cuenta: un día vale el horario de la semana del doctor si ni su sucursal ni él
--    cerraron esa fecha, y además sus aperturas de esa fecha (la apertura le gana al cierre). La usan agendar_cita,
--    mover_cita y la regla por fila del asistente, así que ninguno cambia; @crm/dominio/agenda tiene la misma regla y
--    pruebas/agenda.test.ts las compara caso por caso.
-- 3. El domicilio de cada sucursal (el lugar del consentimiento, 9.6.9.9 de la NOM-013: lo abierto de 0010), y su nombre
--    no se repite en la empresa (sin importar mayúsculas ni espacios): es lo que se elige al entrar y lo que dice el bot.
-- 4. El motivo de una cancelación (lo abierto de 1.4): solo en una cita cancelada; cambiar_estado_cita lo guarda al
--    cancelar y lo borra al reactivar. Es opcional: el bot y la app de antes cancelan sin él. Cambiarlo sube la versión.
-- 5. El dueño cambia el enlace del aviso de privacidad de su clínica (lo abierto de F2.0, decisión 0013), sin quitarlo:
--    la clínica lo necesita para recabar datos (LFPDPPP, arts. 14 a 16). Solo esa columna: ni el nombre ni el sello de
--    la demostración.

-- ── 1. Lo de por fecha ───────────────────────────────────────────────────────────────────────────────

-- Un día o varios en que no vale el horario de la semana: de toda la sucursal (sin doctor) o de un doctor en ella. Las
-- fechas son las de la sucursal, y las dos van incluidas.
create table public.dias_cerrados (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  sucursal_id uuid not null,
  doctor_id uuid,
  desde date not null,
  hasta date not null,
  motivo text check (btrim(motivo) <> '' and char_length(motivo) <= 120),
  creado_en timestamptz not null default now(),
  check (desde <= hasta),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id) on delete cascade,
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id) on delete cascade
);
comment on table public.dias_cerrados is
  'Días en que no vale el horario de la semana: de toda la sucursal (doctor_id vacío: un festivo) o de un doctor (sus '
  'vacaciones). desde y hasta son fechas de la sucursal, incluidas. Una apertura de esa fecha le gana (dias_abiertos).';
create index dias_cerrados_sucursal_idx on public.dias_cerrados (empresa_id, sucursal_id, hasta);
create index dias_cerrados_doctor_idx on public.dias_cerrados (empresa_id, doctor_id);

-- Un horario de una sola fecha para un doctor, aunque ese día no atienda o esté cerrado. Un doctor no está en dos lugares:
-- sus aperturas no se empalman, ni en dos sucursales.
create table public.dias_abiertos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  sucursal_id uuid not null,
  doctor_id uuid not null,
  fecha date not null,
  abre time not null,
  cierra time not null,
  motivo text check (btrim(motivo) <> '' and char_length(motivo) <= 120),
  creado_en timestamptz not null default now(),
  check (abre < cierra),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id) on delete cascade,
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id) on delete cascade,
  constraint dias_abiertos_sin_empalme exclude using gist (
    doctor_id with =,
    (tsrange(fecha + abre, fecha + cierra)) with &&
  )
);
comment on table public.dias_abiertos is
  'Un horario de una sola fecha para un doctor en una sucursal (el sábado de una campaña, la urgencia de un día cerrado). '
  'Las horas son las de la sucursal. Le gana a lo cerrado de esa fecha.';
create index dias_abiertos_sucursal_idx on public.dias_abiertos (empresa_id, sucursal_id, fecha);
create index dias_abiertos_doctor_idx on public.dias_abiertos (empresa_id, doctor_id);

alter table public.dias_cerrados enable row level security;
alter table public.dias_abiertos enable row level security;

create policy "ven los días cerrados de sus sucursales" on public.dias_cerrados
  for select to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')));
create policy "el dueño cierra días" on public.dias_cerrados
  for insert to authenticated with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
create policy "el dueño cambia los días cerrados" on public.dias_cerrados
  for update to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno}')))
  with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
create policy "el dueño quita días cerrados" on public.dias_cerrados
  for delete to authenticated using (sucursal_id in (select privado.sucursales_como('{dueno}')));
grant select, insert (empresa_id, sucursal_id, doctor_id, desde, hasta, motivo), update (doctor_id, desde, hasta, motivo), delete
  on public.dias_cerrados to authenticated;

create policy "ven los días abiertos de sus sucursales" on public.dias_abiertos
  for select to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')));
create policy "el dueño abre días" on public.dias_abiertos
  for insert to authenticated with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
create policy "el dueño cambia los días abiertos" on public.dias_abiertos
  for update to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno}')))
  with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
create policy "el dueño quita días abiertos" on public.dias_abiertos
  for delete to authenticated using (sucursal_id in (select privado.sucursales_como('{dueno}')));
grant select, insert (empresa_id, sucursal_id, doctor_id, fecha, abre, cierra, motivo), update (doctor_id, fecha, abre, cierra, motivo),
  delete on public.dias_abiertos to authenticated;

create trigger bitacora after insert or update or delete on public.dias_cerrados
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.dias_abiertos
  for each row execute function privado.anotar_en_bitacora();

-- ── 2. Lo abierto de cada doctor, con lo de por fecha ────────────────────────────────────────────────

-- ¿La cita cae entera dentro de un horario del doctor en esa sucursal, el día en que empieza? Vale un horario de la semana
-- de ese día si ni la sucursal ni el doctor cerraron esa fecha, y vale una apertura de esa fecha aunque esté cerrado. Todo
-- en la hora de la sucursal. Con los permisos de quien llama, como antes: quien agenda ve los días cerrados y abiertos de
-- sus sucursales. CREATE OR REPLACE conserva la función, sus permisos y las reglas por fila que la usan.
create or replace function privado.en_horario(p_doctor uuid, p_sucursal uuid, p_rango tstzrange) returns boolean
  language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1
    from public.sucursales s
    cross join lateral (select lower(p_rango) at time zone s.zona_horaria as desde,
                               upper(p_rango) at time zone s.zona_horaria as hasta) l
    where s.id = p_sucursal
      and (
        (exists (
           select 1 from public.horarios_doctor h
           where h.sucursal_id = s.id and h.doctor_id = p_doctor and h.dia = extract(isodow from l.desde)
             and l.desde >= l.desde::date + h.abre and l.hasta <= l.desde::date + h.cierra)
         and not exists (
           select 1 from public.dias_cerrados c
           where c.sucursal_id = s.id and (c.doctor_id is null or c.doctor_id = p_doctor)
             and l.desde::date between c.desde and c.hasta))
        or exists (
           select 1 from public.dias_abiertos a
           where a.sucursal_id = s.id and a.doctor_id = p_doctor and a.fecha = l.desde::date
             and l.desde >= a.fecha + a.abre and l.hasta <= a.fecha + a.cierra)
      )
  )
$$;

-- ── 3. El domicilio y el nombre de cada sucursal ─────────────────────────────────────────────────────

alter table public.sucursales add column domicilio text check (btrim(domicilio) <> '' and char_length(domicilio) <= 200);
comment on column public.sucursales.domicilio is
  'Calle, número, colonia, ciudad y estado: el lugar del consentimiento (9.6.9.9 de la NOM-013). Lo pone el dueño en «Clínica».';
create unique index sucursales_nombre_unico on public.sucursales (empresa_id, lower(btrim(nombre)));
grant insert (domicilio), update (domicilio) on public.sucursales to authenticated;

-- ── 4. El motivo de una cancelación ──────────────────────────────────────────────────────────────────

alter table public.citas add column motivo_cancelacion text
  check (btrim(motivo_cancelacion) <> '' and char_length(motivo_cancelacion) <= 200);
alter table public.citas add constraint citas_motivo_solo_si_cancelada check (motivo_cancelacion is null or estado = 'cancelada');
comment on column public.citas.motivo_cancelacion is
  'Por qué se canceló (opcional). Solo en una cita cancelada: cambiar_estado_cita lo guarda al cancelar y lo borra al reactivar.';
-- cambiar_estado_cita corre con los permisos de quien llama: lo escribe como él, y la regla por fila decide
grant update (motivo_cancelacion) on public.citas to authenticated;

-- Como en 1.4 (el origen, el autor y la fecha de alta se quedan; la versión nace en 1), y la versión sube también si
-- cambia el motivo: corregirlo en una cancelada es un cambio, y el «Deshacer» de otra pantalla no lo pisa.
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
      + case when (new.sucursal_id, new.doctor_id, new.sillon_id, new.paciente_id, new.servicio_id, new.rango, new.estado,
                   new.motivo_cancelacion)
                  is distinct from
                  (old.sucursal_id, old.doctor_id, old.sillon_id, old.paciente_id, old.servicio_id, old.rango, old.estado,
                   old.motivo_cancelacion)
             then 1 else 0 end;
  end if;
  return new;
end
$$;

drop function public.cambiar_estado_cita(uuid, integer, public.estado_cita);

-- Cambia el estado de una cita, como en 1.4, y al cancelar guarda su motivo (opcional; uno en blanco cuenta como ninguno).
-- Cualquier otro estado lo borra: al reactivar o con «Deshacer», la cita se queda sin motivo. Con la versión que vio la
-- pantalla; reactivar una cita encima de otra contesta «choque».
create function public.cambiar_estado_cita(p_cita uuid, p_version integer, p_estado public.estado_cita, p_motivo text default null)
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
    update public.citas c
    set estado = p_estado,
        motivo_cancelacion = case when p_estado = 'cancelada' then nullif(btrim(p_motivo), '') end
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
grant execute on function public.cambiar_estado_cita(uuid, integer, public.estado_cita, text) to authenticated;

-- ── 5. El dueño cambia el aviso de privacidad de su clínica ──────────────────────────────────────────

create policy "el dueño cambia el aviso de su clínica" on public.empresas
  for update to authenticated
  using (id in (select privado.empresas_como('{dueno}')))
  with check (id in (select privado.empresas_como('{dueno}')) and aviso_de_privacidad is not null);
grant update (aviso_de_privacidad) on public.empresas to authenticated;
