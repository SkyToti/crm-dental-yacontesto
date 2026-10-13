-- Recuperar el acceso sin llamar a YaContesto (la holgura de la fase 1, CRM-H1; docs/decisiones/0012).
--
-- 1. La baja: el dueño da de baja y reactiva a doctores y recepción (miembros.activo), como el alta. Las funciones de
--    permisos ya revisan `activo` (1.1 y 1.2), así que desde ese instante la persona no ve ni hace nada, aunque su sesión
--    siga abierta: lo mismo que la llave revocada del asistente (1.5). A otro dueño lo da de baja YaContesto, y al
--    asistente se le revoca su llave. Se puede reactivar: la cuenta, sus sucursales y su ficha se quedan como estaban.
-- 2. Restablecer: la contraseña olvidada o el código de la app perdido los cambia la función de Vercel (POST
--    /api/acceso) con la llave secreta, en Supabase Auth. Antes, el dueño deja su renglón en public.restablecimientos con
--    su propio token: la regla por fila decide si puede (alguien activo de su equipo, que no es él ni el asistente y que
--    no trabaja en otra clínica, porque la cuenta es una sola y ese dueño no manda en la otra) y el disparador de la
--    bitácora lo anota con su nombre. Si la base dice que no, Auth no se toca. Si la clínica tiene un solo dueño,
--    YaContesto lo restablece con la llave secreta (semilla/restablecer.ts) y el renglón queda a nombre del sistema.

-- ── 1. La baja ───────────────────────────────────────────────────────────────────────────────────────

create policy "el dueño da de baja y reactiva a doctores y recepción" on public.miembros
  for update to authenticated
  using (empresa_id in (select privado.empresas_como('{dueno}')) and puesto in ('doctor', 'recepcion'))
  with check (empresa_id in (select privado.empresas_como('{dueno}')) and puesto in ('doctor', 'recepcion'));
grant update (activo) on public.miembros to authenticated;

-- ── 2. Restablecer ───────────────────────────────────────────────────────────────────────────────────

-- ¿Puede un dueño de esta empresa restablecerle el acceso a esta persona? Sí, si es de su equipo, está activa, es
-- dueño, doctor o recepción (el asistente lleva su contraseña y su código en su llave) y no trabaja en ninguna otra
-- empresa. SECURITY DEFINER para ver eso último: con su token, el dueño solo ve a su equipo. Quién llama y si es dueño
-- lo revisa la regla por fila, con la sesión completa.
create function privado.se_puede_restablecer(p_empresa uuid, p_usuario uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
      select 1 from public.miembros m
      where m.empresa_id = p_empresa and m.usuario_id = p_usuario and m.activo
        and m.puesto in ('dueno', 'doctor', 'recepcion'))
    and not exists (
      select 1 from public.miembros o
      where o.usuario_id = p_usuario and o.empresa_id <> p_empresa)
$$;
comment on function privado.se_puede_restablecer(uuid, uuid) is
  'true si un dueño de esa empresa puede restablecerle la contraseña o el código a esa persona: activa, de su equipo, '
  'no es el asistente y no trabaja en otra empresa. La usa la regla por fila de public.restablecimientos.';
grant execute on function privado.se_puede_restablecer(uuid, uuid) to authenticated;

-- Cada restablecimiento: a quién, qué y quién lo hizo. No guarda la contraseña ni nada del código: eso vive solo en
-- Supabase Auth. Nadie lo cambia ni lo borra por la API; se va con la empresa (el reinicio de la demo).
create table public.restablecimientos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  usuario_id uuid not null,
  que text not null check (que in ('contrasena', 'codigo')),
  hecho_por uuid default auth.uid(),
  en timestamptz not null default now(),
  foreign key (empresa_id, usuario_id) references public.miembros (empresa_id, usuario_id) on delete cascade
);
comment on table public.restablecimientos is
  'Cada contraseña o código de la app que un dueño le restableció a alguien de su equipo (hecho_por vacío = '
  'YaContesto, con la llave secreta). Lo escribe el dueño con su token antes de que la función de Vercel toque Auth.';
create index restablecimientos_persona_idx on public.restablecimientos (empresa_id, usuario_id, en desc);

alter table public.restablecimientos enable row level security;
create policy "el dueño ve los restablecimientos de su empresa" on public.restablecimientos
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño restablece el acceso de su equipo" on public.restablecimientos
  for insert to authenticated
  with check (
    empresa_id in (select privado.empresas_como('{dueno}'))
    and usuario_id <> (select auth.uid())
    and privado.se_puede_restablecer(empresa_id, usuario_id)
  );
-- hecho_por no va en el permiso: lo pone la base (auth.uid()), no quien escribe
grant select, insert (empresa_id, usuario_id, que) on public.restablecimientos to authenticated;

create trigger bitacora after insert or update or delete on public.restablecimientos
  for each row execute function privado.anotar_en_bitacora();
