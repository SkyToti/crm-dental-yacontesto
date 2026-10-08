-- El expediente (subfase 1.1, docs/PLAN-FASE-1.md; invariante 4 de CLAUDE.md).
--
-- Vive en el esquema clinico, que la API de Supabase no expone y al que ningún rol de la API entra: ni anon,
-- ni authenticated, ni la llave de servicio. Se entra solo por las funciones de privado, que corren con
-- permisos de su dueño (SECURITY DEFINER), revisan el puesto y anotan cada lectura en public.consultas.
-- Las reglas por fila quedan como segunda capa: una regla restrictiva que niega todo, por si algún día
-- alguien concede un permiso por error.
--
-- Quién (docs/decisiones/0005): leen el dueño y los doctores de la empresa del paciente; escribe solo quien
-- tiene su ficha de doctor ligada a su usuario. Recepción y el asistente, nada.
-- Lo que no cambia: una nota cerrada (se corrige con una adenda). La historia clínica, el odontograma y los
-- consentimientos solo crecen: cada cambio es un renglón nuevo, para ver cómo estaban en cualquier fecha.
-- Escribir la historia, el odontograma y los consentimientos llega en la subfase 1.6, con su pantalla.

create schema clinico;
comment on schema clinico is
  'El expediente. Ningún rol de la API entra aquí: se lee y se escribe solo con las funciones de privado.';
revoke all on schema clinico from public;

-- ── Las tablas ───────────────────────────────────────────────────────────────────────────────────────

-- Por apartados, con versiones: guardar es agregar la versión siguiente
create table clinico.historia_clinica (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  paciente_id uuid not null,
  -- los apartados se cotejan con la NOM-004 y la NOM-013 en la subfase 1.6, antes de su pantalla
  seccion text not null check (seccion ~ '^[a-z][a-z_]{0,39}$'),
  version integer not null check (version > 0),
  datos jsonb not null check (jsonb_typeof(datos) = 'object'),
  escrita_por uuid not null,
  escrita_en timestamptz not null default now(),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  unique (paciente_id, seccion, version)
);

create table clinico.notas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  paciente_id uuid not null,
  sucursal_id uuid not null,
  doctor_id uuid not null,
  autor_id uuid not null,
  -- si es una adenda: la nota cerrada que corrige
  adenda_de uuid,
  texto text not null check (char_length(btrim(texto)) between 1 and 20000),
  estado text not null default 'borrador' check (estado in ('borrador', 'cerrada')),
  creada_en timestamptz not null default now(),
  cerrada_en timestamptz,
  check ((estado = 'cerrada') = (cerrada_en is not null)),
  unique (paciente_id, id),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id),
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id),
  foreign key (paciente_id, adenda_de) references clinico.notas (paciente_id, id)
);
create index notas_paciente_idx on clinico.notas (paciente_id, creada_en);

-- Cada marca es un evento: el odontograma de una fecha es lo que se había anotado hasta ese día
create table clinico.odontograma (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  paciente_id uuid not null,
  sucursal_id uuid not null,
  doctor_id uuid not null,
  autor_id uuid not null,
  -- notación FDI (ISO 3950): cuadrantes 1 a 4, permanentes (piezas 1 a 8); 5 a 8, temporales (1 a 5)
  pieza smallint not null check (
    (pieza / 10 between 1 and 4 and pieza % 10 between 1 and 8)
    or (pieza / 10 between 5 and 8 and pieza % 10 between 1 and 5)
  ),
  -- la cara o la zona; vacía = la pieza completa. Los nombres son los del prototipo (clinica.ts)
  cara text check (cara in ('oclusal', 'mesial', 'distal', 'vestibular', 'palatina', 'cervical', 'raiz',
                            'periapical', 'conducto')),
  hallazgo text not null check (hallazgo in (
    'caries', 'restauracion', 'restauracion_desadaptada', 'endodoncia', 'corona', 'implante', 'extraccion',
    'ausente', 'fractura', 'sellante', 'calculo', 'perdida_osea', 'lesion_periapical', 'apinamiento')),
  -- en el dibujo: rojo = por tratar, azul = realizado (clinica.ts)
  estado text not null check (estado in ('por_tratar', 'realizado')),
  registrado_en timestamptz not null default now(),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id),
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id)
);
create index odontograma_paciente_idx on clinico.odontograma (paciente_id, registrado_en);

create table clinico.consentimientos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  paciente_id uuid not null,
  sucursal_id uuid not null,
  doctor_id uuid not null,
  autor_id uuid not null,
  tratamiento text not null check (btrim(tratamiento) <> ''),
  -- el documento firmado, en Storage (subfase 1.6)
  archivo text,
  firmado_en timestamptz not null default now(),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id),
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id)
);
create index consentimientos_paciente_idx on clinico.consentimientos (paciente_id, firmado_en);

-- ── Lo que no cambia ─────────────────────────────────────────────────────────────────────────────────

-- Una nota en borrador solo cambia su texto, y se cierra una vez; cerrada, ya no cambia ni se borra.
-- Vale también para la llave maestra: el disparador corre para todos.
create function privado.cuidar_nota() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if old.estado = 'cerrada' then
    raise exception 'la nota está cerrada: no cambia ni se borra'
      using hint = 'Para corregirla, agrega una adenda.';
  end if;
  if tg_op = 'UPDATE' and (new.id, new.empresa_id, new.paciente_id, new.sucursal_id, new.doctor_id,
                           new.autor_id, new.adenda_de, new.creada_en)
      is distinct from (old.id, old.empresa_id, old.paciente_id, old.sucursal_id, old.doctor_id,
                        old.autor_id, old.adenda_de, old.creada_en) then
    raise exception 'de una nota en borrador solo cambia el texto';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

create trigger cuidar_nota before update or delete on clinico.notas
  for each row execute function privado.cuidar_nota();
create trigger no_se_vacia before truncate on clinico.notas
  for each statement execute function privado.no_se_cambia();

create trigger no_se_cambia before update or delete on clinico.historia_clinica
  for each row execute function privado.no_se_cambia();
create trigger no_se_vacia before truncate on clinico.historia_clinica
  for each statement execute function privado.no_se_cambia();
create trigger no_se_cambia before update or delete on clinico.odontograma
  for each row execute function privado.no_se_cambia();
create trigger no_se_vacia before truncate on clinico.odontograma
  for each statement execute function privado.no_se_cambia();
create trigger no_se_cambia before update or delete on clinico.consentimientos
  for each row execute function privado.no_se_cambia();
create trigger no_se_vacia before truncate on clinico.consentimientos
  for each statement execute function privado.no_se_cambia();

-- ── La segunda capa: las reglas por fila niegan todo ─────────────────────────────────────────────────
-- Las funciones de privado no las ven (corren como el dueño de las tablas); cualquier otro rol, sí.

alter table clinico.historia_clinica enable row level security;
alter table clinico.notas enable row level security;
alter table clinico.odontograma enable row level security;
alter table clinico.consentimientos enable row level security;
create policy "solo por las funciones del expediente" on clinico.historia_clinica
  as restrictive for all to public using (false) with check (false);
create policy "solo por las funciones del expediente" on clinico.notas
  as restrictive for all to public using (false) with check (false);
create policy "solo por las funciones del expediente" on clinico.odontograma
  as restrictive for all to public using (false) with check (false);
create policy "solo por las funciones del expediente" on clinico.consentimientos
  as restrictive for all to public using (false) with check (false);

-- ── A la bitácora, sin el contenido: si no, el dueño leería el expediente por ahí sin dejar su consulta ──

create trigger bitacora after insert or update or delete on clinico.historia_clinica
  for each row execute function privado.anotar_en_bitacora('id', 'sin_valores');
create trigger bitacora after insert or update or delete on clinico.notas
  for each row execute function privado.anotar_en_bitacora('id', 'sin_valores');
create trigger bitacora after insert or update or delete on clinico.odontograma
  for each row execute function privado.anotar_en_bitacora('id', 'sin_valores');
create trigger bitacora after insert or update or delete on clinico.consentimientos
  for each row execute function privado.anotar_en_bitacora('id', 'sin_valores');

-- ── Abrir el expediente ──────────────────────────────────────────────────────────────────────────────

-- La ficha de doctor de quien pregunta en una empresa, si puede escribir en el expediente: miembro activo,
-- dueño o doctor, con su ficha de doctor activa. Vacía si no. Interna.
create function privado.doctor_en(p_empresa uuid) returns uuid
  language sql stable security definer set search_path = ''
as $$
  select d.id
  from public.doctores d
  join public.miembros m on m.empresa_id = d.empresa_id and m.usuario_id = d.usuario_id
  where d.empresa_id = p_empresa and d.usuario_id = (select auth.uid())
    and d.activo and m.activo and m.puesto in ('dueno', 'doctor')
$$;

-- Revisa que quien pregunta sea dueño o doctor de la empresa del paciente, anota la consulta y devuelve la
-- empresa. Un paciente que no existe da el mismo error que uno ajeno: no se sabe si existe. Interna.
create function privado.abrir_expediente(p_paciente uuid, p_que text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_puesto public.puesto;
begin
  select p.empresa_id into v_empresa from public.pacientes p where p.id = p_paciente;
  v_puesto := privado.puesto_en(v_empresa);
  if v_puesto is null or v_puesto not in ('dueno', 'doctor') then
    raise exception 'sin permiso para abrir este expediente' using errcode = '42501';
  end if;
  insert into public.consultas (empresa_id, paciente_id, usuario_id, puesto, que)
  values (v_empresa, p_paciente, (select auth.uid()), v_puesto, p_que);
  return v_empresa;
end
$$;

-- ── Leer: el dueño y los doctores; cada lectura queda en consultas ───────────────────────────────────

-- La versión más reciente de cada apartado
create function privado.leer_historia(p_paciente uuid)
  returns table (seccion text, version integer, datos jsonb, escrita_por uuid, escrita_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'historia');
begin
  return query
    select distinct on (h.seccion) h.seccion, h.version, h.datos, h.escrita_por, h.escrita_en
    from clinico.historia_clinica h
    where h.empresa_id = v_empresa and h.paciente_id = p_paciente
    order by h.seccion, h.version desc;
end
$$;

-- Las notas cerradas (y sus adendas) y los borradores propios: el borrador de otro no se ve, ni el dueño
create function privado.leer_notas(p_paciente uuid)
  returns table (id uuid, sucursal_id uuid, doctor_id uuid, autor_id uuid, adenda_de uuid, texto text,
                 estado text, creada_en timestamptz, cerrada_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'notas');
begin
  return query
    select n.id, n.sucursal_id, n.doctor_id, n.autor_id, n.adenda_de, n.texto, n.estado, n.creada_en, n.cerrada_en
    from clinico.notas n
    where n.empresa_id = v_empresa and n.paciente_id = p_paciente
      and (n.estado = 'cerrada' or n.autor_id = (select auth.uid()))
    order by n.creada_en, n.id;
end
$$;

-- Los eventos del odontograma hasta una fecha (por omisión, hasta ahora)
create function privado.leer_odontograma(p_paciente uuid, p_hasta timestamptz default now())
  returns table (id uuid, pieza smallint, cara text, hallazgo text, estado text, doctor_id uuid,
                 registrado_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'odontograma');
begin
  return query
    select o.id, o.pieza, o.cara, o.hallazgo, o.estado, o.doctor_id, o.registrado_en
    from clinico.odontograma o
    where o.empresa_id = v_empresa and o.paciente_id = p_paciente and o.registrado_en <= p_hasta
    order by o.registrado_en, o.id;
end
$$;

create function privado.leer_consentimientos(p_paciente uuid)
  returns table (id uuid, tratamiento text, archivo text, doctor_id uuid, firmado_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid := privado.abrir_expediente(p_paciente, 'consentimientos');
begin
  return query
    select c.id, c.tratamiento, c.archivo, c.doctor_id, c.firmado_en
    from clinico.consentimientos c
    where c.empresa_id = v_empresa and c.paciente_id = p_paciente
    order by c.firmado_en, c.id;
end
$$;

-- ── Las notas: borrador → cerrada, y la adenda ───────────────────────────────────────────────────────

-- Un doctor empieza una nota, o la adenda de una nota cerrada, en borrador. Devuelve su id.
create function privado.escribir_nota(p_paciente uuid, p_sucursal uuid, p_texto text, p_adenda_de uuid default null)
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
  insert into clinico.notas (empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, adenda_de, texto)
  values (v_empresa, p_paciente, p_sucursal, v_doctor, (select auth.uid()), p_adenda_de, p_texto)
  returning id into v_id;
  return v_id;
end
$$;

-- Su autor corrige una nota mientras sigue en borrador
create function privado.editar_nota(p_nota uuid, p_texto text) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update clinico.notas n set texto = p_texto
  where n.id = p_nota and n.autor_id = (select auth.uid()) and privado.doctor_en(n.empresa_id) is not null;
  if not found then
    raise exception 'solo su autor edita una nota' using errcode = '42501';
  end if;
end
$$;

-- Su autor la cierra y desde ahí no cambia. En la subfase 1.6, cerrar pedirá volver a identificarse.
create function privado.cerrar_nota(p_nota uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update clinico.notas n set estado = 'cerrada', cerrada_en = now()
  where n.id = p_nota and n.autor_id = (select auth.uid()) and privado.doctor_en(n.empresa_id) is not null;
  if not found then
    raise exception 'solo su autor cierra una nota' using errcode = '42501';
  end if;
end
$$;

grant execute on function
  privado.leer_historia(uuid), privado.leer_notas(uuid), privado.leer_odontograma(uuid, timestamptz),
  privado.leer_consentimientos(uuid), privado.escribir_nota(uuid, uuid, text, uuid),
  privado.editar_nota(uuid, text), privado.cerrar_nota(uuid)
  to authenticated;
