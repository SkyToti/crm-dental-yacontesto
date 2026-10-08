-- La agenda y los pacientes, multiempresa (subfase 1.1, docs/PLAN-FASE-1.md). Los permisos son la matriz
-- que aprobó Diego el 7-oct-2026 (docs/decisiones/0005-matriz-de-permisos.md):
--   dueño: todo lo de su empresa · doctor y recepción: la agenda de sus sucursales y los pacientes de la
--   empresa · asistente (WhatsApp): la agenda de sus sucursales, sin la lista de pacientes.
-- Pacientes, doctores y servicios son de la empresa; sillones, horarios y citas, de cada sucursal.
-- Nadie borra citas ni pacientes: la cita se cancela y lo demás se archiva (activo = false).
-- Las llaves foráneas llevan la empresa (o la sucursal): una cita no puede apuntar a un paciente, un doctor o
-- un sillón de otra empresa, aunque alguien conozca su id.

-- ── Tipos ────────────────────────────────────────────────────────────────────────────────────────────

create type public.estado_cita as enum ('agendada', 'en_sillon', 'atendida', 'no_llego', 'cancelada');
comment on type public.estado_cita is
  'agendada → en_sillon → atendida; o no_llego, o cancelada. Ocupan su hueco las vivas: agendada, en_sillon y atendida.';

create type public.origen_cita as enum ('recepcion', 'doctor', 'whatsapp');
comment on type public.origen_cita is
  'Por dónde entró la cita. Lo pone la base según el puesto de quien la crea (privado.sellar_cita): nadie lo elige.';

-- Para las llaves foráneas con empresa: lo que apunta a una sucursal apunta a una de su misma empresa
alter table public.sucursales add constraint sucursales_empresa_id_id_key unique (empresa_id, id);

-- ── Validaciones de los pacientes ────────────────────────────────────────────────────────────────────
-- Las usan sus restricciones, así que las ejecuta quien da de alta: authenticated y la llave de servicio.

-- Minúsculas, sin acentos y sin espacios de más: el nombre «para buscar». IMMUTABLE para poder guardarlo e
-- indexarlo: unaccent es STABLE solo porque su diccionario se podría cambiar, y aquí va fijo.
create function privado.normalizar(texto text) returns text
  language sql immutable strict set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary,
                                   btrim(regexp_replace(texto, '\s+', ' ', 'g'))))
$$;

-- La CURP: la estructura que publica RENAPO y su dígito verificador (el carácter 18, que sale de los 17
-- anteriores). Acepta H, M o X en el sexo.
create function privado.curp_valida(curp text) returns boolean
  language plpgsql immutable strict set search_path = ''
as $$
declare
  diccionario constant text := '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
  suma integer := 0;
begin
  if curp !~ ('^[A-Z][AEIOUX][A-Z]{2}[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[HMX]'
              '(AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)'
              '[B-DF-HJ-NP-TV-Z]{3}[0-9A-Z][0-9]$') then
    return false;
  end if;
  for i in 1..17 loop
    suma := suma + (strpos(diccionario, substr(curp, i, 1)) - 1) * (19 - i);
  end loop;
  return (10 - suma % 10) % 10 = substr(curp, 18, 1)::integer;
end
$$;

grant usage on schema privado to service_role;
grant execute on function privado.normalizar(text), privado.curp_valida(text) to authenticated, service_role;

-- ── Quién trabaja en qué sucursal ────────────────────────────────────────────────────────────────────
-- El dueño ve todas las de su empresa sin renglones aquí; los demás puestos, solo las suyas.

create table public.miembro_sucursales (
  empresa_id uuid not null,
  usuario_id uuid not null,
  sucursal_id uuid not null,
  creado_en timestamptz not null default now(),
  primary key (usuario_id, sucursal_id),
  foreign key (empresa_id, usuario_id) references public.miembros (empresa_id, usuario_id) on delete cascade,
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id) on delete cascade
);
create index miembro_sucursales_miembro_idx on public.miembro_sucursales (empresa_id, usuario_id);
create index miembro_sucursales_sucursal_idx on public.miembro_sucursales (empresa_id, sucursal_id);

-- ── El catálogo de la empresa ────────────────────────────────────────────────────────────────────────

create table public.doctores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  -- su usuario, si entra al CRM: solo así escribe en el expediente, y cada nota queda ligada a su cédula
  usuario_id uuid,
  nombre text not null check (btrim(nombre) <> ''),
  -- la cédula profesional es un número de la SEP; el largo no se fija, porque las antiguas son más cortas
  cedula text check (cedula ~ '^[0-9]+$'),
  especialidad text,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, usuario_id),
  foreign key (empresa_id, usuario_id) references public.miembros (empresa_id, usuario_id)
    on delete set null (usuario_id)
);

create table public.servicios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nombre text not null check (btrim(nombre) <> ''),
  duracion_min integer not null check (duracion_min between 5 and 720),
  precio numeric(12, 2) not null check (precio >= 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, nombre)
);
comment on column public.servicios.precio is 'En pesos. numeric, nunca float: el dinero no se redondea solo.';

-- ── Lo de cada sucursal ──────────────────────────────────────────────────────────────────────────────

create table public.sillones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  sucursal_id uuid not null,
  nombre text not null check (btrim(nombre) <> ''),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id) on delete cascade,
  unique (sucursal_id, id),
  unique (sucursal_id, nombre)
);
create index sillones_sucursal_idx on public.sillones (empresa_id, sucursal_id);

-- Cuándo atiende cada doctor en cada sucursal, por día de la semana: así se ve al que rota. Las horas son
-- las de la sucursal. Un doctor no está en dos lugares a la vez: sus horarios de un mismo día no se empalman.
create table public.horarios_doctor (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  doctor_id uuid not null,
  sucursal_id uuid not null,
  dia smallint not null check (dia between 1 and 7),
  abre time not null,
  cierra time not null,
  check (abre < cierra),
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id) on delete cascade,
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id) on delete cascade,
  constraint horarios_doctor_sin_empalme exclude using gist (
    doctor_id with =,
    dia with =,
    (tsrange(date '2000-01-03' + abre, date '2000-01-03' + cierra)) with &&
  )
);
comment on column public.horarios_doctor.dia is '1 = lunes … 7 = domingo (ISO 8601, como extract(isodow …)).';
create index horarios_doctor_sucursal_idx on public.horarios_doctor (empresa_id, sucursal_id);

-- ── Los pacientes: de la empresa, porque uno puede ir a cualquiera de sus sucursales ─────────────────

create table public.pacientes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nombre text not null check (btrim(nombre) <> ''),
  -- para la búsqueda que perdona errores (subfase 1.3): «Gonzales» encuentra a «González»
  nombre_busqueda text generated always as (privado.normalizar(nombre)) stored,
  telefono text check (telefono ~ '^\+[1-9][0-9]{1,14}$'),
  correo text check (correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  fecha_nacimiento date check (fecha_nacimiento >= date '1900-01-01'),
  curp text check (privado.curp_valida(curp)),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  unique (empresa_id, id),
  unique (empresa_id, curp)
);
comment on column public.pacientes.telefono is
  'E.164 (UIT-T): +, el código de país y hasta 15 dígitos. En México, +52 y 10 dígitos.';
create index pacientes_nombre_busqueda_idx on public.pacientes using gin (nombre_busqueda extensions.gin_trgm_ops);
create index pacientes_telefono_idx on public.pacientes (empresa_id, telefono);

-- ── Las citas: de cada sucursal ──────────────────────────────────────────────────────────────────────

create table public.citas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  sucursal_id uuid not null,
  doctor_id uuid not null,
  sillon_id uuid,
  paciente_id uuid not null,
  servicio_id uuid,
  -- [inicio, fin): el fin va abierto, así la cita que empieza cuando termina otra no choca con ella
  rango tstzrange not null check (
    not isempty(rango) and lower_inc(rango) and not upper_inc(rango)
    and not lower_inf(rango) and not upper_inf(rango)
    and upper(rango) - lower(rango) <= interval '12 hours'
  ),
  estado public.estado_cita not null default 'agendada',
  origen public.origen_cita not null default 'recepcion',
  creada_por uuid default auth.uid(),
  creada_en timestamptz not null default now(),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id),
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id),
  foreign key (sucursal_id, sillon_id) references public.sillones (sucursal_id, id),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  foreign key (empresa_id, servicio_id) references public.servicios (empresa_id, id),
  -- Dos citas vivas del mismo doctor, o en el mismo sillón, no se empalman. Lo decide la base, no la pantalla.
  constraint citas_sin_choque_de_doctor exclude using gist (doctor_id with =, rango with &&)
    where (estado in ('agendada', 'en_sillon', 'atendida')),
  constraint citas_sin_choque_de_sillon exclude using gist (sillon_id with =, rango with &&)
    where (sillon_id is not null and estado in ('agendada', 'en_sillon', 'atendida'))
);
create index citas_sucursal_rango_idx on public.citas using gist (sucursal_id, rango);
create index citas_paciente_idx on public.citas (empresa_id, paciente_id);

-- ── Las funciones de permisos y el sello de la cita ──────────────────────────────────────────────────

-- Las sucursales donde quien pregunta trabaja con alguno de estos puestos; el dueño, todas las de su
-- empresa. Como empresas_como: envuelta en select, se calcula una vez por consulta.
create function privado.sucursales_como(puestos public.puesto[]) returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select s.id
  from public.miembros m
  join public.sucursales s on s.empresa_id = m.empresa_id
  where m.usuario_id = (select auth.uid()) and m.activo and m.puesto = any (puestos)
    and (m.puesto = 'dueno' or exists (
      select 1 from public.miembro_sucursales ms where ms.usuario_id = m.usuario_id and ms.sucursal_id = s.id))
$$;
grant execute on function privado.sucursales_como(public.puesto[]) to authenticated;

-- El puesto de quien pregunta en una empresa (vacío si no es miembro activo). Interna: la usan los
-- disparadores y las funciones del expediente, que corren con permisos de su dueño.
create function privado.puesto_en(p_empresa uuid) returns public.puesto
  language sql stable security definer set search_path = ''
as $$
  select m.puesto from public.miembros m
  where m.empresa_id = p_empresa and m.usuario_id = (select auth.uid()) and m.activo
$$;

-- El origen y el autor de una cita los pone la base según el puesto de quien la crea: recepción no puede
-- hacer pasar su cita por una de WhatsApp. Sin sesión (la semilla, una migración) se respeta lo que llega.
-- Al cambiar una cita, su origen, su autor y su fecha de alta se quedan como estaban.
create function privado.sellar_cita() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  v_usuario uuid;
begin
  if tg_op = 'INSERT' then
    v_usuario := (select auth.uid());
    if v_usuario is not null then
      new.creada_por := v_usuario;
      new.origen := case privado.puesto_en(new.empresa_id)
        when 'asistente' then 'whatsapp'::public.origen_cita
        when 'doctor' then 'doctor'::public.origen_cita
        else 'recepcion'::public.origen_cita
      end;
    end if;
  else
    new.origen := old.origen;
    new.creada_por := old.creada_por;
    new.creada_en := old.creada_en;
  end if;
  return new;
end
$$;
create trigger sellar before insert or update on public.citas
  for each row execute function privado.sellar_cita();

-- ── Reglas por fila y permisos: la matriz (docs/decisiones/0005) ─────────────────────────────────────

alter table public.miembro_sucursales enable row level security;
alter table public.doctores enable row level security;
alter table public.servicios enable row level security;
alter table public.sillones enable row level security;
alter table public.horarios_doctor enable row level security;
alter table public.pacientes enable row level security;
alter table public.citas enable row level security;

-- Sucursales: todos ven la lista de su empresa (1.0); el dueño da de alta y cambia
create policy "el dueño da de alta sucursales" on public.sucursales
  for insert to authenticated with check (empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño cambia sus sucursales" on public.sucursales
  for update to authenticated
  using (empresa_id in (select privado.empresas_como('{dueno}')))
  with check (empresa_id in (select privado.empresas_como('{dueno}')));
grant insert (empresa_id, nombre, zona_horaria), update (nombre, zona_horaria) on public.sucursales to authenticated;

-- Miembros: el dueño ve a todo su equipo; los demás, solo su renglón (en 1.0 todos veían a todos)
drop policy "ve a los miembros de su empresa" on public.miembros;
create policy "el dueño ve a su equipo; cada quien, su renglón" on public.miembros
  for select to authenticated
  using (usuario_id = (select auth.uid()) or empresa_id in (select privado.empresas_como('{dueno}')));

create policy "el dueño ve a qué sucursal va cada quien; los demás, las suyas" on public.miembro_sucursales
  for select to authenticated
  using (usuario_id = (select auth.uid()) or empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño asigna sucursales" on public.miembro_sucursales
  for insert to authenticated with check (empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño quita sucursales" on public.miembro_sucursales
  for delete to authenticated using (empresa_id in (select privado.empresas_como('{dueno}')));
grant select, insert (empresa_id, usuario_id, sucursal_id), delete on public.miembro_sucursales to authenticated;

-- Doctores y servicios: todos los ven (el asistente, para agendar); el dueño da de alta y cambia
create policy "todos ven a los doctores de su empresa" on public.doctores
  for select to authenticated using (empresa_id in (select privado.mis_empresas()));
create policy "el dueño da de alta doctores" on public.doctores
  for insert to authenticated with check (empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño cambia a sus doctores" on public.doctores
  for update to authenticated
  using (empresa_id in (select privado.empresas_como('{dueno}')))
  with check (empresa_id in (select privado.empresas_como('{dueno}')));
grant select, insert (empresa_id, usuario_id, nombre, cedula, especialidad),
  update (usuario_id, nombre, cedula, especialidad, activo) on public.doctores to authenticated;

create policy "todos ven el catálogo de su empresa" on public.servicios
  for select to authenticated using (empresa_id in (select privado.mis_empresas()));
create policy "el dueño da de alta servicios" on public.servicios
  for insert to authenticated with check (empresa_id in (select privado.empresas_como('{dueno}')));
create policy "el dueño cambia sus servicios" on public.servicios
  for update to authenticated
  using (empresa_id in (select privado.empresas_como('{dueno}')))
  with check (empresa_id in (select privado.empresas_como('{dueno}')));
grant select, insert (empresa_id, nombre, duracion_min, precio),
  update (nombre, duracion_min, precio, activo) on public.servicios to authenticated;

-- Sillones y horarios: cada quien ve los de sus sucursales; el dueño los cambia
create policy "ven los sillones de sus sucursales" on public.sillones
  for select to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')));
create policy "el dueño da de alta sillones" on public.sillones
  for insert to authenticated with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
create policy "el dueño cambia sus sillones" on public.sillones
  for update to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno}')))
  with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
grant select, insert (empresa_id, sucursal_id, nombre), update (nombre, activo) on public.sillones to authenticated;

create policy "ven los horarios de sus sucursales" on public.horarios_doctor
  for select to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')));
create policy "el dueño da de alta horarios" on public.horarios_doctor
  for insert to authenticated with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
create policy "el dueño cambia horarios" on public.horarios_doctor
  for update to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno}')))
  with check (sucursal_id in (select privado.sucursales_como('{dueno}')));
create policy "el dueño quita horarios" on public.horarios_doctor
  for delete to authenticated using (sucursal_id in (select privado.sucursales_como('{dueno}')));
grant select, insert (empresa_id, doctor_id, sucursal_id, dia, abre, cierra), update (dia, abre, cierra), delete
  on public.horarios_doctor to authenticated;

-- Pacientes: dueño, doctor y recepción, de toda la empresa. El asistente no: en la subfase 1.5 busca por
-- teléfono y da de alta el pre-registro con funciones que devuelven solo lo necesario.
create policy "dueño, doctor y recepción ven a los pacientes de su empresa" on public.pacientes
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')));
create policy "dueño, doctor y recepción dan de alta pacientes" on public.pacientes
  for insert to authenticated with check (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')));
create policy "dueño, doctor y recepción corrigen sus datos" on public.pacientes
  for update to authenticated
  using (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')))
  with check (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')));
grant select, insert (empresa_id, nombre, telefono, correo, fecha_nacimiento, curp),
  update (nombre, telefono, correo, fecha_nacimiento, curp, activo) on public.pacientes to authenticated;

-- Citas: cada quien, las de sus sucursales. El asistente solo agenda (la cita nace «agendada») y solo toca
-- las que siguen agendadas: las mueve o las cancela; «en sillón», «atendida» y «no llegó» son del personal.
create policy "ven las citas de sus sucursales" on public.citas
  for select to authenticated
  using (sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion,asistente}')));
create policy "agendan en sus sucursales" on public.citas
  for insert to authenticated with check (
    sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion}'))
    or (sucursal_id in (select privado.sucursales_como('{asistente}')) and estado = 'agendada')
  );
create policy "mueven y cambian de estado las de sus sucursales" on public.citas
  for update to authenticated
  using (
    sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion}'))
    or (sucursal_id in (select privado.sucursales_como('{asistente}')) and estado = 'agendada')
  )
  with check (
    sucursal_id in (select privado.sucursales_como('{dueno,doctor,recepcion}'))
    or (sucursal_id in (select privado.sucursales_como('{asistente}')) and estado in ('agendada', 'cancelada'))
  );
grant select, insert (empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, servicio_id, rango, estado),
  update (doctor_id, sillon_id, servicio_id, rango, estado) on public.citas to authenticated;

-- ── Cada alta, cambio y baja, a la bitácora ──────────────────────────────────────────────────────────

create trigger bitacora after insert or update or delete on public.miembro_sucursales
  for each row execute function privado.anotar_en_bitacora('usuario_id');
create trigger bitacora after insert or update or delete on public.doctores
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.servicios
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.sillones
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.horarios_doctor
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.pacientes
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.citas
  for each row execute function privado.anotar_en_bitacora();
