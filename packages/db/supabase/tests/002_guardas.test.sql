-- Guardas del catálogo: lo que revisa el Asesor de Seguridad de Supabase, pero en cada `pnpm check` y sin
-- nube. Si alguien agrega una tabla o una función y olvida sus permisos, esto falla y dice cuál.
begin;
select plan(5);

select is_empty(
  $$select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity$$,
  'toda tabla de public tiene las reglas por fila encendidas'
);

select is_empty(
  $$select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
      and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
        or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))$$,
  'sin sesión no hay permiso sobre ninguna tabla ni vista de public'
);

select is_empty(
  $$select p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')$$,
  'sin sesión no se puede ejecutar ninguna función de public'
);

select is_empty(
  $$select p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) ajuste where ajuste like 'search_path=%')$$,
  'toda función SECURITY DEFINER de public fija su search_path'
);

-- Lo que authenticated puede ejecutar es una lista cerrada: cada función nueva se agrega aquí a propósito
select is_empty(
  $$select p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname not in ('mis_empresas')$$,
  'authenticated solo ejecuta las funciones de la lista'
);

select * from finish();
rollback;
