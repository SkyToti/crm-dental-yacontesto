-- La bitácora del dueño (subfase 1.7; decisión de Diego del 9-oct-2026, D2): el paciente de cada renglón del
-- expediente.
--
-- La bitácora anota lo del expediente sin su contenido (1.1): qué fila y qué campos cambiaron. La pantalla del dueño
-- dice además de qué paciente es («La Dra. Ruiz cerró una nota del expediente de Ana López»). Para eso, de los ids de
-- filas clínicas que trae la bitácora, esta función da el paciente de cada una:
--  - nunca el contenido: solo el id de la fila y el de su paciente;
--  - solo al dueño, con la sesión completa, y solo de su empresa (privado.empresas_como, que la exige);
--  - no deja renglón en consultas: no es abrir el expediente. No dice más de lo que ya le enseña «Quién lo abrió»
--    (quién y de qué paciente).
-- Como las demás del expediente, vive en privado y la app llega por su envoltura en public (1.6).
--
-- Probado en supabase/tests/017_bitacora_del_dueno.test.sql.

create function privado.pacientes_de_la_bitacora(p_empresa uuid, p_filas uuid[])
  returns table (fila_id uuid, paciente_id uuid)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_empresa is null or p_empresa not in (select privado.empresas_como('{dueno}')) then
    raise exception 'solo el dueño ve de quién es cada renglón del expediente en la bitácora' using errcode = '42501';
  end if;
  if coalesce(array_length(p_filas, 1), 0) > 500 then
    raise exception 'a lo más 500 filas por consulta' using errcode = '22023';
  end if;
  return query
    select n.id, n.paciente_id from clinico.notas n where n.empresa_id = p_empresa and n.id = any (p_filas)
    union all
    select h.id, h.paciente_id from clinico.historia_clinica h where h.empresa_id = p_empresa and h.id = any (p_filas)
    union all
    select o.id, o.paciente_id from clinico.odontograma o where o.empresa_id = p_empresa and o.id = any (p_filas)
    union all
    select c.id, c.paciente_id from clinico.consentimientos c where c.empresa_id = p_empresa and c.id = any (p_filas)
    union all
    select f.id, f.paciente_id from clinico.firmas f where f.empresa_id = p_empresa and f.id = any (p_filas);
end
$$;
grant execute on function privado.pacientes_de_la_bitacora(uuid, uuid[]) to authenticated;

create function public.pacientes_de_la_bitacora(p_empresa uuid, p_filas uuid[])
  returns table (fila_id uuid, paciente_id uuid)
  language sql stable security invoker set search_path = ''
as $$
  select * from privado.pacientes_de_la_bitacora(p_empresa, p_filas)
$$;
comment on function public.pacientes_de_la_bitacora(uuid, uuid[]) is
  'El paciente de cada fila del expediente que trae la bitácora, para el dueño: solo ids, nunca el contenido.';
grant execute on function public.pacientes_de_la_bitacora(uuid, uuid[]) to authenticated;
