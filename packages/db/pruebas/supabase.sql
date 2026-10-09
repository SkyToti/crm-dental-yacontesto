-- Lo que Supabase trae de fábrica y que nuestras migraciones dan por hecho. Solo existe en las pruebas
-- (PGlite): en el proyecto real ya está, y las migraciones NUNCA lo crean.
--
-- Las definiciones de auth.uid(), auth.role() y auth.jwt() son las de Supabase Auth. Los permisos por
-- defecto también: Supabase concede todo en `public` a anon, authenticated y service_role. Por eso cada
-- migración revoca y concede explícito, y las pruebas lo comprueban contra este mismo punto de partida.

-- Roles de la API (en Supabase los usa PostgREST según el token). Atributos cotejados contra el proyecto
-- real el 7-oct-2026: heredan (inherit), no entran solos (nologin) y solo service_role salta las reglas por fila.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- auth: lo mínimo para las llaves foráneas y las reglas por fila
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key,
  email text,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create function auth.role() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

grant execute on function auth.uid(), auth.role(), auth.jwt() to anon, authenticated, service_role;

-- Los permisos por defecto de Supabase en public (los que cada migración debe revocar)
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- La publicación de Realtime: en Supabase ya existe, vacía (verificado en el proyecto el 8-oct-2026). Cada tabla
-- que viaja en vivo la agrega su migración, a propósito (subfase 1.4).
create publication supabase_realtime;

-- Storage: lo mínimo de sus dos tablas para probar las reglas por fila de los archivos del expediente (subfase 1.6).
-- Cotejado en el proyecto el 8-oct-2026: las dos con reglas por fila encendidas y sin ninguna regla; anon,
-- authenticated y service_role con todos los permisos de tabla (las reglas deciden; service_role las salta); y
-- storage.foldername, inmutable. Lo que hace el servidor de Storage (subir, bajar, borrar) se prueba contra la nube.
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key,
  name text not null,
  owner uuid,
  owner_id text,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  owner_id text,
  metadata jsonb,
  version text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  last_accessed_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare
  _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1 : array_length(_parts, 1) - 1];
end
$$;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;

-- pgTAP, como en Supabase: en el esquema extensions
create extension pgtap with schema extensions;
set search_path to public, extensions;

-- Ayudantes de las pruebas: quién está «del otro lado» de la API en cada momento.
-- set_config('role', 'none') regresa primero a postgres: un rol de la API no puede cambiarse a otro.
create schema pruebas;
grant usage on schema pruebas to anon, authenticated, service_role;

-- Entra como un usuario de la app, con el token que le daría Supabase Auth (subfase 1.2):
--   aal: 'aal2' = ya pasó el segundo factor; 'aal1' = solo la contraseña; null = un token sin ese dato.
--   app_metadata: lo que solo escribe la llave de servicio, como {"contrasena_temporal": true}.
--   totp_hace: cuánto hace que tecleó su código (subfase 1.6). Va en «amr», como en el token de Supabase: cada forma
--     de entrar con su hora en segundos, la más reciente primero (supabase.com/docs/guides/auth/auth-mfa). Por omisión,
--     hace una hora: entró al empezar el día. Cerrar una nota pide que sea reciente (pruebas.recien_identificado).
create function pruebas.como(usuario uuid, aal text default 'aal2', app_metadata jsonb default '{}',
                             totp_hace interval default interval '1 hour')
returns void language plpgsql as $$
declare
  v_contrasena jsonb := jsonb_build_object('method', 'password',
                                           'timestamp', floor(extract(epoch from now() - interval '8 hours'))::bigint);
begin
  perform set_config('role', 'none', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object(
      'sub', usuario, 'role', 'authenticated', 'aal', aal, 'app_metadata', app_metadata,
      'amr', case
        when aal = 'aal2' then jsonb_build_array(
          jsonb_build_object('method', 'totp', 'timestamp', floor(extract(epoch from now() - totp_hace))::bigint),
          v_contrasena)
        when aal = 'aal1' then jsonb_build_array(v_contrasena)
      end))::text,
    true
  );
  perform set_config('role', 'authenticated', true);
end
$$;

-- Acaba de teclear su código (para cerrar una nota o un consentimiento: subfase 1.6)
create function pruebas.recien_identificado(usuario uuid, hace interval default interval '20 seconds')
returns void language sql as $$
  select pruebas.como(usuario, 'aal2', '{}', hace)
$$;

-- Sin sesión: lo que ve cualquiera con la llave pública
create function pruebas.como_anonimo() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end
$$;

-- De vuelta a postgres (el dueño de las tablas), para preparar datos a mitad de una prueba
create function pruebas.como_postgres() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end
$$;

-- Sube un archivo a Storage como lo haría su servidor con el token de quien esté «del otro lado»: un renglón en
-- storage.objects con su dueño, con los permisos y las reglas por fila de quien sube (subfase 1.6). Devuelve su id.
create function pruebas.subir(p_cubeta text, p_nombre text) returns uuid language plpgsql as $$
declare
  v_id uuid;
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata, version)
  values (p_cubeta, p_nombre, auth.uid(), auth.uid()::text,
          jsonb_build_object('mimetype', 'image/png', 'size', 2048), gen_random_uuid()::text)
  returning id into v_id;
  return v_id;
end
$$;

grant execute on all functions in schema pruebas to anon, authenticated, service_role;
