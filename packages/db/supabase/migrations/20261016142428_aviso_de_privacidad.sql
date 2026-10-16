-- El aviso de privacidad de cada clínica (F2.0, docs/PLAN-FASE-2.md; docs/decisiones/0013).
--
-- El enlace (https) a su aviso integral: la LFPDPPP pide el aviso para recabar datos personales (arts. 14 a 16), y el CRM
-- los recaba desde el primer día. Lo pone YaContesto al dar de alta la clínica (packages/db/semilla/alta.ts, con la llave
-- secreta), y recepción lo tiene a la mano al dar de alta a un paciente. Lo leen todos los de la empresa, con el permiso
-- que ya tenían sobre empresas; nadie de la app lo cambia todavía (el dueño, desde «Clínica», en F2.1). La empresa de
-- demostración no tiene: va null. El texto es de la clínica y lo revisa su abogado (D5 del plan de la fase 2).

alter table public.empresas add column aviso_de_privacidad text
  constraint empresas_aviso_de_privacidad_es_un_enlace check (
    aviso_de_privacidad ~ '^https://[^/?#[:space:]]+\.[^/?#[:space:]]+(/[^[:space:]]*)?$'
    and char_length(aviso_de_privacidad) <= 500
  );
comment on column public.empresas.aviso_de_privacidad is
  'El enlace (https) al aviso de privacidad integral de la clínica. Lo pone YaContesto al darla de alta y recepción lo ve '
  'al dar de alta a un paciente. La misma regla que @crm/dominio/plantilla (avisoDePrivacidadValido).';
