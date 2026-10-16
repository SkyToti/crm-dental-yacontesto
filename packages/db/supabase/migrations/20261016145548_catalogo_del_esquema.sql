-- El catálogo del esquema, para comparar la nube y producción con el código (F2.0, docs/PLAN-FASE-2.md;
-- docs/decisiones/0013).
--
-- La foto de lo que deciden las migraciones en nuestros esquemas (public, privado y clinico) y lo nuestro en Storage y en
-- Realtime: las tablas con sus reglas por fila, las columnas, las restricciones, los índices, las reglas, las funciones (si
-- corren con privilegios, su search_path y la huella de su cuerpo) y quién de la API las ejecuta, los permisos de los roles
-- de la API, los disparadores, los tipos, lo que viaja en vivo, la cubeta del expediente, las extensiones y lo que recibe por
-- omisión lo que se cree después. Ningún dato: solo el catálogo de PostgreSQL. packages/db/semilla/esquema.ts la corre en
-- PGlite, con las migraciones desde cero, y en la nube por la API, y compara las dos fotos renglón por renglón.
--
-- Solo la ejecuta la llave secreta, como public.reiniciar_la_demostracion(). Corre con los permisos de quien la llama: el
-- catálogo lo lee cualquier rol, así que no hace falta que corra con privilegios ni que viva en privado.

create function public.catalogo_del_esquema()
returns table (categoria text, clave text, definicion text)
language sql stable set search_path = ''
as $$
  with
  nuestros (esquema) as (values ('public'), ('privado'), ('clinico')),
  roles (rol) as (values ('anon'), ('authenticated'), ('service_role')),
  tablas as (
    select c.oid, n.nspname || '.' || c.relname as nombre, c.relkind, c.relrowsecurity, c.relforcerowsecurity
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname in (select esquema from nuestros) and c.relkind in ('r', 'p', 'v', 'm')
  ),
  funciones as (
    select p.oid, n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' as nombre
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in (select esquema from nuestros)
  )
  -- Los esquemas, y quién de la API entra o crea en cada uno
  select 'esquema', n.nspname::text, coalesce((
    select string_agg(r.rol || ':' || p.permiso, ' ' order by r.rol, p.permiso)
    from roles r cross join (values ('usage'), ('create')) p (permiso)
    where pg_catalog.has_schema_privilege(r.rol, n.oid, p.permiso)), 'nadie de la API')
  from pg_catalog.pg_namespace n
  where n.nspname in (select esquema from nuestros)
  union all
  select 'tabla', t.nombre,
         'tipo ' || t.relkind::text || ', reglas por fila ' || t.relrowsecurity::text || ', forzadas ' || t.relforcerowsecurity::text
  from tablas t
  union all
  select 'columna', t.nombre || '.' || a.attname,
         pg_catalog.format_type(a.atttypid, a.atttypmod)
         || case when a.attnotnull then ' not null' else '' end
         || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '')
         || case a.attgenerated when 's' then ' generada' when 'v' then ' virtual' else '' end
         || case a.attidentity when 'a' then ' identity always' when 'd' then ' identity by default' else '' end
  from tablas t
  join pg_catalog.pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
  left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  union all
  -- Sin las NOT NULL: PostgreSQL 18 las guarda también como restricción (contype 'n') y 17 no; ya van en su columna
  select 'restriccion', t.nombre || '.' || co.conname, pg_catalog.pg_get_constraintdef(co.oid)
  from tablas t join pg_catalog.pg_constraint co on co.conrelid = t.oid
  where co.contype <> 'n'
  union all
  select 'indice', t.nombre || '.' || i.relname, pg_catalog.pg_get_indexdef(i.oid)
  from tablas t join pg_catalog.pg_index x on x.indrelid = t.oid join pg_catalog.pg_class i on i.oid = x.indexrelid
  union all
  -- Las reglas por fila, también las de los archivos del expediente en Storage
  select 'regla', n.nspname || '.' || c.relname || ' · ' || p.polname,
         p.polcmd::text || case when p.polpermissive then ' permisiva' else ' restrictiva' end
         || ' para ' || (select string_agg(r.nombre, ',' order by r.nombre)
                         from (select case when o = 0 then 'public' else pg_catalog.pg_get_userbyid(o)::text end as nombre
                               from unnest(p.polroles) o) r)
         || coalesce(' usando ' || pg_catalog.pg_get_expr(p.polqual, p.polrelid), '')
         || coalesce(' revisa ' || pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')
  from pg_catalog.pg_policy p
  join pg_catalog.pg_class c on c.oid = p.polrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname in (select esquema from nuestros) or (n.nspname = 'storage' and c.relname in ('objects', 'buckets'))
  union all
  select 'funcion', f.nombre,
         case when p.prosecdef then 'definer' else 'invoker' end || ', ' || p.provolatile::text || ', ' || l.lanname
         || ', devuelve ' || pg_catalog.pg_get_function_result(p.oid)
         || ', ' || coalesce(array_to_string(p.proconfig, ' '), 'sin config')
         || ', cuerpo ' || md5(p.prosrc)
  from funciones f join pg_catalog.pg_proc p on p.oid = f.oid join pg_catalog.pg_language l on l.oid = p.prolang
  union all
  select 'ejecuta', f.nombre, coalesce((
    select string_agg(r.rol, ' ' order by r.rol) from roles r
    where pg_catalog.has_function_privilege(r.rol, f.oid, 'execute')), 'nadie de la API')
  from funciones f
  union all
  select 'permiso', t.nombre, coalesce((
    select string_agg(r.rol || ':' || p.permiso, ' ' order by r.rol, p.permiso)
    from roles r cross join (values ('select'), ('insert'), ('update'), ('delete'), ('truncate'), ('references'), ('trigger')) p (permiso)
    where pg_catalog.has_table_privilege(r.rol, t.oid, p.permiso)), 'nadie de la API')
  from tablas t
  union all
  -- Los permisos por columna que no vienen de la tabla entera («insert (empresa_id, nombre)», …)
  select 'permiso_columna', t.nombre || '.' || a.attname, x.lista
  from tablas t
  join pg_catalog.pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
  cross join lateral (
    select string_agg(r.rol || ':' || p.permiso, ' ' order by r.rol, p.permiso) as lista
    from roles r cross join (values ('select'), ('insert'), ('update'), ('references')) p (permiso)
    where pg_catalog.has_column_privilege(r.rol, t.oid, a.attnum, p.permiso)
      and not pg_catalog.has_table_privilege(r.rol, t.oid, p.permiso)
  ) x
  where x.lista is not null
  union all
  -- Los disparadores de nuestras tablas, y los nuestros en otras (el del expediente en storage.objects)
  select 'disparador', n.nspname || '.' || c.relname || ' · ' || g.tgname, pg_catalog.pg_get_triggerdef(g.oid)
  from pg_catalog.pg_trigger g
  join pg_catalog.pg_class c on c.oid = g.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where not g.tgisinternal and (n.nspname in (select esquema from nuestros) or g.tgfoid in (select oid from funciones))
  union all
  select 'tipo', n.nspname || '.' || y.typname,
         (select string_agg(e.enumlabel, ', ' order by e.enumsortorder) from pg_catalog.pg_enum e where e.enumtypid = y.oid)
  from pg_catalog.pg_type y join pg_catalog.pg_namespace n on n.oid = y.typnamespace
  where n.nspname in (select esquema from nuestros) and y.typtype = 'e'
  union all
  select 'realtime', pt.schemaname || '.' || pt.tablename,
         'insert ' || pb.pubinsert::text || ', update ' || pb.pubupdate::text || ', delete ' || pb.pubdelete::text
         || ', truncate ' || pb.pubtruncate::text
  from pg_catalog.pg_publication_tables pt join pg_catalog.pg_publication pb on pb.pubname = pt.pubname
  where pt.pubname = 'supabase_realtime'
  union all
  select 'cubeta', b.id,
         'publica ' || coalesce(b.public, false)::text || ', limite ' || coalesce(b.file_size_limit::text, 'ninguno')
         || ', tipos ' || coalesce(array_to_string(b.allowed_mime_types, ','), 'todos')
  from storage.buckets b
  union all
  select 'extension', e.extname::text, 'en ' || n.nspname
  from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname in ('btree_gist', 'pg_trgm', 'unaccent')
  union all
  -- Lo que recibe por omisión lo que se cree después: las migraciones corren como postgres (cimientos: nada expuesto)
  select 'por_omision',
         coalesce(n.nspname, '(todos los esquemas)') || ' · '
         || case d.defaclobjtype when 'r' then 'tablas' when 'S' then 'secuencias' when 'f' then 'funciones'
                                 when 'T' then 'tipos' when 'n' then 'esquemas' else d.defaclobjtype::text end,
         coalesce((
           select string_agg(x.quien || ':' || x.permiso, ' ' order by x.quien, x.permiso)
           from (select case when a.grantee = 0 then 'public' else pg_catalog.pg_get_userbyid(a.grantee)::text end as quien,
                        lower(a.privilege_type) as permiso
                 from pg_catalog.aclexplode(d.defaclacl) a) x
           where x.quien in ('public', 'anon', 'authenticated', 'service_role')), 'nadie de la API')
  from pg_catalog.pg_default_acl d left join pg_catalog.pg_namespace n on n.oid = d.defaclnamespace
  where pg_catalog.pg_get_userbyid(d.defaclrole) = 'postgres'
    and (d.defaclnamespace = 0 or n.nspname in (select esquema from nuestros))
$$;
comment on function public.catalogo_del_esquema() is
  'La foto del esquema (sin datos) para comparar la nube y producción con el código: packages/db/semilla/esquema.ts. '
  'Solo la llave secreta.';
revoke execute on function public.catalogo_del_esquema() from public, anon, authenticated;
grant execute on function public.catalogo_del_esquema() to service_role;
