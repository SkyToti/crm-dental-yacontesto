-- Las funciones de permisos, fuera de la API.
--
-- El Asesor de Seguridad de Supabase avisó el 7-oct-2026, en cuanto se aplicaron los cimientos (aviso 0029):
-- public.mis_empresas() es SECURITY DEFINER y cualquier usuario con sesión la podía llamar por la API
-- (/rest/v1/rpc/mis_empresas). Solo devolvía sus propias empresas, pero una función que corre con
-- privilegios de dueño no tiene por qué estar expuesta. Vive en «privado», que la API no expone; las
-- reglas por fila la siguen usando igual (guardan la función, no su nombre, así que no hay que tocarlas).

create schema privado;
comment on schema privado is
  'Funciones de permisos que usan las reglas por fila. La API de Supabase no expone este esquema.';
revoke all on schema privado from public;
grant usage on schema privado to authenticated;

alter function public.mis_empresas() set schema privado;
