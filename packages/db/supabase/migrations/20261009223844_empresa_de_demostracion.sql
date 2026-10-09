-- La empresa de demostración (subfase 1.7; decisión de Diego del 9-oct-2026, D1: «el sello de demo»).
--
-- La «Clínica Dental Ejemplo» se reinicia antes de cada demo de venta, pero desde 1.6 tiene expediente, y lo del
-- expediente no se borra (1.1 y 1.6). Esta migración no afloja esa regla para las clínicas reales:
--
--  - el sello `demostracion` se pone al crear la empresa y nadie lo cambia después (ni la llave maestra); solo puede
--    haber una empresa con él: la Clínica Dental Ejemplo, que se marca aquí mismo;
--  - solo ella se puede borrar entera, con su expediente, y solo por una puerta: public.reiniciar_la_demostracion(), que
--    solo ejecuta la llave secreta. La función marca, solo dentro de su transacción, qué empresa se está reiniciando, y
--    los disparadores del expediente dejan pasar el borrado de esa y de ninguna otra. Borrar la empresa directo, aun con
--    la llave secreta, sigue sin poder; cambiar lo del expediente, nunca, ni en la demo;
--  - sus firmas en Storage las borra solo la llave secreta, y solo las de la empresa de demostración;
--  - la bitácora y las consultas no se borran nunca, tampoco las de la demo (no llevan llave foránea).
--
-- Probado en supabase/tests/016_demostracion.test.sql.

alter table public.empresas add column demostracion boolean not null default false;
comment on column public.empresas.demostracion is
  'La empresa de demostración (la Clínica Dental Ejemplo, para las demos de venta): se marca al crearla y no cambia; '
  'solo hay una. Solo ella se reinicia entera, con su expediente, por public.reiniciar_la_demostracion().';

-- La que ya existe: la de la semilla (packages/db/semilla/semilla.ts, EMPRESA_EJEMPLO). Va antes del disparador, que
-- después ya no deja poner el sello.
update public.empresas set demostracion = true where id = 'e1e00000-0000-4000-8000-000000000001';

create unique index empresas_una_de_demostracion on public.empresas ((true)) where demostracion;

create function privado.sello_de_demostracion_no_cambia() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.demostracion is distinct from old.demostracion then
    raise exception 'el sello de demostración se pone al crear la empresa y no cambia' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger sello_de_demostracion before update on public.empresas
  for each row execute function privado.sello_de_demostracion_no_cambia();

-- ¿Este borrado es el reinicio de la empresa de demostración? Solo dentro de reiniciar_la_demostracion() y con el token
-- de la llave secreta. Lo leen los disparadores del expediente, que corren cuando el renglón de la empresa ya se borró:
-- por eso la marca va en la transacción y no se busca la empresa.
create function privado.se_borra_la_demostracion(p_empresa uuid) returns boolean
  language sql stable set search_path = ''
as $$
  select coalesce((select auth.role()) = 'service_role', false)
     and coalesce(current_setting('crm.borrando_demostracion', true), '') = p_empresa::text
$$;

-- ¿Es la empresa de demostración? Para Storage, que borra antes que la empresa (con la llave secreta, en otra petición)
create function privado.es_de_demostracion(p_empresa uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.empresas e where e.id = p_empresa and e.demostracion)
$$;
-- Los disparadores que las llaman corren con el rol de quien borra: la llave secreta (el servidor de Storage, la puerta)
grant execute on function privado.se_borra_la_demostracion(uuid), privado.es_de_demostracion(uuid) to service_role;

-- ── La puerta: solo la llave secreta ─────────────────────────────────────────────────────────────────

create function public.reiniciar_la_demostracion() returns uuid
  language plpgsql set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'solo YaContesto reinicia la demostración, con la llave secreta' using errcode = '42501';
  end if;
  select e.id into v_empresa from public.empresas e where e.demostracion;
  if v_empresa is null then
    return null;
  end if;
  perform set_config('crm.borrando_demostracion', v_empresa::text, true);
  delete from public.empresas where id = v_empresa;
  perform set_config('crm.borrando_demostracion', '', true);
  return v_empresa;
end
$$;
comment on function public.reiniciar_la_demostracion() is
  'Borra la empresa de demostración entera, con su expediente (packages/db/semilla/reiniciar.ts la vuelve a cargar). '
  'Solo la llave secreta. Devuelve su id, o null si no hay.';
revoke execute on function public.reiniciar_la_demostracion() from public, anon, authenticated;
grant execute on function public.reiniciar_la_demostracion() to service_role;

-- ── Lo del expediente solo crece, salvo el reinicio de la demo ───────────────────────────────────────

-- Como privado.no_se_cambia (que sigue cuidando la bitácora y las consultas), pero deja pasar el reinicio de la demo
create function privado.solo_crece() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and privado.se_borra_la_demostracion(old.empresa_id) then
    return old;
  end if;
  raise exception '% no se cambia ni se borra', tg_table_schema || '.' || tg_table_name
    using hint = 'Lo que haya que corregir se corrige agregando un renglón nuevo.';
end
$$;

drop trigger no_se_cambia on clinico.historia_clinica;
create trigger no_se_cambia before update or delete on clinico.historia_clinica
  for each row execute function privado.solo_crece();
drop trigger no_se_cambia on clinico.odontograma;
create trigger no_se_cambia before update or delete on clinico.odontograma
  for each row execute function privado.solo_crece();
drop trigger no_se_cambia on clinico.consentimientos;
create trigger no_se_cambia before update or delete on clinico.consentimientos
  for each row execute function privado.solo_crece();
drop trigger no_se_cambia on clinico.firmas;
create trigger no_se_cambia before update or delete on clinico.firmas
  for each row execute function privado.solo_crece();

-- La nota: lo de 1.1, más el reinicio de la demo
create or replace function privado.cuidar_nota() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and privado.se_borra_la_demostracion(old.empresa_id) then
    return old;
  end if;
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

-- Los archivos del expediente: lo de 1.6, más las firmas de la demo con la llave secreta
create or replace function privado.archivo_del_expediente_no_cambia() returns trigger
  language plpgsql set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  if old.bucket_id is distinct from 'expediente' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' and coalesce((select auth.role()) = 'service_role', false) then
    begin
      v_empresa := split_part(old.name, '/', 1)::uuid;
    exception when invalid_text_representation then
      v_empresa := null;
    end;
    if v_empresa is not null and privado.es_de_demostracion(v_empresa) then
      return old;
    end if;
  end if;
  if tg_op = 'DELETE'
     or (to_jsonb(new) - '{metadata,updated_at,last_accessed_at,user_metadata}'::text[])
        is distinct from (to_jsonb(old) - '{metadata,updated_at,last_accessed_at,user_metadata}'::text[]) then
    raise exception 'los archivos del expediente no se cambian ni se borran' using errcode = '42501';
  end if;
  return new;
end
$$;
