-- La bitácora y las consultas (subfase 1.1, docs/PLAN-FASE-1.md).
--
-- bitacora: cada alta, cambio y baja de cualquier tabla, escrita por un disparador, con quién la hizo.
-- consultas: cada lectura del expediente, escrita por las funciones que lo abren (migración del expediente).
-- Nadie las cambia ni las borra: ni la API, ni la llave de servicio, ni la llave maestra (un disparador lo
-- impide). La NOM-024 define el registro de auditoría como el «registro cronológico de actividades de los
-- usuarios» (REVISION-STACK §1). No llevan llave foránea, a propósito: el registro sobrevive a lo que registra.

create table public.bitacora (
  id bigint generated always as identity primary key,
  empresa_id uuid not null,
  tabla text not null,
  operacion text not null check (operacion in ('alta', 'cambio', 'baja')),
  fila_id uuid,
  usuario_id uuid,
  campos text[],
  antes jsonb,
  despues jsonb,
  en timestamptz not null default now()
);
comment on table public.bitacora is
  'Cada alta, cambio y baja, con quién la hizo (usuario_id vacío = el sistema: una migración, la semilla o la '
  'llave de servicio). Las tablas del expediente se anotan sin su contenido: qué fila y qué campos cambiaron.';
create index bitacora_empresa_idx on public.bitacora (empresa_id, en desc);

create table public.consultas (
  id bigint generated always as identity primary key,
  empresa_id uuid not null,
  paciente_id uuid not null,
  usuario_id uuid not null,
  puesto public.puesto not null,
  que text not null check (que in ('historia', 'notas', 'odontograma', 'consentimientos')),
  en timestamptz not null default now()
);
comment on table public.consultas is 'Cada lectura del expediente: quién, con qué puesto, de qué paciente y qué parte.';
create index consultas_empresa_idx on public.consultas (empresa_id, en desc);
create index consultas_paciente_idx on public.consultas (paciente_id, en desc);

-- ── Nadie las cambia ni las borra ────────────────────────────────────────────────────────────────────

-- También la usan las tablas del expediente que solo crecen (migración del expediente)
create function privado.no_se_cambia() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  raise exception '% no se cambia ni se borra', tg_table_schema || '.' || tg_table_name
    using hint = 'Lo que haya que corregir se corrige agregando un renglón nuevo.';
end
$$;

create trigger no_se_cambia before update or delete on public.bitacora
  for each row execute function privado.no_se_cambia();
create trigger no_se_vacia before truncate on public.bitacora
  for each statement execute function privado.no_se_cambia();
create trigger no_se_cambia before update or delete on public.consultas
  for each row execute function privado.no_se_cambia();
create trigger no_se_vacia before truncate on public.consultas
  for each statement execute function privado.no_se_cambia();

-- ── Quién las lee: solo el dueño, lo de su empresa ───────────────────────────────────────────────────

-- Las empresas donde quien pregunta tiene alguno de estos puestos (miembro activo). Para las reglas por fila:
-- su argumento no depende de la fila, así que, envuelta en select, se calcula una vez por consulta.
create function privado.empresas_como(puestos public.puesto[]) returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select m.empresa_id
  from public.miembros m
  where m.usuario_id = (select auth.uid()) and m.activo and m.puesto = any (puestos)
$$;
grant execute on function privado.empresas_como(public.puesto[]) to authenticated;

alter table public.bitacora enable row level security;
alter table public.consultas enable row level security;
create policy "el dueño ve la bitácora de su empresa" on public.bitacora
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño ve quién abrió cada expediente" on public.consultas
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno}')));
grant select on public.bitacora, public.consultas to authenticated;

-- Supabase le da todo a service_role en cada tabla nueva de public, también borrar y vaciar (pg_default_acl,
-- verificado en el proyecto el 7-oct-2026). Aquí solo lee.
revoke all on public.bitacora, public.consultas from service_role;
grant select on public.bitacora, public.consultas to service_role;

-- ── Quién escribe: un disparador en cada tabla ───────────────────────────────────────────────────────

-- Argumentos: la columna que identifica la fila ('id' si no se dice) y 'sin_valores' para las tablas del
-- expediente, que se anotan sin su contenido (si no, el dueño leería notas por aquí sin dejar su consulta).
-- Corre con permisos de su dueño: nadie más escribe en la bitácora.
create function privado.anotar_en_bitacora() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  v_antes jsonb;
  v_despues jsonb;
  v_fila jsonb;
  v_campos text[];
  v_con_valores boolean;
begin
  if tg_op <> 'INSERT' then
    v_antes := to_jsonb(old);
  end if;
  if tg_op <> 'DELETE' then
    v_despues := to_jsonb(new);
  end if;
  v_fila := coalesce(v_despues, v_antes);
  v_con_valores := coalesce(tg_argv[1], 'con_valores') <> 'sin_valores';

  if tg_op = 'UPDATE' then
    select array_agg(d.key order by d.key) into v_campos
    from jsonb_each(v_despues) d
    where d.value is distinct from v_antes -> d.key;
    if v_campos is null then
      return null; -- un cambio que no cambió nada no se anota
    end if;
  end if;

  insert into public.bitacora (empresa_id, tabla, operacion, fila_id, usuario_id, campos, antes, despues)
  values (
    (case when tg_table_name = 'empresas' then v_fila ->> 'id' else v_fila ->> 'empresa_id' end)::uuid,
    tg_table_schema || '.' || tg_table_name,
    case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end,
    (v_fila ->> coalesce(tg_argv[0], 'id'))::uuid,
    (select auth.uid()),
    v_campos,
    case when v_con_valores then v_antes end,
    case when v_con_valores then v_despues end
  );
  return null;
end
$$;

create trigger bitacora after insert or update or delete on public.empresas
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.sucursales
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.miembros
  for each row execute function privado.anotar_en_bitacora('usuario_id');
