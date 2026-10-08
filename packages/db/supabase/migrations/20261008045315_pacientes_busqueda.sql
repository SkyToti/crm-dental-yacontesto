-- Buscar pacientes y avisar de duplicados (subfase 1.3, docs/PLAN-FASE-1.md; docs/decisiones/0007).
--
-- Las dos corren con los permisos de quien las llama (SECURITY INVOKER): las reglas por fila de pacientes deciden
-- qué ve cada quien, y con ellas la sesión completa. Dueño, doctor y recepción, los de su empresa; el asistente de
-- WhatsApp, alguien con solo la contraseña o con la temporal: nada. No hay permisos nuevos: es la matriz.
--
-- La búsqueda perdona errores de dedo y acentos con pg_trgm sobre nombre_busqueda (el nombre sin acentos y en
-- minúsculas) y su índice de trigramas. El umbral es el de fábrica, 0.6: la nube no deja fijar otro dentro de una
-- función («permission denied to set parameter», 7-oct-2026), y sin el índice tarda unas 8 veces más (medido en
-- PGlite con 20,000 nombres: 8 a 26 ms con él, 100 a 210 ms sin él).

-- Por palabras, en cualquier orden y todas deben coincidir; por teléfono (4 dígitos o más, si no trae letras);
-- y por CURP exacta. Lo que coincide mejor va primero: la CURP, luego el teléfono, luego el nombre más parecido.
-- Devuelve filas de pacientes, así que la app elige sus columnas igual que en una tabla.
create function public.buscar_pacientes(p_empresa uuid, p_texto text, p_cuantos integer default 30)
  returns setof public.pacientes
  language sql stable security invoker set search_path = ''
as $$
  with consulta as (
    select
      -- solo letras, dígitos y espacios: lo demás separa palabras (y ningún comodín llega a un LIKE)
      privado.normalizar(regexp_replace(coalesce(p_texto, ''), '[^[:alnum:]]+', ' ', 'g')) as texto,
      case when coalesce(p_texto, '') !~ '[[:alpha:]]'
        then regexp_replace(coalesce(p_texto, ''), '[^0-9]', '', 'g') else '' end as digitos,
      upper(regexp_replace(coalesce(p_texto, ''), '\s', '', 'g')) as curp
  ),
  palabras as (
    select distinct w from consulta c, unnest(string_to_array(c.texto, ' ')) as w where char_length(w) >= 2
  ),
  por_nombre as (
    select p.id, sum(extensions.word_similarity(pal.w, p.nombre_busqueda)) as puntos
    from palabras pal
    join public.pacientes p on p.empresa_id = p_empresa and pal.w operator(extensions.<%) p.nombre_busqueda
    group by p.id
    having count(*) = (select count(*) from palabras)
  ),
  por_telefono as (
    select p.id, 100::real as puntos
    from public.pacientes p, consulta c
    where p.empresa_id = p_empresa and char_length(c.digitos) >= 4 and p.telefono like '%' || c.digitos || '%'
  ),
  por_curp as (
    select p.id, 1000::real as puntos
    from public.pacientes p, consulta c
    where p.empresa_id = p_empresa and p.curp = c.curp
  ),
  encontrados as (
    select t.id, max(t.puntos) as puntos
    from (select * from por_nombre union all select * from por_telefono union all select * from por_curp) t
    group by t.id
  )
  select p.*
  from encontrados e
  join public.pacientes p on p.id = e.id
  order by e.puntos desc, p.nombre_busqueda, p.id
  limit least(greatest(coalesce(p_cuantos, 30), 1), 100)
$$;
comment on function public.buscar_pacientes(uuid, text, integer) is
  'Busca en los pacientes de una empresa por nombre (perdona errores y acentos), teléfono o CURP. Con los permisos '
  'de quien llama: el asistente, con aal1 o con la contraseña temporal no encuentra a nadie.';

-- Quiénes de la empresa ya tienen el teléfono o la CURP de cada candidato: uno al dar de alta, miles al importar.
-- Cada candidato es {n, nombre, telefono, curp}; n regresa tal cual, para saber de quién es cada coincidencia. Una
-- coincidencia sale una vez, por CURP si coincide por las dos. mismo_nombre: el mismo nombre sin acentos, mayúsculas
-- ni espacios de más (los hermanos comparten apellidos y el celular de la mamá: el teléfono solo no basta).
-- p_excepto: el paciente que se está editando, que no es duplicado de sí mismo.
create function public.posibles_duplicados(p_empresa uuid, p_candidatos jsonb, p_excepto uuid default null)
  returns table (n integer, paciente_id uuid, nombre text, por text, mismo_nombre boolean)
  language sql stable security invoker set search_path = ''
as $$
  with c as (
    select *
    from jsonb_to_recordset(case jsonb_typeof(p_candidatos) when 'array' then p_candidatos else '[]'::jsonb end)
      as c (n integer, nombre text, telefono text, curp text)
  ),
  coincidencias as (
    select c.n, p.id, p.nombre, 'curp' as por, 1 as orden, privado.normalizar(c.nombre) = p.nombre_busqueda as mismo
    from c join public.pacientes p on p.empresa_id = p_empresa and p.curp = upper(btrim(c.curp))
    union all
    select c.n, p.id, p.nombre, 'telefono', 2, privado.normalizar(c.nombre) = p.nombre_busqueda
    from c join public.pacientes p on p.empresa_id = p_empresa and p.telefono = btrim(c.telefono)
  )
  select distinct on (x.n, x.id) x.n, x.id, x.nombre, x.por, coalesce(x.mismo, false)
  from coincidencias x
  where x.id is distinct from p_excepto
  order by x.n, x.id, x.orden
$$;
comment on function public.posibles_duplicados(uuid, jsonb, uuid) is
  'Los pacientes de una empresa que ya tienen el teléfono o la CURP de cada candidato, y si el nombre es el mismo. '
  'Con los permisos de quien llama.';

grant execute on function public.buscar_pacientes(uuid, text, integer), public.posibles_duplicados(uuid, jsonb, uuid)
  to authenticated;
