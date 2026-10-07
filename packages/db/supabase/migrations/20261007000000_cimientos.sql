-- Cimientos multiempresa (subfase 1.0, docs/PLAN-FASE-1.md).
--
-- Cada fila de negocio lleva su empresa, y las reglas por fila deciden qué ve cada quien. Es la lección
-- del bot: su base no tiene clinica_id y dos clínicas en el mismo proyecto se verían entre sí.
-- Lo que la API puede tocar se concede explícito; nada queda expuesto por defecto (REVISION-STACK §5, P0-1).

create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Supabase concede todo en public a anon y authenticated a cada tabla, secuencia y función nueva.
-- Desde aquí, nada nuevo queda expuesto: cada objeto concede lo suyo, a mano y con su razón.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
-- PostgreSQL además deja ejecutar toda función nueva a PUBLIC (a cualquiera, también sin sesión), y eso
-- no se quita por esquema: solo de forma global. Lo encontró la prueba 001 el 7-oct-2026.
alter default privileges revoke execute on functions from public;

-- ── Quién ────────────────────────────────────────────────────────────────────────────────────────────

create type public.puesto as enum ('dueno', 'doctor', 'recepcion', 'asistente');
comment on type public.puesto is
  'dueno: todo lo de su empresa · doctor: agenda y expedientes · recepcion: agenda y datos de contacto, '
  'sin notas clínicas · asistente: la recepcionista de WhatsApp, solo la agenda';

-- La empresa es el cliente que paga: una clínica o un grupo con varias sucursales
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  creada_en timestamptz not null default now()
);

-- Una persona puede trabajar en varias empresas (un doctor que da consulta en dos clínicas)
create table public.miembros (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  puesto public.puesto not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  primary key (empresa_id, usuario_id)
);
create index miembros_usuario_idx on public.miembros (usuario_id);

-- ── Dónde ────────────────────────────────────────────────────────────────────────────────────────────

-- La zona horaria se valida al guardar: una zona que PostgreSQL no conoce truena aquí, no en la agenda
create table public.sucursales (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nombre text not null check (btrim(nombre) <> ''),
  zona_horaria text not null default 'America/Mexico_City'
    check ((timestamptz '2000-01-01 00:00Z' at time zone zona_horaria) is not null),
  creada_en timestamptz not null default now()
);
create index sucursales_empresa_idx on public.sucursales (empresa_id);

-- ── Permisos ─────────────────────────────────────────────────────────────────────────────────────────

-- Las empresas donde quien pregunta es miembro activo: la base de todas las reglas por fila.
-- SECURITY DEFINER para leer miembros sin pasar por sus propias reglas (la regla de miembros la usa).
-- search_path vacío: todo va con su esquema y nadie puede colar una tabla con el mismo nombre.
create function public.mis_empresas() returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select m.empresa_id
  from public.miembros m
  where m.usuario_id = (select auth.uid()) and m.activo
$$;
grant execute on function public.mis_empresas() to authenticated;

alter table public.empresas enable row level security;
alter table public.miembros enable row level security;
alter table public.sucursales enable row level security;

-- Por ahora solo lectura; las altas y los cambios entran con su función y su prueba (subfases 1.1 y 1.2)
create policy "ve su empresa" on public.empresas
  for select to authenticated using (id in (select public.mis_empresas()));
create policy "ve a los miembros de su empresa" on public.miembros
  for select to authenticated using (empresa_id in (select public.mis_empresas()));
create policy "ve las sucursales de su empresa" on public.sucursales
  for select to authenticated using (empresa_id in (select public.mis_empresas()));

grant select on public.empresas, public.miembros, public.sucursales to authenticated;
