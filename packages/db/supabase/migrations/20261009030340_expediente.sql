-- El expediente se escribe (subfase 1.6, docs/PLAN-FASE-1.md; docs/decisiones/0010).
--
-- Los apartados salen del texto oficial, abierto en dof.gob.mx el 8-oct-2026. La NOM-004-SSA3-2012 (DOF 15-oct-2012), en
-- su 5.15, manda el expediente odontológico de un consultorio independiente a la NOM-013; la NOM-013-SSA2-2015 (DOF
-- 23-nov-2016) da en su capítulo 9 la historia clínica (9.2), la nota de evolución (9.3) y el consentimiento (9.6).
--
-- 1. La historia clínica, por secciones: la lista cerrada de los apartados de 9.2. Guardar una sección agrega su versión
--    siguiente; si otro la guardó después de que la abrieron, contesta que cambió (40001) en vez de pisarla.
-- 2. El odontograma son eventos, en notación FDI: cada uno pone o quita una marca en una zona (pieza y cara), con un orden
--    propio para reconstruirlo sin revolver los de un mismo instante. El de una fecha es lo anotado hasta ese día.
-- 3. Las notas llevan además los campos de 9.3. Su autor la cierra volviéndose a identificar: el token de Supabase dice
--    en «amr» a qué hora tecleó su segundo factor, y la base pide que haya sido hace menos de 2 minutos (28000 si no).
--    No es firma electrónica avanzada. El borrador propio se puede descartar; la cerrada sigue sin cambiar.
-- 4. Las firmas con el dedo (el paciente o su representante, y los testigos) son PNG en la cubeta privada «expediente» de
--    Storage, en <empresa>/<paciente>/<firma>.png, y su renglón en clinico.firmas lleva su huella SHA-256. Sube un doctor
--    de esa empresa; baja quien abrió ese expediente hace menos de 10 minutos (así cada archivo visto cuelga de su
--    renglón en consultas) o quien lo acaba de subir; nadie cambia ni borra, ni con la llave maestra.
-- 5. El consentimiento: lo que pide 9.6.9, la firma del paciente o de su representante y uno o dos testigos (9.6.9.11
--    pide uno; el modelo del Apéndice B trae dos renglones), y el doctor con su código.
-- 6. La app entra por envolturas en public, con los permisos de quien llama (la API no alcanza privado, que es donde
--    viven las que corren con privilegios): la revisión del puesto y el renglón en consultas siguen en privado.

-- ── 1. La historia clínica, por secciones ────────────────────────────────────────────────────────────

alter table clinico.historia_clinica
  add constraint historia_clinica_seccion_de_la_nom check (seccion in (
    'identificacion',    -- 9.1.3: sexo, domicilio y lugar de residencia (nombre y edad vienen de la ficha)
    'motivo',            -- 9.2.2: padecimiento actual, el motivo de la consulta en palabras del paciente
    'factores_riesgo',   -- 9.2.2.1
    'heredofamiliares',  -- 9.2.2.2
    'patologicos',       -- 9.2.2.3 y 9.2.2.4: antecedentes personales patológicos y padecimientos previos
    'no_patologicos',    -- 9.2.2.5
    'aparatos_sistemas', -- 9.2.2.6
    'exploracion',       -- 9.2.2.7: cavidad bucal, cabeza, cuello, signos vitales, peso y talla
    'estudios',          -- 9.2.2.10
    'diagnostico',       -- 9.2.2.11 (con la Clasificación Internacional de Enfermedades) y el pronóstico
    'plan')),            -- 9.2.2.12
  add constraint historia_clinica_datos_tamano check (char_length(datos::text) <= 20000);
comment on column clinico.historia_clinica.seccion is
  'Un apartado de la historia clínica de la NOM-013-SSA2-2015 (9.2). El odontograma (9.2.2.8) es su propia tabla.';

-- La versión más reciente de cada apartado hasta una fecha (por omisión, hasta ahora)
drop function privado.leer_historia(uuid);
create function privado.leer_historia(p_paciente uuid, p_hasta timestamptz default null)
  returns table (seccion text, version integer, datos jsonb, escrita_por uuid, escrita_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'historia');
begin
  return query
    select distinct on (h.seccion) h.seccion, h.version, h.datos, h.escrita_por, h.escrita_en
    from clinico.historia_clinica h
    where h.empresa_id = v_empresa and h.paciente_id = p_paciente and h.escrita_en <= coalesce(p_hasta, now())
    order by h.seccion, h.version desc;
end
$$;

-- Un doctor guarda una sección: la versión siguiente de la que vio (0 si no había). Devuelve la versión nueva.
create function privado.guardar_historia(p_paciente uuid, p_seccion text, p_datos jsonb, p_version_vista integer)
  returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_actual integer;
begin
  select p.empresa_id into v_empresa from public.pacientes p where p.id = p_paciente;
  if privado.doctor_en(v_empresa) is null then
    raise exception 'solo escribe en el expediente quien tiene su ficha de doctor en la empresa del paciente'
      using errcode = '42501';
  end if;
  -- Dos que guardan la misma sección a la vez van en fila: el segundo ve la versión del primero y contesta «cambió»
  perform pg_advisory_xact_lock(hashtextextended(p_paciente::text || '/' || coalesce(p_seccion, ''), 0));
  select coalesce(max(h.version), 0) into v_actual
  from clinico.historia_clinica h where h.paciente_id = p_paciente and h.seccion = p_seccion;
  if v_actual is distinct from p_version_vista then
    raise exception 'la sección cambió: alguien la guardó después de que la abriste' using errcode = '40001',
      hint = 'Vuelve a abrirla: ya va en la versión ' || v_actual || '.';
  end if;
  insert into clinico.historia_clinica (empresa_id, paciente_id, seccion, version, datos, escrita_por)
  values (v_empresa, p_paciente, p_seccion, v_actual + 1, p_datos, (select auth.uid()));
  return v_actual + 1;
end
$$;

-- ── 2. El odontograma ────────────────────────────────────────────────────────────────────────────────

alter table clinico.odontograma
  add column orden bigint generated always as identity,
  add column accion text not null default 'marca' check (accion in ('marca', 'quita'));
comment on column clinico.odontograma.orden is
  'El orden en que se anotó: dos marcas del mismo instante (la misma transacción) no se revuelven al reconstruirlo.';
comment on column clinico.odontograma.accion is
  'marca: la zona (pieza y cara) queda con este hallazgo · quita: la zona queda limpia (corrige una marca). De cada zona '
  'cuenta su último evento: así se reconstruye el odontograma de cualquier fecha.';

-- Los eventos hasta una fecha (por omisión, hasta ahora), en su orden
drop function privado.leer_odontograma(uuid, timestamptz);
create function privado.leer_odontograma(p_paciente uuid, p_hasta timestamptz default null)
  returns table (id uuid, orden bigint, pieza smallint, cara text, hallazgo text, estado text, accion text,
                 sucursal_id uuid, doctor_id uuid, autor_id uuid, registrado_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'odontograma');
begin
  return query
    select o.id, o.orden, o.pieza, o.cara, o.hallazgo, o.estado, o.accion, o.sucursal_id, o.doctor_id, o.autor_id,
           o.registrado_en
    from clinico.odontograma o
    where o.empresa_id = v_empresa and o.paciente_id = p_paciente and o.registrado_en <= coalesce(p_hasta, now())
    order by o.orden;
end
$$;

-- Un doctor anota de un jalón (de 1 a 64 eventos), en una de sus sucursales. Devuelve lo anotado, en su orden.
create function privado.anotar_odontograma(p_paciente uuid, p_sucursal uuid, p_marcas jsonb)
  returns table (id uuid, orden bigint, pieza smallint, cara text, hallazgo text, estado text, accion text,
                 registrado_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_doctor uuid;
begin
  select p.empresa_id into v_empresa from public.pacientes p where p.id = p_paciente;
  v_doctor := privado.doctor_en(v_empresa);
  if v_doctor is null then
    raise exception 'solo escribe en el expediente quien tiene su ficha de doctor en la empresa del paciente'
      using errcode = '42501';
  end if;
  if p_sucursal is null or p_sucursal not in (select privado.sucursales_como('{dueno,doctor}')) then
    raise exception 'esa sucursal no es de las suyas' using errcode = '42501';
  end if;
  if p_marcas is null or jsonb_typeof(p_marcas) <> 'array' or jsonb_array_length(p_marcas) not between 1 and 64 then
    raise exception 'las marcas van en una lista de 1 a 64' using errcode = '22023';
  end if;
  return query
    with nuevas as (
      insert into clinico.odontograma as o (empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, pieza, cara,
                                            hallazgo, estado, accion)
      select v_empresa, p_paciente, p_sucursal, v_doctor, (select auth.uid()), (m.valor ->> 'pieza')::smallint,
             m.valor ->> 'cara', m.valor ->> 'hallazgo', m.valor ->> 'estado', coalesce(m.valor ->> 'accion', 'marca')
      from jsonb_array_elements(p_marcas) with ordinality as m (valor, n)
      order by m.n
      returning o.id, o.orden, o.pieza, o.cara, o.hallazgo, o.estado, o.accion, o.registrado_en
    )
    select x.id, x.orden, x.pieza, x.cara, x.hallazgo, x.estado, x.accion, x.registrado_en from nuevas x order by x.orden;
end
$$;

-- ── 3. Las notas ─────────────────────────────────────────────────────────────────────────────────────

alter table clinico.notas
  add column datos jsonb not null default '{}' check (jsonb_typeof(datos) = 'object' and char_length(datos::text) <= 20000),
  add column identificado_en timestamptz,
  add constraint notas_cerrada_con_su_codigo check ((estado = 'cerrada') = (identificado_en is not null));
comment on column clinico.notas.texto is 'La evolución y actualización del cuadro clínico (NOM-013-SSA2-2015, 9.3.2).';
comment on column clinico.notas.datos is
  'Lo demás de 9.3: la actividad realizada (9.3.1), los signos vitales (9.3.3), diagnóstico, pronóstico y plan (9.3.4), '
  'los estudios (9.3.5) y el tratamiento con sus indicaciones (9.3.6).';
comment on column clinico.notas.identificado_en is
  'La hora en que su autor tecleó su código para cerrarla (el «amr» del token de Supabase). No es firma electrónica avanzada.';

-- La hora a la que quien llama tecleó su segundo factor, si fue hace menos de 2 minutos; vacía si no. La da el token de
-- Supabase: «amr» trae cada forma de entrar con su hora (supabase.com/docs/guides/auth/auth-mfa). Un reloj adelantado
-- hasta 1 minuto se acepta. Interna.
create function privado.identificado_hace_poco() returns timestamptz
  language sql stable set search_path = ''
as $$
  select max(to_timestamp((e ->> 'timestamp')::double precision))
  from jsonb_array_elements(
         case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array' then (select auth.jwt()) -> 'amr' else '[]' end) e
  where e ->> 'method' = 'totp' and jsonb_typeof(e -> 'timestamp') = 'number'
    and to_timestamp((e ->> 'timestamp')::double precision) between now() - interval '2 minutes' and now() + interval '1 minute'
$$;

-- Las notas cerradas (y sus adendas) y los borradores propios, con sus campos y sus firmas
drop function privado.leer_notas(uuid);
create function privado.leer_notas(p_paciente uuid)
  returns table (id uuid, sucursal_id uuid, doctor_id uuid, autor_id uuid, adenda_de uuid, texto text, datos jsonb,
                 estado text, creada_en timestamptz, cerrada_en timestamptz, identificado_en timestamptz, firmas jsonb)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'notas');
begin
  return query
    select n.id, n.sucursal_id, n.doctor_id, n.autor_id, n.adenda_de, n.texto, n.datos, n.estado, n.creada_en,
           n.cerrada_en, n.identificado_en,
           coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'quien', f.quien, 'nombre', f.nombre,
                                                         'parentesco', f.parentesco, 'archivo', f.archivo,
                                                         'huella', f.huella, 'firmada_en', f.firmada_en)
                                      order by f.firmada_en, f.id)
                     from clinico.firmas f where f.paciente_id = n.paciente_id and f.nota_id = n.id), '[]'::jsonb)
    from clinico.notas n
    where n.empresa_id = v_empresa and n.paciente_id = p_paciente
      and (n.estado = 'cerrada' or n.autor_id = (select auth.uid()))
    order by n.creada_en, n.id;
end
$$;

-- Un doctor empieza una nota, o la adenda de una nota cerrada, en borrador. Devuelve su id.
drop function privado.escribir_nota(uuid, uuid, text, uuid);
create function privado.escribir_nota(p_paciente uuid, p_sucursal uuid, p_texto text, p_adenda_de uuid default null,
                                      p_datos jsonb default null)
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_doctor uuid;
  v_id uuid;
begin
  select p.empresa_id into v_empresa from public.pacientes p where p.id = p_paciente;
  v_doctor := privado.doctor_en(v_empresa);
  if v_doctor is null then
    raise exception 'solo escribe en el expediente quien tiene su ficha de doctor en la empresa del paciente'
      using errcode = '42501';
  end if;
  if p_sucursal is null or p_sucursal not in (select privado.sucursales_como('{dueno,doctor}')) then
    raise exception 'esa sucursal no es de las suyas' using errcode = '42501';
  end if;
  if p_adenda_de is not null and not exists (
    select 1 from clinico.notas n
    where n.id = p_adenda_de and n.paciente_id = p_paciente and n.estado = 'cerrada'
  ) then
    raise exception 'la adenda va sobre una nota cerrada del mismo paciente';
  end if;
  insert into clinico.notas (empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, adenda_de, texto, datos)
  values (v_empresa, p_paciente, p_sucursal, v_doctor, (select auth.uid()), p_adenda_de, p_texto, coalesce(p_datos, '{}'))
  returning id into v_id;
  return v_id;
end
$$;

-- Su autor corrige una nota mientras sigue en borrador. Sin campos, los campos se quedan como estaban.
drop function privado.editar_nota(uuid, text);
create function privado.editar_nota(p_nota uuid, p_texto text, p_datos jsonb default null) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update clinico.notas n set texto = p_texto, datos = coalesce(p_datos, n.datos)
  where n.id = p_nota and n.autor_id = (select auth.uid()) and privado.doctor_en(n.empresa_id) is not null;
  if not found then
    raise exception 'solo su autor edita una nota' using errcode = '42501';
  end if;
end
$$;

-- Su autor descarta su borrador (queda en la bitácora, sin su contenido). Una cerrada no: lo impide su disparador.
create function privado.descartar_nota(p_nota uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  delete from clinico.notas n
  where n.id = p_nota and n.autor_id = (select auth.uid()) and privado.doctor_en(n.empresa_id) is not null;
  if not found then
    raise exception 'solo su autor descarta su borrador' using errcode = '42501';
  end if;
end
$$;

-- ── 4. Las firmas, sus archivos en Storage y sus reglas ──────────────────────────────────────────────

alter table clinico.consentimientos
  drop column archivo,
  add column contenido jsonb not null
    check (jsonb_typeof(contenido) = 'object' and char_length(contenido::text) <= 30000),
  add column identificado_en timestamptz not null,
  add constraint consentimientos_tratamiento_largo check (char_length(tratamiento) <= 200),
  add constraint consentimientos_paciente_id_id_key unique (paciente_id, id);
comment on column clinico.consentimientos.contenido is
  'Lo que pide la NOM-013-SSA2-2015 (9.6.9): la descripción y los objetivos, los riesgos, los beneficios, las '
  'alternativas, el curso sin tratamiento y el lugar; y el texto de las cláusulas tal como lo leyó el paciente.';
comment on column clinico.consentimientos.identificado_en is
  'La hora en que el doctor tecleó su código para guardarlo. No es firma electrónica avanzada.';

create table clinico.firmas (
  -- lo pone la app: es el nombre de su imagen en la cubeta «expediente», <empresa>/<paciente>/<id>.png
  id uuid primary key,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  paciente_id uuid not null,
  -- de qué documento es: una nota de evolución o un consentimiento
  nota_id uuid,
  consentimiento_id uuid,
  quien text not null check (quien in ('paciente', 'representante', 'testigo')),
  nombre text not null check (btrim(nombre) <> '' and char_length(nombre) <= 120),
  parentesco text check (btrim(parentesco) <> '' and char_length(parentesco) <= 60),
  archivo text not null,
  -- SHA-256 de la imagen: con ella se comprueba que el archivo es el mismo que se firmó
  huella text not null check (huella ~ '^[0-9a-f]{64}$'),
  subida_por uuid not null,
  firmada_en timestamptz not null default now(),
  check ((nota_id is null) <> (consentimiento_id is null)),
  check (quien = 'representante' or parentesco is null),
  check (archivo = empresa_id::text || '/' || paciente_id::text || '/' || id::text || '.png'),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  foreign key (paciente_id, nota_id) references clinico.notas (paciente_id, id),
  -- las firmas se guardan antes que su consentimiento, en la misma transacción: después ya no se le agregan
  foreign key (paciente_id, consentimiento_id) references clinico.consentimientos (paciente_id, id)
    deferrable initially deferred
);
comment on table clinico.firmas is
  'Las firmas con el dedo del paciente (o su representante) y de los testigos, de una nota o de un consentimiento. '
  'Su imagen vive en Storage (cubeta «expediente»). Solo crece.';
create index firmas_nota_idx on clinico.firmas (paciente_id, nota_id);
create index firmas_consentimiento_idx on clinico.firmas (paciente_id, consentimiento_id);

-- Una firma entra con su documento y nunca después: la de una nota, mientras sigue en borrador (cerrar_nota la guarda y
-- enseguida la cierra); la de un consentimiento, antes de que exista (firmar_consentimiento las guarda primero).
create function privado.cuidar_firma() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.nota_id is not null and not exists (
    select 1 from clinico.notas n where n.id = new.nota_id and n.paciente_id = new.paciente_id and n.estado = 'borrador'
  ) then
    raise exception 'la nota ya está cerrada: no se le agregan firmas' using hint = 'La firma se pone al cerrarla.';
  end if;
  if new.consentimiento_id is not null and exists (
    select 1 from clinico.consentimientos c where c.id = new.consentimiento_id
  ) then
    raise exception 'el consentimiento ya está guardado: no se le agregan firmas';
  end if;
  return new;
end
$$;
create trigger cuidar_firma before insert on clinico.firmas
  for each row execute function privado.cuidar_firma();
create trigger no_se_cambia before update or delete on clinico.firmas
  for each row execute function privado.no_se_cambia();
create trigger no_se_vacia before truncate on clinico.firmas
  for each statement execute function privado.no_se_cambia();
create trigger bitacora after insert or update or delete on clinico.firmas
  for each row execute function privado.anotar_en_bitacora('id', 'sin_valores');
alter table clinico.firmas enable row level security;
create policy "solo por las funciones del expediente" on clinico.firmas
  as restrictive for all to public using (false) with check (false);

-- La cubeta: privada, solo PNG de hasta 300 KB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expediente', 'expediente', false, 307200, array['image/png']);

-- Sube un doctor de la empresa del paciente, a <empresa>/<paciente>/<firma>.png (con la sesión completa: doctor_en)
create function privado.puede_subir_al_expediente(p_nombre text) returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  v_partes text[] := string_to_array(p_nombre, '/');
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if coalesce(array_length(v_partes, 1), 0) <> 3 or v_partes[1] !~ v_uuid or v_partes[2] !~ v_uuid
     or v_partes[3] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$' then
    return false;
  end if;
  return privado.doctor_en(v_partes[1]::uuid) is not null
    and exists (select 1 from public.pacientes p where p.empresa_id = v_partes[1]::uuid and p.id = v_partes[2]::uuid);
end
$$;

-- Baja el dueño o un doctor de esa empresa que abrió ese expediente hace menos de 10 minutos (su renglón en consultas),
-- o quien lo subió hace menos de 5 (mientras lo guarda)
create function privado.puede_ver_del_expediente(p_nombre text, p_subido_por text, p_subido_en timestamptz)
  returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  v_partes text[] := string_to_array(p_nombre, '/');
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_empresa uuid;
  v_paciente uuid;
  v_puesto public.puesto;
begin
  if coalesce(array_length(v_partes, 1), 0) <> 3 or v_partes[1] !~ v_uuid or v_partes[2] !~ v_uuid then
    return false;
  end if;
  v_empresa := v_partes[1]::uuid;
  v_paciente := v_partes[2]::uuid;
  v_puesto := privado.puesto_en(v_empresa);
  if v_puesto is null or v_puesto not in ('dueno', 'doctor') then
    return false;
  end if;
  return (p_subido_por = (select auth.uid())::text and p_subido_en > now() - interval '5 minutes')
    or exists (select 1 from public.consultas c
               where c.paciente_id = v_paciente and c.empresa_id = v_empresa and c.usuario_id = (select auth.uid())
                 and c.en > now() - interval '10 minutes');
end
$$;

create policy "el doctor sube firmas al expediente de sus pacientes" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'expediente' and privado.puede_subir_al_expediente(name));
create policy "quien abrió el expediente ve sus firmas" on storage.objects
  for select to authenticated
  using (bucket_id = 'expediente' and privado.puede_ver_del_expediente(name, owner_id, created_at));

-- Nadie cambia ni borra un archivo del expediente, ni con la llave maestra: solo pueden cambiar sus datos de servicio
-- (metadata, las fechas de uso), que pone el servidor de Storage
create function privado.archivo_del_expediente_no_cambia() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if old.bucket_id is distinct from 'expediente' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE'
     or (to_jsonb(new) - '{metadata,updated_at,last_accessed_at,user_metadata}'::text[])
        is distinct from (to_jsonb(old) - '{metadata,updated_at,last_accessed_at,user_metadata}'::text[]) then
    raise exception 'los archivos del expediente no se cambian ni se borran' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger expediente_no_cambia before update or delete on storage.objects
  for each row execute function privado.archivo_del_expediente_no_cambia();

-- Guarda las firmas de un documento: cada una ya debe estar subida a Storage, por quien llama. Interna.
create function privado.guardar_firmas(p_empresa uuid, p_paciente uuid, p_firmas jsonb, p_nota uuid,
                                       p_consentimiento uuid)
  returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  f record;
  v_archivo text;
begin
  for f in
    select x.id, x.quien, x.nombre, x.parentesco, x.huella
    from jsonb_to_recordset(p_firmas) as x (id uuid, quien text, nombre text, parentesco text, huella text)
  loop
    v_archivo := p_empresa::text || '/' || p_paciente::text || '/' || f.id::text || '.png';
    if not exists (select 1 from storage.objects o where o.bucket_id = 'expediente' and o.name = v_archivo) then
      raise exception 'la imagen de la firma no está en el expediente: primero se sube' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o
                   where o.bucket_id = 'expediente' and o.name = v_archivo and o.owner_id = (select auth.uid())::text) then
      raise exception 'esa imagen de firma la subió alguien más' using errcode = '42501';
    end if;
    insert into clinico.firmas (id, empresa_id, paciente_id, nota_id, consentimiento_id, quien, nombre, parentesco,
                                archivo, huella, subida_por)
    values (f.id, p_empresa, p_paciente, p_nota, p_consentimiento, f.quien, btrim(f.nombre), nullif(btrim(f.parentesco), ''),
            v_archivo, f.huella, (select auth.uid()));
  end loop;
end
$$;

-- Su autor la cierra con su código recién tecleado y, si estaba, con la firma del paciente o de su representante
-- (NOM-013-SSA2-2015, 9.3.7). Desde ahí no cambia. Devuelve la hora del cierre.
drop function privado.cerrar_nota(uuid);
create function privado.cerrar_nota(p_nota uuid, p_firma jsonb default null) returns timestamptz
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_paciente uuid;
  v_autor uuid;
  v_identificado timestamptz;
begin
  select n.empresa_id, n.paciente_id, n.autor_id into v_empresa, v_paciente, v_autor from clinico.notas n where n.id = p_nota;
  if v_autor is distinct from (select auth.uid()) or privado.doctor_en(v_empresa) is null then
    raise exception 'solo su autor cierra una nota' using errcode = '42501';
  end if;
  v_identificado := privado.identificado_hace_poco();
  if v_identificado is null then
    raise exception 'para cerrar la nota, vuelve a poner tu código' using errcode = '28000',
      hint = 'Cerrar pide el código de tu app, tecleado hace menos de 2 minutos.';
  end if;
  if p_firma is not null then
    if jsonb_typeof(p_firma) <> 'object' or coalesce(p_firma ->> 'quien', '') not in ('paciente', 'representante') then
      raise exception 'la nota la firma el paciente o su representante (NOM-013-SSA2-2015, 9.3.7)' using errcode = '22023';
    end if;
    perform privado.guardar_firmas(v_empresa, v_paciente, jsonb_build_array(p_firma), p_nota, null);
  end if;
  update clinico.notas n set estado = 'cerrada', cerrada_en = now(), identificado_en = v_identificado
  where n.id = p_nota;
  return now();
end
$$;

-- ── 5. El consentimiento ─────────────────────────────────────────────────────────────────────────────

-- Con sus firmas y su contenido
drop function privado.leer_consentimientos(uuid);
create function privado.leer_consentimientos(p_paciente uuid)
  returns table (id uuid, sucursal_id uuid, doctor_id uuid, autor_id uuid, tratamiento text, contenido jsonb,
                 firmado_en timestamptz, identificado_en timestamptz, firmas jsonb)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'consentimientos');
begin
  return query
    select c.id, c.sucursal_id, c.doctor_id, c.autor_id, c.tratamiento, c.contenido, c.firmado_en, c.identificado_en,
           coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'quien', f.quien, 'nombre', f.nombre,
                                                         'parentesco', f.parentesco, 'archivo', f.archivo,
                                                         'huella', f.huella, 'firmada_en', f.firmada_en)
                                      order by f.firmada_en, f.id)
                     from clinico.firmas f where f.paciente_id = c.paciente_id and f.consentimiento_id = c.id), '[]'::jsonb)
    from clinico.consentimientos c
    where c.empresa_id = v_empresa and c.paciente_id = p_paciente
    order by c.firmado_en, c.id;
end
$$;

-- Un doctor, con su código recién tecleado, guarda el consentimiento con lo que pide 9.6.9 y sus firmas: el paciente o
-- su representante, y uno o dos testigos. Devuelve su id.
create function privado.firmar_consentimiento(p_paciente uuid, p_sucursal uuid, p_tratamiento text, p_contenido jsonb,
                                              p_firmas jsonb)
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_doctor uuid;
  v_identificado timestamptz;
  v_id uuid := gen_random_uuid();
begin
  select p.empresa_id into v_empresa from public.pacientes p where p.id = p_paciente;
  v_doctor := privado.doctor_en(v_empresa);
  if v_doctor is null then
    raise exception 'solo escribe en el expediente quien tiene su ficha de doctor en la empresa del paciente'
      using errcode = '42501';
  end if;
  if p_sucursal is null or p_sucursal not in (select privado.sucursales_como('{dueno,doctor}')) then
    raise exception 'esa sucursal no es de las suyas' using errcode = '42501';
  end if;
  v_identificado := privado.identificado_hace_poco();
  if v_identificado is null then
    raise exception 'para guardar el consentimiento, vuelve a poner tu código' using errcode = '28000',
      hint = 'Guardarlo pide el código de tu app, tecleado hace menos de 2 minutos.';
  end if;
  if p_contenido is null or jsonb_typeof(p_contenido) <> 'object'
     or exists (select 1 from unnest(array['descripcion', 'riesgos', 'beneficios', 'alternativas', 'sin_tratamiento',
                                           'lugar']) k
                where jsonb_typeof(p_contenido -> k) is distinct from 'string' or btrim(p_contenido ->> k) = '')
     or jsonb_typeof(p_contenido -> 'clausulas') is distinct from 'array'
     or jsonb_array_length(p_contenido -> 'clausulas') = 0 then
    raise exception 'al consentimiento le falta algo de lo que pide la NOM-013-SSA2-2015 (9.6.9)' using errcode = '22023';
  end if;
  if p_firmas is null or jsonb_typeof(p_firmas) <> 'array'
     or (select count(*) from jsonb_array_elements(p_firmas) e where e ->> 'quien' in ('paciente', 'representante')) <> 1
     or (select count(*) from jsonb_array_elements(p_firmas) e where e ->> 'quien' = 'testigo') not between 1 and 2
     or exists (select 1 from jsonb_array_elements(p_firmas) e
                where coalesce(e ->> 'quien', '') not in ('paciente', 'representante', 'testigo')) then
    raise exception 'el consentimiento lo firman el paciente o su representante y un testigo (NOM-013-SSA2-2015, 9.6.9.11)'
      using errcode = '22023';
  end if;
  perform privado.guardar_firmas(v_empresa, p_paciente, p_firmas, null, v_id);
  insert into clinico.consentimientos (id, empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, tratamiento,
                                       contenido, identificado_en)
  values (v_id, v_empresa, p_paciente, p_sucursal, v_doctor, (select auth.uid()), btrim(p_tratamiento), p_contenido,
          v_identificado);
  return v_id;
end
$$;

-- ── 6. Las envolturas: la puerta de la app ───────────────────────────────────────────────────────────
-- Con los permisos de quien llama: lo que decide quién entra es la revisión del puesto de las de privado.

create function public.leer_historia(p_paciente uuid, p_hasta timestamptz default null)
  returns table (seccion text, version integer, datos jsonb, escrita_por uuid, escrita_en timestamptz)
  language sql security invoker set search_path = ''
as $$ select * from privado.leer_historia(p_paciente, p_hasta) $$;

create function public.leer_notas(p_paciente uuid)
  returns table (id uuid, sucursal_id uuid, doctor_id uuid, autor_id uuid, adenda_de uuid, texto text, datos jsonb,
                 estado text, creada_en timestamptz, cerrada_en timestamptz, identificado_en timestamptz, firmas jsonb)
  language sql security invoker set search_path = ''
as $$ select * from privado.leer_notas(p_paciente) $$;

create function public.leer_odontograma(p_paciente uuid, p_hasta timestamptz default null)
  returns table (id uuid, orden bigint, pieza smallint, cara text, hallazgo text, estado text, accion text,
                 sucursal_id uuid, doctor_id uuid, autor_id uuid, registrado_en timestamptz)
  language sql security invoker set search_path = ''
as $$ select * from privado.leer_odontograma(p_paciente, p_hasta) $$;

create function public.leer_consentimientos(p_paciente uuid)
  returns table (id uuid, sucursal_id uuid, doctor_id uuid, autor_id uuid, tratamiento text, contenido jsonb,
                 firmado_en timestamptz, identificado_en timestamptz, firmas jsonb)
  language sql security invoker set search_path = ''
as $$ select * from privado.leer_consentimientos(p_paciente) $$;

create function public.guardar_historia(p_paciente uuid, p_seccion text, p_datos jsonb, p_version_vista integer)
  returns integer
  language sql security invoker set search_path = ''
as $$ select privado.guardar_historia(p_paciente, p_seccion, p_datos, p_version_vista) $$;

create function public.anotar_odontograma(p_paciente uuid, p_sucursal uuid, p_marcas jsonb)
  returns table (id uuid, orden bigint, pieza smallint, cara text, hallazgo text, estado text, accion text,
                 registrado_en timestamptz)
  language sql security invoker set search_path = ''
as $$ select * from privado.anotar_odontograma(p_paciente, p_sucursal, p_marcas) $$;

create function public.escribir_nota(p_paciente uuid, p_sucursal uuid, p_texto text, p_adenda_de uuid default null,
                                     p_datos jsonb default null)
  returns uuid
  language sql security invoker set search_path = ''
as $$ select privado.escribir_nota(p_paciente, p_sucursal, p_texto, p_adenda_de, p_datos) $$;

create function public.editar_nota(p_nota uuid, p_texto text, p_datos jsonb default null) returns void
  language sql security invoker set search_path = ''
as $$ select privado.editar_nota(p_nota, p_texto, p_datos) $$;

create function public.descartar_nota(p_nota uuid) returns void
  language sql security invoker set search_path = ''
as $$ select privado.descartar_nota(p_nota) $$;

create function public.cerrar_nota(p_nota uuid, p_firma jsonb default null) returns timestamptz
  language sql security invoker set search_path = ''
as $$ select privado.cerrar_nota(p_nota, p_firma) $$;

create function public.firmar_consentimiento(p_paciente uuid, p_sucursal uuid, p_tratamiento text, p_contenido jsonb,
                                             p_firmas jsonb)
  returns uuid
  language sql security invoker set search_path = ''
as $$ select privado.firmar_consentimiento(p_paciente, p_sucursal, p_tratamiento, p_contenido, p_firmas) $$;

grant execute on function
  privado.leer_historia(uuid, timestamptz), privado.leer_notas(uuid), privado.leer_odontograma(uuid, timestamptz),
  privado.leer_consentimientos(uuid), privado.guardar_historia(uuid, text, jsonb, integer),
  privado.anotar_odontograma(uuid, uuid, jsonb), privado.escribir_nota(uuid, uuid, text, uuid, jsonb),
  privado.editar_nota(uuid, text, jsonb), privado.descartar_nota(uuid), privado.cerrar_nota(uuid, jsonb),
  privado.firmar_consentimiento(uuid, uuid, text, jsonb, jsonb),
  privado.puede_subir_al_expediente(text), privado.puede_ver_del_expediente(text, text, timestamptz),
  public.leer_historia(uuid, timestamptz), public.leer_notas(uuid), public.leer_odontograma(uuid, timestamptz),
  public.leer_consentimientos(uuid), public.guardar_historia(uuid, text, jsonb, integer),
  public.anotar_odontograma(uuid, uuid, jsonb), public.escribir_nota(uuid, uuid, text, uuid, jsonb),
  public.editar_nota(uuid, text, jsonb), public.descartar_nota(uuid), public.cerrar_nota(uuid, jsonb),
  public.firmar_consentimiento(uuid, uuid, text, jsonb, jsonb)
  to authenticated;
