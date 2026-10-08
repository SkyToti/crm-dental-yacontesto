-- La recepcionista de WhatsApp agenda en el CRM (subfase 1.5, docs/PLAN-FASE-1.md; docs/decisiones/0009).
--
-- 1. Las llaves del asistente. Cada clínica (cada sucursal que atiende un bot) tiene la suya, y cada llave abre su propia
--    cuenta de asistente: la contraseña y el TOTP de esa cuenta viajan dentro de la llave, que solo tiene el bot. Aquí
--    vive su hash (SHA-256) y sus primeros caracteres para reconocerla, nunca la llave ni las credenciales (decisión de
--    Diego, 8-oct-2026). La emite YaContesto con la llave secreta al instalar (packages/db/semilla/llave.ts), como al
--    asistente; la ve y la revoca el dueño. Revocar apaga la cuenta en la base (su renglón de miembros queda inactivo):
--    desde ese instante la base no le da nada, aunque alguien tuviera su sesión abierta. Una llave revocada no revive.
-- 2. El pre-registro: el paciente nuevo que llega por WhatsApp entra con su nombre y su teléfono, marcado, y recepción
--    lo completa.
-- 3. Lo que el asistente puede saber de los pacientes, y nada más (docs/decisiones/0005: no lee la lista): el id del
--    paciente para agendarle (lo encuentra o lo da de alta) y las próximas citas de un teléfono, sin nombres. Son
--    funciones con privilegios de dueño en privado, que revisan que quien llama sea el asistente de esa empresa con la
--    sesión completa, con su envoltura en public para que la API las alcance (privado no está expuesto).

-- ── 1. Las llaves ────────────────────────────────────────────────────────────────────────────────────

create table public.llaves_asistente (
  -- lo pone quien la emite: va dentro de la llave, y de él sale el correo de la cuenta que abre
  id uuid primary key,
  empresa_id uuid not null,
  usuario_id uuid not null,
  prefijo text not null check (prefijo ~ '^crm1\.[0-9a-f]{8}$'),
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  creada_en timestamptz not null default now(),
  revocada_en timestamptz,
  revocada_por uuid,
  unique (empresa_id, usuario_id),
  foreign key (empresa_id, usuario_id) references public.miembros (empresa_id, usuario_id) on delete cascade
);
comment on table public.llaves_asistente is
  'Las llaves de la recepcionista de WhatsApp: cada una abre su propia cuenta de asistente. Solo su hash (SHA-256) y '
  'su prefijo; la llave la tiene el bot. Las emite YaContesto (semilla/llave.ts); el dueño las ve y las revoca.';
comment on column public.llaves_asistente.prefijo is 'crm1. y los primeros 8 caracteres de su id: para reconocerla, no es secreto.';

-- Revocar: la base pone la hora y quién, y apaga la cuenta que abre (sin ella, las funciones de permisos no le dan
-- nada). Con privilegios de dueño porque el dueño no cambia miembros por su cuenta (0005). Una revocada no cambia más.
create function privado.revocar_llave() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if old.revocada_en is not null then
    raise exception 'una llave revocada no revive' using errcode = '42501',
      hint = 'Para volver a conectar al asistente, YaContesto emite una llave nueva.';
  end if;
  if new.revocada_en is null then
    return new;
  end if;
  new.revocada_en := now();
  new.revocada_por := (select auth.uid());
  update public.miembros m set activo = false
  where m.empresa_id = old.empresa_id and m.usuario_id = old.usuario_id;
  return new;
end
$$;
create trigger revocar before update on public.llaves_asistente
  for each row execute function privado.revocar_llave();
create trigger bitacora after insert or update or delete on public.llaves_asistente
  for each row execute function privado.anotar_en_bitacora();

alter table public.llaves_asistente enable row level security;
-- El dueño ve las de su empresa; el asistente, solo la suya (como su renglón de miembros: con la sesión completa)
create policy "el dueño ve las llaves de su empresa; el asistente, la suya" on public.llaves_asistente
  for select to authenticated
  using ((usuario_id = (select auth.uid()) and (select privado.sesion_completa()))
         or empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño revoca las llaves de su empresa" on public.llaves_asistente
  for update to authenticated
  using (empresa_id in (select privado.empresas_como('{dueno}')))
  with check (empresa_id in (select privado.empresas_como('{dueno}')));
grant select, update (revocada_en) on public.llaves_asistente to authenticated;
-- Supabase le da todo a service_role en cada tabla nueva de public (pg_default_acl): aquí solo da de alta (la llave
-- que emite YaContesto) y lee. Ni cambia ni borra: revocar es del dueño.
revoke all on public.llaves_asistente from service_role;
grant select, insert on public.llaves_asistente to service_role;

-- ── 2. El pre-registro ───────────────────────────────────────────────────────────────────────────────

alter table public.pacientes add column pre_registro boolean not null default false;
comment on column public.pacientes.pre_registro is
  'true: lo dio de alta la recepcionista de WhatsApp con solo su nombre y su teléfono. Recepción lo completa, y al '
  'guardar sus datos la app le quita la marca.';
grant update (pre_registro) on public.pacientes to authenticated;

-- ── 3. Lo que el asistente sabe de los pacientes ─────────────────────────────────────────────────────

-- El paciente para una cita de WhatsApp. El mismo teléfono y el mismo nombre (sin acentos, mayúsculas ni espacios de
-- más) es el mismo paciente, la regla de 1.3 (docs/decisiones/0007): el teléfono solo no basta, las familias lo
-- comparten. Si no lo hay, entra un pre-registro con el nombre limpio y el teléfono. Devuelve solo el id: el
-- asistente no lee pacientes, y así no distingue uno que ya existía de uno nuevo.
create function privado.paciente_del_asistente(p_empresa uuid, p_telefono text, p_nombre text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if privado.puesto_en(p_empresa) is distinct from 'asistente' then
    raise exception 'solo la recepcionista de WhatsApp da pre-registros' using errcode = '42501';
  end if;
  if v_nombre = '' or char_length(v_nombre) > 120 then
    raise exception 'el pre-registro lleva el nombre del paciente (hasta 120 caracteres)' using errcode = '22023';
  end if;
  if p_telefono is null or p_telefono !~ '^\+[1-9][0-9]{1,14}$' then
    raise exception 'el teléfono va en E.164: +, el código de país y hasta 15 dígitos' using errcode = '22023';
  end if;

  select p.id into v_id
  from public.pacientes p
  where p.empresa_id = p_empresa and p.telefono = p_telefono and p.activo
    and p.nombre_busqueda = privado.normalizar(v_nombre)
  order by p.creado_en, p.id
  limit 1;
  if v_id is null then
    insert into public.pacientes (empresa_id, nombre, telefono, pre_registro)
    values (p_empresa, v_nombre, p_telefono, true)
    returning id into v_id;
  end if;
  return v_id;
end
$$;

-- Las próximas citas de un teléfono, para que el asistente las encuentre, las mueva o las cancele: las agendadas de
-- ahora en adelante de los pacientes con ese teléfono, en las sucursales del asistente. Sin nombres.
create function privado.citas_del_telefono(p_empresa uuid, p_telefono text)
returns table (cita_id uuid, version integer, inicio timestamptz, fin timestamptz, servicio text)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if privado.puesto_en(p_empresa) is distinct from 'asistente' then
    raise exception 'solo la recepcionista de WhatsApp busca citas por teléfono' using errcode = '42501';
  end if;
  return query
  select c.id, c.version, lower(c.rango), upper(c.rango), s.nombre
  from public.citas c
  join public.pacientes p on p.id = c.paciente_id and p.empresa_id = c.empresa_id
  left join public.servicios s on s.id = c.servicio_id and s.empresa_id = c.empresa_id
  where c.empresa_id = p_empresa and p.telefono = p_telefono
    and c.estado = 'agendada' and c.inicio >= now()
    and c.sucursal_id in (select privado.sucursales_como('{asistente}'))
  order by c.inicio, c.id;
end
$$;

-- Las envolturas que la API alcanza (/rest/v1/rpc/...), con los permisos de quien llama: lo que decide quién entra es
-- la revisión del puesto de las de arriba.
create function public.paciente_del_asistente(p_empresa uuid, p_telefono text, p_nombre text) returns uuid
  language sql security invoker set search_path = ''
as $$
  select privado.paciente_del_asistente(p_empresa, p_telefono, p_nombre)
$$;
create function public.citas_del_telefono(p_empresa uuid, p_telefono text)
returns table (cita_id uuid, version integer, inicio timestamptz, fin timestamptz, servicio text)
  language sql stable security invoker set search_path = ''
as $$
  select * from privado.citas_del_telefono(p_empresa, p_telefono)
$$;

grant execute on function
  privado.paciente_del_asistente(uuid, text, text), privado.citas_del_telefono(uuid, text),
  public.paciente_del_asistente(uuid, text, text), public.citas_del_telefono(uuid, text)
  to authenticated;
