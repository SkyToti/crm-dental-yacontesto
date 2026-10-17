-- Presupuestos y cobros (F2.4, docs/PLAN-FASE-2.md; docs/decisiones/0017).
--
-- 1. El presupuesto: el plan de tratamiento del paciente con sus precios. Cada partida es un servicio del catálogo, en una
--    pieza (FDI) o en ninguna, con su descuento en pesos. El precio lo copia la base del catálogo al armarlo: nadie lo
--    teclea, y si el catálogo cambia después, el presupuesto se queda como estaba. Nace propuesto y, mientras lo está, se
--    vuelve a armar con su versión (con una vieja contesta 40001: no pisa a otra pantalla). Se acepta con la firma del
--    paciente o de su representante, y desde ahí no cambia: solo el dueño lo cancela, con su motivo.
-- 2. La firma: un PNG que vive en la base, no en Storage. Entra en la misma transacción que la aceptación, va en los
--    respaldos de la base y su huella SHA-256 la calcula la base. Solo crece.
-- 3. Los cobros: un abono en efectivo, con tarjeta o por transferencia, a cuenta o a un presupuesto aceptado del mismo
--    paciente. El folio (seguido por sucursal), el corte, quién lo recibió (con su nombre, para el recibo) y cuándo los pone
--    la base. Un cobro no se cambia ni se borra: se cancela con su motivo, mientras su corte siga abierto, y se queda.
-- 4. El corte de caja, por sucursal: uno abierto a la vez, y lo abre el primer cobro. Al cerrarlo, la base suma lo vigente
--    por método y guarda lo contado en efectivo y la diferencia. Cerrado, no cambia: no recibe cobros y sus cobros ya no se
--    cancelan. Cobrar, cancelar y cerrar toman el mismo cerrojo de la caja de esa sucursal: un cobro no se cuela en un
--    corte que se está cerrando.
-- 5. El saldo no se guarda: lo calcula la base, lo aceptado menos lo pagado vigente. Si sale negativo, es saldo a favor.
--
-- Quién ve y quién hace qué es D6, que Diego decidió el 16-oct-2026 (docs/decisiones/0005 y 0017): ven el dinero el dueño,
-- el doctor y recepción, de toda la empresa, y el asistente nada; arman y descuentan el dueño y el doctor; registran la
-- aceptación los tres; cobran el dueño y recepción; la caja la ven y la cierran recepción (la de sus sucursales) y el dueño.
-- Nadie escribe directo en estas tablas, ni la llave secreta: solo las funciones de privado, que revisan el puesto y la
-- sesión completa. Los disparadores cuidan lo demás aun contra la llave maestra, salvo el reinicio de la empresa de
-- demostración (1.7). Todo va a la bitácora. El dinero es numeric(12, 2) y por la API viaja como texto («1234.50»).

-- ── Los tipos ────────────────────────────────────────────────────────────────────────────────────────

create type public.estado_presupuesto as enum ('propuesto', 'aceptado', 'cancelado');
comment on type public.estado_presupuesto is
  'propuesto (se vuelve a armar) → aceptado (con la firma; ya no cambia) → cancelado (con su motivo, si estaba aceptado).';
create type public.metodo_pago as enum ('efectivo', 'tarjeta', 'transferencia');

-- ── Las tablas ───────────────────────────────────────────────────────────────────────────────────────

create table public.presupuestos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  paciente_id uuid not null,
  -- dónde se armó: el encabezado del documento
  sucursal_id uuid not null,
  -- la ficha del doctor que lo armó; vacía si lo armó un dueño sin ficha
  doctor_id uuid,
  estado public.estado_presupuesto not null default 'propuesto',
  version integer not null default 1 check (version > 0),
  -- las condiciones: la vigencia, cómo se paga
  nota text check (btrim(nota) <> '' and char_length(nota) <= 1000),
  creado_por uuid,
  creado_en timestamptz not null default now(),
  aceptado_en timestamptz,
  aceptado_por uuid,
  cancelado_en timestamptz,
  cancelado_por uuid,
  motivo_cancelacion text check (btrim(motivo_cancelacion) <> '' and char_length(motivo_cancelacion) <= 300),
  constraint presupuestos_propuesto check (estado <> 'propuesto' or (aceptado_en is null and cancelado_en is null)),
  constraint presupuestos_aceptado check (estado <> 'aceptado' or (aceptado_en is not null and cancelado_en is null)),
  constraint presupuestos_cancelado check (estado <> 'cancelado' or cancelado_en is not null),
  constraint presupuestos_aceptado_se_cancela_con_motivo check (
    aceptado_en is null or cancelado_en is null or motivo_cancelacion is not null),
  unique (empresa_id, id),
  unique (paciente_id, id),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id),
  foreign key (empresa_id, doctor_id) references public.doctores (empresa_id, id)
);
comment on table public.presupuestos is
  'El plan de tratamiento de un paciente con sus precios. Solo lo escriben las funciones (guardar, aceptar, cancelar).';
create index presupuestos_paciente_idx on public.presupuestos (empresa_id, paciente_id);

create table public.partidas (
  id uuid primary key default gen_random_uuid(),
  -- directo a la empresa, como las demás: al reiniciar la demo, las partidas se van en el primer paso, antes de que la base
  -- revise que ningún servicio borrado siga en uso (lo encontró 016_demostracion)
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  presupuesto_id uuid not null,
  orden smallint not null check (orden between 1 and 60),
  servicio_id uuid not null,
  -- el nombre y el precio del catálogo al armarlo: los copia la base
  servicio text not null check (btrim(servicio) <> ''),
  -- notación FDI (ISO 3950), como el odontograma: cuadrantes 1 a 4, permanentes (piezas 1 a 8); 5 a 8, temporales (1 a 5).
  -- Vacía: un servicio de toda la boca (una limpieza)
  pieza smallint check (
    (pieza / 10 between 1 and 4 and pieza % 10 between 1 and 8)
    or (pieza / 10 between 5 and 8 and pieza % 10 between 1 and 5)
  ),
  precio numeric(12, 2) not null check (precio >= 0),
  descuento numeric(12, 2) not null default 0 check (descuento >= 0 and descuento <= precio),
  foreign key (empresa_id, presupuesto_id) references public.presupuestos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, servicio_id) references public.servicios (empresa_id, id),
  unique (presupuesto_id, orden)
);
comment on column public.partidas.precio is 'En pesos, el del catálogo al armar el presupuesto. Lo pone la base.';

create table public.presupuesto_firmas (
  presupuesto_id uuid primary key,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  paciente_id uuid not null,
  quien text not null check (quien in ('paciente', 'representante')),
  nombre text not null check (btrim(nombre) <> '' and char_length(nombre) <= 120),
  parentesco text check (btrim(parentesco) <> '' and char_length(parentesco) <= 60),
  -- el PNG de la firma, hasta 300 KB, como los del expediente
  png bytea not null check (octet_length(png) <= 307200 and substring(png from 1 for 8) = '\x89504e470d0a1a0a'::bytea),
  -- SHA-256 de la imagen: con ella se comprueba que es la misma que se firmó
  huella text generated always as (encode(sha256(png), 'hex')) stored,
  firmada_en timestamptz not null default now(),
  recogida_por uuid,
  check (quien = 'representante' or parentesco is null),
  foreign key (empresa_id, presupuesto_id) references public.presupuestos (empresa_id, id) on delete cascade,
  foreign key (paciente_id, presupuesto_id) references public.presupuestos (paciente_id, id)
);
comment on table public.presupuesto_firmas is
  'La firma con que el paciente (o su representante) acepta un presupuesto. Entra con la aceptación. Solo crece.';

create table public.cortes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  sucursal_id uuid not null,
  abierto_en timestamptz not null default now(),
  cerrado_en timestamptz,
  cerrado_por uuid,
  cerro text check (btrim(cerro) <> '' and char_length(cerro) <= 120),
  -- lo vigente de cada método, cuántos cobros vigentes y cuántos cancelados: los suma la base al cerrarlo
  efectivo numeric(12, 2),
  tarjeta numeric(12, 2),
  transferencia numeric(12, 2),
  cobros integer,
  cancelados integer,
  efectivo_contado numeric(12, 2) check (efectivo_contado >= 0),
  diferencia numeric(12, 2) generated always as (efectivo_contado - efectivo) stored,
  nota text check (btrim(nota) <> '' and char_length(nota) <= 500),
  constraint cortes_cerrado_completo check (
    (cerrado_en is null) = (efectivo is null) and (cerrado_en is null) = (tarjeta is null)
    and (cerrado_en is null) = (transferencia is null) and (cerrado_en is null) = (cobros is null)
    and (cerrado_en is null) = (cancelados is null) and (cerrado_en is null) = (efectivo_contado is null)),
  unique (empresa_id, id),
  unique (sucursal_id, id),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id)
);
comment on table public.cortes is
  'El corte de caja de una sucursal: lo abre el primer cobro y, cerrado, no cambia. Sus totales los pone la base.';
create unique index cortes_uno_abierto on public.cortes (sucursal_id) where cerrado_en is null;
create index cortes_sucursal_idx on public.cortes (empresa_id, sucursal_id, abierto_en desc);

create table public.pagos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  sucursal_id uuid not null,
  corte_id uuid not null,
  folio integer not null check (folio > 0),
  paciente_id uuid not null,
  -- a qué presupuesto abona; vacío, a cuenta
  presupuesto_id uuid,
  monto numeric(12, 2) not null check (monto > 0),
  metodo public.metodo_pago not null,
  -- la autorización de la tarjeta o la clave de rastreo de la transferencia
  referencia text check (btrim(referencia) <> '' and char_length(referencia) <= 60),
  recibido_por uuid,
  recibio text not null check (btrim(recibio) <> '' and char_length(recibio) <= 120),
  recibido_en timestamptz not null default now(),
  cancelado_en timestamptz,
  cancelado_por uuid,
  cancelo text check (btrim(cancelo) <> '' and char_length(cancelo) <= 120),
  motivo_cancelacion text check (btrim(motivo_cancelacion) <> '' and char_length(motivo_cancelacion) <= 300),
  constraint pagos_cancelado_con_motivo check ((cancelado_en is null) = (motivo_cancelacion is null)),
  -- nunca el número de la tarjeta: con 13 dígitos o más ya lo parece
  constraint pagos_sin_numero_de_tarjeta check (
    metodo <> 'tarjeta' or regexp_replace(coalesce(referencia, ''), '[^0-9]', '', 'g') !~ '[0-9]{13,}'),
  unique (sucursal_id, folio),
  foreign key (empresa_id, sucursal_id) references public.sucursales (empresa_id, id),
  foreign key (sucursal_id, corte_id) references public.cortes (sucursal_id, id),
  foreign key (empresa_id, paciente_id) references public.pacientes (empresa_id, id),
  foreign key (paciente_id, presupuesto_id) references public.presupuestos (paciente_id, id)
);
comment on table public.pagos is
  'Cada cobro. No se cambia ni se borra: se cancela con su motivo, mientras su corte siga abierto, y se queda.';
comment on column public.pagos.monto is 'En pesos. numeric, nunca float: el dinero no se redondea solo.';
create index pagos_paciente_idx on public.pagos (empresa_id, paciente_id);
create index pagos_corte_idx on public.pagos (corte_id);
create index pagos_presupuesto_idx on public.pagos (presupuesto_id) where presupuesto_id is not null;

-- ── Los ayudantes ────────────────────────────────────────────────────────────────────────────────────

-- El dinero viaja como texto: pesos con hasta dos decimales, sin comas ni signo («1234.50»). Así no pasa por un número de
-- JavaScript, que no guarda los centavos exactos.
create function privado.dinero(p_texto text) returns numeric
  language plpgsql immutable set search_path = ''
as $$
begin
  if p_texto is null or p_texto !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
    raise exception 'el dinero va como texto, en pesos con hasta dos decimales y sin comas (como 1234.50): «%» no',
      coalesce(p_texto, '(nada)') using errcode = '22023';
  end if;
  return p_texto::numeric(12, 2);
end
$$;

-- El nombre con que firma un documento quien está del otro lado: su renglón en miembros; si no lo tiene, su ficha de
-- doctor; si tampoco, su puesto. Va copiado en el cobro y en el corte: un recibo dice quién lo recibió aunque esa persona
-- cambie de nombre después.
create function privado.nombre_en(p_empresa uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select coalesce(nullif(btrim(m.nombre), ''), d.nombre,
                  case m.puesto when 'dueno' then 'Dueño' when 'doctor' then 'Doctor' when 'recepcion' then 'Recepción'
                                else 'Asistente' end)
  from public.miembros m
  left join public.doctores d on d.empresa_id = m.empresa_id and d.usuario_id = m.usuario_id
  where m.empresa_id = p_empresa and m.usuario_id = (select auth.uid())
$$;

-- El cerrojo de la caja de una sucursal, hasta que termine la transacción: cobrar, cancelar y cerrar van en fila
create function privado.cerrojo_de_caja(p_sucursal uuid) returns void
  language plpgsql set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('crm.caja:' || p_sucursal::text, 0));
end
$$;

-- Lo vigente de un corte por método, sus cobros vigentes y sus cancelados. Con los permisos de quien llama: el disparador
-- que cierra el corte (con los del dueño de la tabla) y totales_del_corte (con los de quien pregunta)
create function privado.sumas_del_corte(p_corte uuid)
returns table (efectivo numeric, tarjeta numeric, transferencia numeric, cobros integer, cancelados integer)
  language sql stable set search_path = ''
as $$
  select coalesce(sum(g.monto) filter (where g.metodo = 'efectivo' and g.cancelado_en is null), 0),
         coalesce(sum(g.monto) filter (where g.metodo = 'tarjeta' and g.cancelado_en is null), 0),
         coalesce(sum(g.monto) filter (where g.metodo = 'transferencia' and g.cancelado_en is null), 0),
         (count(*) filter (where g.cancelado_en is null))::integer,
         (count(*) filter (where g.cancelado_en is not null))::integer
  from public.pagos g
  where g.corte_id = p_corte
$$;

-- ── Los disparadores: lo que no puede fallar, aun contra la llave maestra ────────────────────────────

-- El presupuesto: nace propuesto; propuesto, se vuelve a armar; se acepta con su firma y sus partidas, y aceptado solo se
-- cancela; cancelado no cambia. Quién y cuándo los pone la base cuando hay sesión. Solo el reinicio de la demo lo borra.
create function privado.cuidar_presupuesto() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if privado.se_borra_la_demostracion(old.empresa_id) then
      return old;
    end if;
    raise exception 'un presupuesto no se borra: se cancela';
  end if;

  if tg_op = 'INSERT' then
    if new.estado <> 'propuesto' or new.version <> 1 then
      raise exception 'un presupuesto nace propuesto, en su versión 1';
    end if;
    if (select auth.uid()) is not null then
      new.creado_por := (select auth.uid());
      new.creado_en := now();
    end if;
    return new;
  end if;

  if (new.id, new.empresa_id, new.paciente_id, new.sucursal_id, new.doctor_id, new.creado_por, new.creado_en)
     is distinct from (old.id, old.empresa_id, old.paciente_id, old.sucursal_id, old.doctor_id, old.creado_por, old.creado_en) then
    raise exception 'de un presupuesto no cambia de quién es, dónde se armó ni quién lo armó';
  end if;
  if old.estado = 'cancelado' then
    raise exception 'un presupuesto cancelado no cambia';
  end if;
  if old.estado = 'aceptado'
     and (new.estado <> 'cancelado'
          or (new.version, new.nota, new.aceptado_en, new.aceptado_por)
             is distinct from (old.version, old.nota, old.aceptado_en, old.aceptado_por)) then
    raise exception 'un presupuesto aceptado no cambia: solo se cancela, con su motivo';
  end if;
  if old.estado = 'propuesto' and new.estado = 'aceptado' then
    if (new.version, new.nota) is distinct from (old.version, old.nota) then
      raise exception 'un presupuesto se acepta como lo vio el paciente';
    end if;
    if not exists (select 1 from public.presupuesto_firmas f where f.presupuesto_id = new.id) then
      raise exception 'un presupuesto se acepta con la firma del paciente o de su representante';
    end if;
    if not exists (select 1 from public.partidas p where p.presupuesto_id = new.id) then
      raise exception 'un presupuesto sin partidas no se acepta';
    end if;
    if (select auth.uid()) is not null then
      new.aceptado_en := now();
      new.aceptado_por := (select auth.uid());
    end if;
  end if;
  if new.estado = 'cancelado' and (select auth.uid()) is not null then
    new.cancelado_en := now();
    new.cancelado_por := (select auth.uid());
  end if;
  return new;
end
$$;
create trigger cuidar before insert or update or delete on public.presupuestos
  for each row execute function privado.cuidar_presupuesto();
create trigger no_se_vacia before truncate on public.presupuestos
  for each statement execute function privado.no_se_cambia();

-- La partida: solo entra y sale de un presupuesto propuesto, y no cambia (se vuelve a armar). Su servicio y su precio los
-- copia la base del catálogo de la clínica, de los servicios activos.
create function privado.cuidar_partida() returns trigger
  language plpgsql set search_path = ''
as $$
declare
  v_estado public.estado_presupuesto;
  v_servicio public.servicios;
begin
  if tg_op = 'DELETE' and privado.se_borra_la_demostracion(old.empresa_id) then
    return old;
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'una partida no cambia: el presupuesto se vuelve a armar mientras está propuesto';
  end if;
  select p.estado into v_estado from public.presupuestos p
  where p.id = case when tg_op = 'DELETE' then old.presupuesto_id else new.presupuesto_id end;
  if v_estado is distinct from 'propuesto' then
    raise exception 'las partidas de un presupuesto % no cambian', coalesce(v_estado::text, 'que no existe');
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  select * into v_servicio from public.servicios s where s.id = new.servicio_id and s.empresa_id = new.empresa_id;
  if not found or not v_servicio.activo then
    raise exception 'ese servicio no está en el catálogo de la clínica' using errcode = '22023';
  end if;
  new.servicio := v_servicio.nombre;
  new.precio := v_servicio.precio;
  return new;
end
$$;
create trigger cuidar before insert or update or delete on public.partidas
  for each row execute function privado.cuidar_partida();
create trigger no_se_vacia before truncate on public.partidas
  for each statement execute function privado.no_se_cambia();

-- La firma entra con la aceptación de un presupuesto propuesto, y nunca después. Solo crece.
create function privado.cuidar_firma_de_presupuesto() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from public.presupuestos p where p.id = new.presupuesto_id and p.estado = 'propuesto') then
    raise exception 'la firma entra con la aceptación de un presupuesto propuesto, y nunca después';
  end if;
  if (select auth.uid()) is not null then
    new.recogida_por := (select auth.uid());
    new.firmada_en := now();
  end if;
  return new;
end
$$;
create trigger cuidar before insert on public.presupuesto_firmas
  for each row execute function privado.cuidar_firma_de_presupuesto();
create trigger no_se_cambia before update or delete on public.presupuesto_firmas
  for each row execute function privado.solo_crece();
create trigger no_se_vacia before truncate on public.presupuesto_firmas
  for each statement execute function privado.no_se_cambia();

-- El cobro nace vigente, en el corte abierto de su sucursal (si no hay, lo abre), con el folio siguiente de la sucursal.
-- Quién lo recibió, con su nombre, y cuándo los pone la base cuando hay sesión.
create function privado.sellar_pago() returns trigger
  language plpgsql set search_path = ''
as $$
declare
  v_corte uuid;
begin
  if (new.cancelado_en, new.cancelado_por, new.cancelo, new.motivo_cancelacion) is distinct from (null, null, null, null) then
    raise exception 'un cobro nace vigente';
  end if;
  perform privado.cerrojo_de_caja(new.sucursal_id);
  select c.id into v_corte from public.cortes c where c.sucursal_id = new.sucursal_id and c.cerrado_en is null;
  if v_corte is null then
    insert into public.cortes (empresa_id, sucursal_id) values (new.empresa_id, new.sucursal_id) returning id into v_corte;
  end if;
  new.corte_id := v_corte;
  new.folio := coalesce((select max(p.folio) from public.pagos p where p.sucursal_id = new.sucursal_id), 0) + 1;
  if (select auth.uid()) is not null then
    new.recibido_por := (select auth.uid());
    new.recibio := privado.nombre_en(new.empresa_id);
    new.recibido_en := now();
  end if;
  return new;
end
$$;
create trigger sellar before insert on public.pagos
  for each row execute function privado.sellar_pago();

-- Un cobro no se cambia ni se borra: solo se cancela, una vez, con su motivo, mientras su corte siga abierto
create function privado.cuidar_pago() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if privado.se_borra_la_demostracion(old.empresa_id) then
      return old;
    end if;
    raise exception 'un cobro no se borra: se cancela con su motivo, y se queda';
  end if;
  if (new.id, new.empresa_id, new.sucursal_id, new.corte_id, new.folio, new.paciente_id, new.presupuesto_id, new.monto,
      new.metodo, new.referencia, new.recibido_por, new.recibio, new.recibido_en)
     is distinct from (old.id, old.empresa_id, old.sucursal_id, old.corte_id, old.folio, old.paciente_id, old.presupuesto_id,
                       old.monto, old.metodo, old.referencia, old.recibido_por, old.recibio, old.recibido_en) then
    raise exception 'un cobro no se cambia: se cancela con su motivo';
  end if;
  if old.cancelado_en is not null then
    raise exception 'un cobro cancelado no cambia';
  end if;
  if new.cancelado_en is null or new.motivo_cancelacion is null then
    raise exception 'un cobro se cancela con su motivo';
  end if;
  perform privado.cerrojo_de_caja(old.sucursal_id);
  if exists (select 1 from public.cortes c where c.id = old.corte_id and c.cerrado_en is not null) then
    raise exception 'el corte de ese cobro ya se cerró: no cambia';
  end if;
  if (select auth.uid()) is not null then
    new.cancelado_en := now();
    new.cancelado_por := (select auth.uid());
    new.cancelo := privado.nombre_en(old.empresa_id);
  end if;
  return new;
end
$$;
create trigger cuidar before update or delete on public.pagos
  for each row execute function privado.cuidar_pago();
create trigger no_se_vacia before truncate on public.pagos
  for each statement execute function privado.no_se_cambia();

-- El corte nace abierto y solo cambia para cerrarse; cerrado, no cambia. Al cerrarlo, sus totales los suma la base, y quién
-- y cuándo los pone ella cuando hay sesión.
create function privado.cuidar_corte() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if privado.se_borra_la_demostracion(old.empresa_id) then
      return old;
    end if;
    raise exception 'un corte no se borra';
  end if;
  if tg_op = 'INSERT' then
    if new.cerrado_en is not null then
      raise exception 'un corte nace abierto: lo abre el primer cobro';
    end if;
    new.abierto_en := now();
    return new;
  end if;
  if old.cerrado_en is not null then
    raise exception 'un corte cerrado no cambia';
  end if;
  if new.cerrado_en is null then
    raise exception 'un corte abierto solo cambia para cerrarse';
  end if;
  if (new.id, new.empresa_id, new.sucursal_id, new.abierto_en) is distinct from (old.id, old.empresa_id, old.sucursal_id, old.abierto_en) then
    raise exception 'de un corte no cambia de qué sucursal es ni cuándo se abrió';
  end if;
  perform privado.cerrojo_de_caja(old.sucursal_id);
  select s.efectivo, s.tarjeta, s.transferencia, s.cobros, s.cancelados
    into new.efectivo, new.tarjeta, new.transferencia, new.cobros, new.cancelados
  from privado.sumas_del_corte(old.id) s;
  if (select auth.uid()) is not null then
    new.cerrado_en := now();
    new.cerrado_por := (select auth.uid());
    new.cerro := privado.nombre_en(old.empresa_id);
  end if;
  return new;
end
$$;
create trigger cuidar before insert or update or delete on public.cortes
  for each row execute function privado.cuidar_corte();
create trigger no_se_vacia before truncate on public.cortes
  for each statement execute function privado.no_se_cambia();

-- Cada alta, cambio y baja, a la bitácora. La firma, sin su imagen: solo qué presupuesto y quién.
create trigger bitacora after insert or update or delete on public.presupuestos
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.partidas
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.presupuesto_firmas
  for each row execute function privado.anotar_en_bitacora('presupuesto_id', 'sin_valores');
create trigger bitacora after insert or update or delete on public.cortes
  for each row execute function privado.anotar_en_bitacora();
create trigger bitacora after insert or update or delete on public.pagos
  for each row execute function privado.anotar_en_bitacora();

-- ── Quién ve qué: D6 ──────────────────────────────────────────────────────────────────────────────────

alter table public.presupuestos enable row level security;
alter table public.partidas enable row level security;
alter table public.presupuesto_firmas enable row level security;
alter table public.cortes enable row level security;
alter table public.pagos enable row level security;

create policy "dueño, doctor y recepción ven los presupuestos de su empresa" on public.presupuestos
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')));
create policy "dueño, doctor y recepción ven sus partidas" on public.partidas
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')));
create policy "dueño, doctor y recepción ven sus firmas" on public.presupuesto_firmas
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')));
create policy "dueño, doctor y recepción ven lo pagado en su empresa" on public.pagos
  for select to authenticated using (empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}')));
create policy "el dueño y recepción ven la caja de sus sucursales" on public.cortes
  for select to authenticated using (sucursal_id in (select privado.sucursales_como('{dueno,recepcion}')));

grant select on public.presupuestos, public.partidas, public.presupuesto_firmas, public.cortes, public.pagos to authenticated;
-- Supabase le da todo a service_role en cada tabla nueva de public (pg_default_acl, 7-oct-2026). Aquí solo lee.
revoke insert, update, delete, truncate on public.presupuestos, public.partidas, public.presupuesto_firmas, public.cortes,
  public.pagos from service_role;

-- ── Armar, aceptar y cancelar el presupuesto ─────────────────────────────────────────────────────────

-- El doctor o el dueño, en una de sus sucursales, con la sesión completa. p_presupuesto vacío: uno nuevo; si no, vuelve a
-- armar uno propuesto con la versión que vio (con otra, 40001). p_partidas: [{servicio, pieza?, descuento?}], de 1 a 60;
-- el descuento, en pesos como texto. Devuelve su id y su versión.
create function privado.guardar_presupuesto(p_presupuesto uuid, p_paciente uuid, p_sucursal uuid, p_partidas jsonb,
                                            p_nota text default null, p_version integer default null)
returns table (presupuesto_id uuid, version integer)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_actual public.presupuestos;
  v_id uuid;
  v_version integer;
  v_sucursal uuid := p_sucursal;
  v_nota text := nullif(btrim(p_nota), '');
  v_partida record;
  v_orden smallint := 0;
  v_precio numeric;
  v_descuento numeric;
begin
  if p_presupuesto is not null then
    select * into v_actual from public.presupuestos pr where pr.id = p_presupuesto for update;
    if not found or v_actual.paciente_id is distinct from p_paciente then
      raise exception 'ese presupuesto no existe o no es de ese paciente' using errcode = '42501';
    end if;
    v_sucursal := v_actual.sucursal_id;
  end if;
  select p.empresa_id into v_empresa from public.pacientes p where p.id = p_paciente;
  if v_empresa is null or not coalesce(privado.puesto_en(v_empresa) in ('dueno', 'doctor'), false)
     or not coalesce(v_sucursal in (select privado.sucursales_como('{dueno,doctor}')), false)
     or not exists (select 1 from public.sucursales s where s.id = v_sucursal and s.empresa_id = v_empresa) then
    raise exception 'el presupuesto lo arman el doctor o el dueño, en una de sus sucursales' using errcode = '42501';
  end if;
  if p_partidas is null or jsonb_typeof(p_partidas) <> 'array' or jsonb_array_length(p_partidas) not between 1 and 60 then
    raise exception 'un presupuesto lleva de 1 a 60 partidas' using errcode = '22023';
  end if;
  if char_length(v_nota) > 1000 then
    raise exception 'la nota del presupuesto lleva hasta 1000 letras' using errcode = '22023';
  end if;

  if v_actual.id is null then
    insert into public.presupuestos as pr (empresa_id, paciente_id, sucursal_id, doctor_id, nota)
    values (v_empresa, p_paciente, v_sucursal, privado.doctor_en(v_empresa), v_nota)
    returning pr.id, pr.version into v_id, v_version;
  else
    if v_actual.estado <> 'propuesto' then
      raise exception 'un presupuesto % ya no se vuelve a armar', v_actual.estado using errcode = '55000';
    end if;
    if v_actual.version is distinct from p_version then
      raise exception 'el presupuesto cambió: otra pantalla lo guardó después' using errcode = '40001';
    end if;
    delete from public.partidas pa where pa.presupuesto_id = v_actual.id;
    update public.presupuestos pr set version = pr.version + 1, nota = v_nota where pr.id = v_actual.id
    returning pr.id, pr.version into v_id, v_version;
  end if;

  for v_partida in
    select x.servicio, x.pieza, x.descuento from jsonb_to_recordset(p_partidas) as x (servicio uuid, pieza integer, descuento text)
  loop
    v_orden := v_orden + 1;
    if v_partida.servicio is null then
      raise exception 'cada partida lleva su servicio' using errcode = '22023';
    end if;
    if v_partida.pieza is not null
       and not ((v_partida.pieza / 10 between 1 and 4 and v_partida.pieza % 10 between 1 and 8)
                or (v_partida.pieza / 10 between 5 and 8 and v_partida.pieza % 10 between 1 and 5)) then
      raise exception 'la pieza % no existe en la notación FDI', v_partida.pieza using errcode = '22023';
    end if;
    v_descuento := privado.dinero(coalesce(nullif(btrim(v_partida.descuento), ''), '0'));
    select s.precio into v_precio from public.servicios s
    where s.id = v_partida.servicio and s.empresa_id = v_empresa and s.activo;
    if not found then
      raise exception 'ese servicio no está en el catálogo de la clínica' using errcode = '22023';
    end if;
    if v_descuento > v_precio then
      raise exception 'el descuento (%) pasa del precio (%)', v_descuento, v_precio using errcode = '22023';
    end if;
    insert into public.partidas (empresa_id, presupuesto_id, orden, servicio_id, pieza, descuento)
    values (v_empresa, v_id, v_orden, v_partida.servicio, v_partida.pieza, v_descuento);
  end loop;
  return query select v_id, v_version;
end
$$;

-- El dueño, el doctor o recepción registran que el paciente (o su representante) aceptó el presupuesto, con la versión
-- que vio (con otra, 40001) y su firma: {quien, nombre, parentesco?, png (en base64)}. Desde ahí no cambia.
create function privado.aceptar_presupuesto(p_presupuesto uuid, p_version integer, p_firma jsonb) returns timestamptz
  language plpgsql security definer set search_path = ''
as $$
declare
  v_actual public.presupuestos;
  v_png bytea;
begin
  select * into v_actual from public.presupuestos pr where pr.id = p_presupuesto for update;
  if not found or not coalesce(privado.puesto_en(v_actual.empresa_id) in ('dueno', 'doctor', 'recepcion'), false) then
    raise exception 'ese presupuesto no existe o no es de tu clínica' using errcode = '42501';
  end if;
  if v_actual.estado <> 'propuesto' then
    raise exception 'ese presupuesto ya está %', v_actual.estado using errcode = '55000';
  end if;
  if v_actual.version is distinct from p_version then
    raise exception 'el presupuesto cambió después de que el paciente lo vio: que vea el nuevo' using errcode = '40001';
  end if;
  if p_firma is null or jsonb_typeof(p_firma) <> 'object'
     or coalesce(p_firma ->> 'quien', '') not in ('paciente', 'representante')
     or coalesce(btrim(p_firma ->> 'nombre'), '') = '' then
    raise exception 'el presupuesto lo acepta el paciente o su representante, con su nombre y su firma' using errcode = '22023';
  end if;
  begin
    v_png := decode(p_firma ->> 'png', 'base64');
  exception when others then
    v_png := null;
  end;
  if v_png is null or octet_length(v_png) > 307200 or substring(v_png from 1 for 8) <> '\x89504e470d0a1a0a'::bytea then
    raise exception 'la firma es una imagen PNG de hasta 300 KB' using errcode = '22023';
  end if;
  insert into public.presupuesto_firmas (presupuesto_id, empresa_id, paciente_id, quien, nombre, parentesco, png)
  values (v_actual.id, v_actual.empresa_id, v_actual.paciente_id, p_firma ->> 'quien', btrim(p_firma ->> 'nombre'),
          case when p_firma ->> 'quien' = 'representante' then nullif(btrim(p_firma ->> 'parentesco'), '') end, v_png);
  update public.presupuestos pr set estado = 'aceptado', aceptado_en = now(), aceptado_por = (select auth.uid())
  where pr.id = v_actual.id;
  return now();
end
$$;

-- Propuesto, lo descartan el doctor (en sus sucursales) o el dueño, con motivo o sin él; aceptado, solo el dueño y con su
-- motivo. Lo pagado se queda.
create function privado.cancelar_presupuesto(p_presupuesto uuid, p_motivo text default null) returns timestamptz
  language plpgsql security definer set search_path = ''
as $$
declare
  v_actual public.presupuestos;
  v_puesto public.puesto;
  v_motivo text := nullif(btrim(p_motivo), '');
begin
  select * into v_actual from public.presupuestos pr where pr.id = p_presupuesto for update;
  if found then
    v_puesto := privado.puesto_en(v_actual.empresa_id);
  end if;
  if v_puesto is null or v_puesto not in ('dueno', 'doctor')
     or not coalesce(v_actual.sucursal_id in (select privado.sucursales_como('{dueno,doctor}')), false) then
    raise exception 'un presupuesto lo cancelan el doctor o el dueño de su clínica' using errcode = '42501';
  end if;
  if v_actual.estado = 'cancelado' then
    raise exception 'ese presupuesto ya está cancelado' using errcode = '55000';
  end if;
  if v_actual.estado = 'aceptado' then
    if v_puesto <> 'dueno' then
      raise exception 'un presupuesto aceptado solo lo cancela el dueño' using errcode = '42501';
    end if;
    if v_motivo is null then
      raise exception 'un presupuesto aceptado se cancela con su motivo' using errcode = '22023';
    end if;
  end if;
  if char_length(v_motivo) > 300 then
    raise exception 'el motivo lleva hasta 300 letras' using errcode = '22023';
  end if;
  update public.presupuestos pr
  set estado = 'cancelado', cancelado_en = now(), cancelado_por = (select auth.uid()), motivo_cancelacion = v_motivo
  where pr.id = v_actual.id;
  return now();
end
$$;

-- ── Cobrar, cancelar un cobro y cerrar el corte ──────────────────────────────────────────────────────

-- Recepción o el dueño, en una de sus sucursales, a un paciente de su clínica, con la sesión completa. El monto, en pesos
-- como texto. A cuenta, o a un presupuesto aceptado de ese paciente. Devuelve el cobro con su folio y su corte.
create function privado.registrar_pago(p_paciente uuid, p_sucursal uuid, p_monto text, p_metodo public.metodo_pago,
                                       p_referencia text default null, p_presupuesto uuid default null)
returns table (pago_id uuid, folio integer, corte_id uuid, recibido_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_empresa uuid;
  v_monto numeric;
  v_referencia text := nullif(btrim(p_referencia), '');
  v_presupuesto public.presupuestos;
  v_pago public.pagos;
begin
  select s.empresa_id into v_empresa from public.sucursales s where s.id = p_sucursal;
  if v_empresa is null or not coalesce(p_sucursal in (select privado.sucursales_como('{dueno,recepcion}')), false)
     or not exists (select 1 from public.pacientes p where p.id = p_paciente and p.empresa_id = v_empresa) then
    raise exception 'cobran recepción y el dueño, en sus sucursales y a pacientes de su clínica' using errcode = '42501';
  end if;
  v_monto := privado.dinero(p_monto);
  if v_monto <= 0 then
    raise exception 'un cobro es de más de cero pesos' using errcode = '22023';
  end if;
  if p_metodo is null then
    raise exception 'falta cómo pagó: efectivo, tarjeta o transferencia' using errcode = '22023';
  end if;
  if char_length(v_referencia) > 60 then
    raise exception 'la referencia lleva hasta 60 letras' using errcode = '22023';
  end if;
  if p_metodo = 'tarjeta' and regexp_replace(coalesce(v_referencia, ''), '[^0-9]', '', 'g') ~ '[0-9]{13,}' then
    raise exception 'nunca el número de la tarjeta: basta la autorización o los últimos 4 dígitos' using errcode = '22023';
  end if;
  if p_presupuesto is not null then
    select * into v_presupuesto from public.presupuestos pr where pr.id = p_presupuesto;
    if not found or v_presupuesto.paciente_id <> p_paciente then
      raise exception 'ese presupuesto no es de ese paciente' using errcode = '22023';
    end if;
    if v_presupuesto.estado <> 'aceptado' then
      raise exception 'solo se abona a un presupuesto aceptado, y ese está %', v_presupuesto.estado using errcode = '55000';
    end if;
  end if;
  insert into public.pagos (empresa_id, sucursal_id, paciente_id, presupuesto_id, monto, metodo, referencia)
  values (v_empresa, p_sucursal, p_paciente, p_presupuesto, v_monto, p_metodo, v_referencia)
  returning * into v_pago;
  return query select v_pago.id, v_pago.folio, v_pago.corte_id, v_pago.recibido_en;
end
$$;

-- Recepción o el dueño, de sus sucursales, con su motivo, mientras el corte del cobro siga abierto. El cobro se queda.
create function privado.cancelar_pago(p_pago uuid, p_motivo text) returns timestamptz
  language plpgsql security definer set search_path = ''
as $$
declare
  v_pago public.pagos;
  v_motivo text := nullif(btrim(p_motivo), '');
begin
  select * into v_pago from public.pagos g where g.id = p_pago for update;
  if not found or not coalesce(v_pago.sucursal_id in (select privado.sucursales_como('{dueno,recepcion}')), false) then
    raise exception 'un cobro lo cancelan recepción y el dueño, de sus sucursales' using errcode = '42501';
  end if;
  if v_motivo is null or char_length(v_motivo) > 300 then
    raise exception 'un cobro se cancela con su motivo, de hasta 300 letras' using errcode = '22023';
  end if;
  if v_pago.cancelado_en is not null then
    raise exception 'ese cobro ya está cancelado' using errcode = '55000';
  end if;
  perform privado.cerrojo_de_caja(v_pago.sucursal_id);
  if exists (select 1 from public.cortes c where c.id = v_pago.corte_id and c.cerrado_en is not null) then
    raise exception 'el corte de ese cobro ya se cerró: no cambia' using errcode = '55000';
  end if;
  update public.pagos g
  set cancelado_en = now(), cancelado_por = (select auth.uid()), cancelo = privado.nombre_en(v_pago.empresa_id),
      motivo_cancelacion = v_motivo
  where g.id = v_pago.id;
  return now();
end
$$;

-- Recepción o el dueño cierran el corte abierto de una de sus sucursales con lo que contaron en efectivo (en pesos como
-- texto) y, si quieren, una nota. Los totales los suma la base. Devuelve el corte cerrado.
create function privado.cerrar_corte(p_sucursal uuid, p_efectivo_contado text, p_nota text default null)
returns table (corte_id uuid, efectivo numeric, tarjeta numeric, transferencia numeric, cobros integer, cancelados integer,
               efectivo_contado numeric, diferencia numeric, cerrado_en timestamptz)
  language plpgsql security definer set search_path = ''
as $$
declare
  v_contado numeric;
  v_nota text := nullif(btrim(p_nota), '');
  v_corte public.cortes;
begin
  if p_sucursal is null or not coalesce(p_sucursal in (select privado.sucursales_como('{dueno,recepcion}')), false) then
    raise exception 'el corte lo cierran recepción y el dueño, de sus sucursales' using errcode = '42501';
  end if;
  v_contado := privado.dinero(p_efectivo_contado);
  if char_length(v_nota) > 500 then
    raise exception 'la nota del corte lleva hasta 500 letras' using errcode = '22023';
  end if;
  perform privado.cerrojo_de_caja(p_sucursal);
  -- los totales en cero los reemplaza el disparador por las sumas de verdad
  update public.cortes c
  set cerrado_en = now(), cerrado_por = (select auth.uid()), cerro = privado.nombre_en(c.empresa_id),
      efectivo_contado = v_contado, nota = v_nota, efectivo = 0, tarjeta = 0, transferencia = 0, cobros = 0, cancelados = 0
  where c.sucursal_id = p_sucursal and c.cerrado_en is null
  returning * into v_corte;
  if v_corte.id is null then
    raise exception 'no hay cobros por cortar en esa sucursal' using errcode = '55000';
  end if;
  return query select v_corte.id, v_corte.efectivo, v_corte.tarjeta, v_corte.transferencia, v_corte.cobros, v_corte.cancelados,
                      v_corte.efectivo_contado, v_corte.diferencia, v_corte.cerrado_en;
end
$$;

-- ── Leer: el saldo, los totales de cada presupuesto y los de un corte ────────────────────────────────
-- Con los permisos de quien llama: deciden las reglas por fila (D6).

-- Lo aceptado (los presupuestos aceptados), lo pagado (los cobros vigentes) y el saldo; negativo, a favor
create function public.saldo_del_paciente(p_paciente uuid) returns table (aceptado numeric, pagado numeric, saldo numeric)
  language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_aceptado numeric;
  v_pagado numeric;
begin
  if not exists (select 1 from public.pacientes p where p.id = p_paciente)
     or not exists (select 1 from public.pacientes p
                    where p.id = p_paciente and p.empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}'))) then
    raise exception 'ese paciente no existe o no es de tu clínica' using errcode = '42501';
  end if;
  select coalesce(sum(pa.precio - pa.descuento), 0) into v_aceptado
  from public.partidas pa
  join public.presupuestos pr on pr.id = pa.presupuesto_id
  where pr.paciente_id = p_paciente and pr.estado = 'aceptado';
  select coalesce(sum(g.monto), 0) into v_pagado
  from public.pagos g
  where g.paciente_id = p_paciente and g.cancelado_en is null;
  return query select v_aceptado, v_pagado, v_aceptado - v_pagado;
end
$$;

-- De cada presupuesto del paciente: la suma de sus precios, de sus descuentos, su total y lo abonado a él (vigente)
create function public.totales_de_presupuestos(p_paciente uuid)
returns table (presupuesto_id uuid, subtotal numeric, descuento numeric, total numeric, pagado numeric)
  language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not exists (select 1 from public.pacientes p
                 where p.id = p_paciente and p.empresa_id in (select privado.empresas_como('{dueno,doctor,recepcion}'))) then
    raise exception 'ese paciente no existe o no es de tu clínica' using errcode = '42501';
  end if;
  return query
  select pr.id,
         coalesce((select sum(pa.precio) from public.partidas pa where pa.presupuesto_id = pr.id), 0),
         coalesce((select sum(pa.descuento) from public.partidas pa where pa.presupuesto_id = pr.id), 0),
         coalesce((select sum(pa.precio - pa.descuento) from public.partidas pa where pa.presupuesto_id = pr.id), 0),
         coalesce((select sum(g.monto) from public.pagos g where g.presupuesto_id = pr.id and g.cancelado_en is null), 0)
  from public.presupuestos pr
  where pr.paciente_id = p_paciente
  order by pr.creado_en, pr.id;
end
$$;

-- Los totales de un corte: si está cerrado, los que guardó al cerrarse; si está abierto, en vivo
create function public.totales_del_corte(p_corte uuid)
returns table (efectivo numeric, tarjeta numeric, transferencia numeric, cobros integer, cancelados integer)
  language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_corte public.cortes;
begin
  select * into v_corte from public.cortes c where c.id = p_corte;
  if not found then
    raise exception 'ese corte no existe o no es de tu caja' using errcode = '42501';
  end if;
  if v_corte.cerrado_en is not null then
    return query select v_corte.efectivo, v_corte.tarjeta, v_corte.transferencia, v_corte.cobros, v_corte.cancelados;
    return;
  end if;
  return query select * from privado.sumas_del_corte(p_corte);
end
$$;

-- ── Las envolturas que la API alcanza (/rest/v1/rpc/...), con los permisos de quien llama ────────────

create function public.guardar_presupuesto(p_presupuesto uuid, p_paciente uuid, p_sucursal uuid, p_partidas jsonb,
                                           p_nota text default null, p_version integer default null)
returns table (presupuesto_id uuid, version integer)
  language sql security invoker set search_path = ''
as $$
  select * from privado.guardar_presupuesto(p_presupuesto, p_paciente, p_sucursal, p_partidas, p_nota, p_version)
$$;
create function public.aceptar_presupuesto(p_presupuesto uuid, p_version integer, p_firma jsonb) returns timestamptz
  language sql security invoker set search_path = ''
as $$
  select privado.aceptar_presupuesto(p_presupuesto, p_version, p_firma)
$$;
create function public.cancelar_presupuesto(p_presupuesto uuid, p_motivo text default null) returns timestamptz
  language sql security invoker set search_path = ''
as $$
  select privado.cancelar_presupuesto(p_presupuesto, p_motivo)
$$;
create function public.registrar_pago(p_paciente uuid, p_sucursal uuid, p_monto text, p_metodo public.metodo_pago,
                                      p_referencia text default null, p_presupuesto uuid default null)
returns table (pago_id uuid, folio integer, corte_id uuid, recibido_en timestamptz)
  language sql security invoker set search_path = ''
as $$
  select * from privado.registrar_pago(p_paciente, p_sucursal, p_monto, p_metodo, p_referencia, p_presupuesto)
$$;
create function public.cancelar_pago(p_pago uuid, p_motivo text) returns timestamptz
  language sql security invoker set search_path = ''
as $$
  select privado.cancelar_pago(p_pago, p_motivo)
$$;
create function public.cerrar_corte(p_sucursal uuid, p_efectivo_contado text, p_nota text default null)
returns table (corte_id uuid, efectivo numeric, tarjeta numeric, transferencia numeric, cobros integer, cancelados integer,
               efectivo_contado numeric, diferencia numeric, cerrado_en timestamptz)
  language sql security invoker set search_path = ''
as $$
  select * from privado.cerrar_corte(p_sucursal, p_efectivo_contado, p_nota)
$$;

grant execute on function
  privado.guardar_presupuesto(uuid, uuid, uuid, jsonb, text, integer), privado.aceptar_presupuesto(uuid, integer, jsonb),
  privado.cancelar_presupuesto(uuid, text), privado.registrar_pago(uuid, uuid, text, public.metodo_pago, text, uuid),
  privado.cancelar_pago(uuid, text), privado.cerrar_corte(uuid, text, text), privado.sumas_del_corte(uuid),
  public.guardar_presupuesto(uuid, uuid, uuid, jsonb, text, integer), public.aceptar_presupuesto(uuid, integer, jsonb),
  public.cancelar_presupuesto(uuid, text), public.registrar_pago(uuid, uuid, text, public.metodo_pago, text, uuid),
  public.cancelar_pago(uuid, text), public.cerrar_corte(uuid, text, text),
  public.saldo_del_paciente(uuid), public.totales_de_presupuestos(uuid), public.totales_del_corte(uuid)
  to authenticated;
