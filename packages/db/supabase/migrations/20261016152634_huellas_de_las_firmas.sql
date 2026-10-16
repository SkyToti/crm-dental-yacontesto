-- La copia de las firmas fuera de Supabase (F2.0, docs/PLAN-FASE-2.md; docs/decisiones/0013).
--
-- Los respaldos de la base (PITR) no traen los archivos de Storage (REVISION-STACK, fuente 16): packages/db/semilla/firmas.ts
-- baja cada firma de la cubeta «expediente» con la llave secreta y comprueba su SHA-256 contra clinico.firmas. Para eso
-- necesita saber qué firmas hay y su huella, y eso es justo lo que da esta función: la ruta del archivo y su huella, de
-- todas las empresas, en orden de ruta, y nada más del expediente (ni el nombre de quien firmó, ni de qué documento es).
--
-- La llave secreta no entra a clinico (002_guardas): la que lee corre con privilegios y vive en privado, y su envoltura en
-- public la deja llamar por la API. Las dos, solo a la llave secreta, como public.reiniciar_la_demostracion(); la de privado
-- revisa además el token. No deja renglón en consultas: no es una persona leyendo un expediente.

create function privado.huellas_de_las_firmas() returns table (archivo text, huella text)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'solo la copia de las firmas, con la llave secreta' using errcode = '42501';
  end if;
  return query select f.archivo, f.huella from clinico.firmas f order by f.archivo;
end
$$;
revoke execute on function privado.huellas_de_las_firmas() from public, anon, authenticated;
grant execute on function privado.huellas_de_las_firmas() to service_role;

create function public.huellas_de_las_firmas() returns table (archivo text, huella text)
  language sql stable set search_path = ''
as $$
  select h.archivo, h.huella from privado.huellas_de_las_firmas() h
$$;
comment on function public.huellas_de_las_firmas() is
  'La ruta y la huella (SHA-256) de cada firma del expediente, para su copia fuera de Supabase: '
  'packages/db/semilla/firmas.ts. Solo la llave secreta.';
revoke execute on function public.huellas_de_las_firmas() from public, anon, authenticated;
grant execute on function public.huellas_de_las_firmas() to service_role;
