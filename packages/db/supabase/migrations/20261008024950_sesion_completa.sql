-- La sesión completa y el alta de personal (subfase 1.2, docs/PLAN-FASE-1.md; docs/decisiones/0006).
--
-- Sin la sesión completa, la base no da nada. Está completa cuando el token de Supabase Auth dice que ya pasó
-- el segundo factor (aal = aal2) y ya no trae la contraseña temporal. Un token sin el dato aal cuenta como
-- aal1 (así lo documenta Supabase), y app_metadata solo la escribe la llave de servicio, no el usuario.
-- Se exige dentro de las cinco funciones de permisos de privado, por las que pasan casi todas las reglas por
-- fila, los disparadores y el expediente, y en las dos reglas de «solo su renglón», que no pasan por ellas.
--
-- El alta: la cuenta la crea la función de Vercel con la llave de servicio (con la contraseña temporal); el
-- alta en la empresa la hace public.alta_de_personal con los permisos de quien la llama, así que la decide la
-- base y la bitácora anota al dueño. El dueño da de alta doctores y recepción; a otro dueño y al asistente de
-- WhatsApp los da de alta YaContesto, con la llave de servicio, al instalar.

-- ── La sesión completa ───────────────────────────────────────────────────────────────────────────────

-- La ejecuta authenticated: la usan las dos reglas de «solo su renglón», que corren con sus permisos.
-- Solo lee el token, así que no necesita SECURITY DEFINER.
create function privado.sesion_completa() returns boolean
  language sql stable set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
     and (select auth.jwt() -> 'app_metadata' ->> 'contrasena_temporal') is distinct from 'true'
$$;
comment on function privado.sesion_completa() is
  'true si el token ya pasó el segundo factor (aal2) y no trae la contraseña temporal. Sin eso, la base no da nada.';
grant execute on function privado.sesion_completa() to authenticated;

-- Las cinco funciones de permisos, igual que antes y con la sesión completa. CREATE OR REPLACE conserva la
-- función (las reglas por fila la guardan por su OID) y sus permisos.

create or replace function privado.mis_empresas() returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select m.empresa_id
  from public.miembros m
  where m.usuario_id = (select auth.uid()) and m.activo and (select privado.sesion_completa())
$$;

create or replace function privado.empresas_como(puestos public.puesto[]) returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select m.empresa_id
  from public.miembros m
  where m.usuario_id = (select auth.uid()) and m.activo and m.puesto = any (puestos)
    and (select privado.sesion_completa())
$$;

create or replace function privado.sucursales_como(puestos public.puesto[]) returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select s.id
  from public.miembros m
  join public.sucursales s on s.empresa_id = m.empresa_id
  where m.usuario_id = (select auth.uid()) and m.activo and m.puesto = any (puestos)
    and (select privado.sesion_completa())
    and (m.puesto = 'dueno' or exists (
      select 1 from public.miembro_sucursales ms where ms.usuario_id = m.usuario_id and ms.sucursal_id = s.id))
$$;

create or replace function privado.puesto_en(p_empresa uuid) returns public.puesto
  language sql stable security definer set search_path = ''
as $$
  select m.puesto from public.miembros m
  where m.empresa_id = p_empresa and m.usuario_id = (select auth.uid()) and m.activo
    and (select privado.sesion_completa())
$$;

create or replace function privado.doctor_en(p_empresa uuid) returns uuid
  language sql stable security definer set search_path = ''
as $$
  select d.id
  from public.doctores d
  join public.miembros m on m.empresa_id = d.empresa_id and m.usuario_id = d.usuario_id
  where d.empresa_id = p_empresa and d.usuario_id = (select auth.uid())
    and d.activo and m.activo and m.puesto in ('dueno', 'doctor')
    and (select privado.sesion_completa())
$$;

-- Las dos reglas de «solo su renglón»
alter policy "el dueño ve a su equipo; cada quien, su renglón" on public.miembros
  using ((usuario_id = (select auth.uid()) and (select privado.sesion_completa()))
         or empresa_id in (select privado.empresas_como('{dueno}')));
alter policy "el dueño ve a qué sucursal va cada quien; los demás, las suyas" on public.miembro_sucursales
  using ((usuario_id = (select auth.uid()) and (select privado.sesion_completa()))
         or empresa_id in (select privado.empresas_como('{dueno}')));

-- ── El equipo: su nombre, y el dueño da de alta ──────────────────────────────────────────────────────

-- Cómo lo ve su equipo en esta empresa (la misma persona puede llamarse distinto en otra). Sin él, el dueño
-- solo vería ids. Vacío en quien entró antes de 1.2.
alter table public.miembros add column nombre text check (btrim(nombre) <> '' and char_length(nombre) <= 120);

create policy "el dueño da de alta doctores y recepción" on public.miembros
  for insert to authenticated
  with check (empresa_id in (select privado.empresas_como('{dueno}')) and puesto in ('doctor', 'recepcion'));
grant insert (empresa_id, usuario_id, puesto, nombre) on public.miembros to authenticated;

-- El alta en la empresa de una cuenta que ya existe, de un jalón: su renglón en miembros, sus sucursales y,
-- si es doctor, su ficha. Corre con los permisos de quien la llama (SECURITY INVOKER): las reglas por fila
-- deciden si puede, y si algo falla no queda nada a medias. La llama la función de Vercel con el token del
-- dueño, justo después de crear la cuenta.
create function public.alta_de_personal(
  p_empresa uuid, p_usuario uuid, p_nombre text, p_puesto public.puesto, p_sucursales uuid[], p_doctor uuid default null
) returns void
  language plpgsql security invoker set search_path = ''
as $$
begin
  if p_nombre is null or btrim(p_nombre) = '' then
    raise exception 'el alta lleva el nombre de la persona' using errcode = '22023';
  end if;
  if p_sucursales is null or cardinality(p_sucursales) = 0 then
    raise exception 'el alta lleva al menos una sucursal' using errcode = '22023';
  end if;
  if p_doctor is not null and p_puesto is distinct from 'doctor' then
    raise exception 'la ficha de doctor solo va con el puesto de doctor' using errcode = '22023';
  end if;

  insert into public.miembros (empresa_id, usuario_id, puesto, nombre)
  values (p_empresa, p_usuario, p_puesto, btrim(p_nombre));

  insert into public.miembro_sucursales (empresa_id, usuario_id, sucursal_id)
  select distinct p_empresa, p_usuario, s.id from unnest(p_sucursales) as s (id);

  if p_doctor is not null then
    update public.doctores d set usuario_id = p_usuario
    where d.id = p_doctor and d.empresa_id = p_empresa and d.usuario_id is null;
    if not found then
      raise exception 'esa ficha de doctor no existe o ya tiene usuario' using errcode = '22023';
    end if;
  end if;
end
$$;
grant execute on function public.alta_de_personal(uuid, uuid, text, public.puesto, uuid[], uuid) to authenticated;
