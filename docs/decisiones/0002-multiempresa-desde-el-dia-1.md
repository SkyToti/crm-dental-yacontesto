# 0002 · Multiempresa desde el día 1

**Fecha:** 7-oct-2026 · **Estado:** vigente

## Contexto

- **El estudio lo dejaba para el final.** Ponía «varias empresas en un mismo sistema» en la fase 4 (meses 10 a 12), porque pensaba en el CRM de un solo grupo.
- **Ahora el CRM es un producto de YaContesto** para venderse a muchas clínicas.
- **El bot enseñó el costo de no tenerlo:**
  - su base no tiene `clinica_id`;
  - dos clínicas en el mismo proyecto se verían entre sí;
  - cada clínica paga su propio proyecto de Supabase, y el plan gratis solo deja dos (`../CLAUDE.md` §4).

## Decisión

- **Toda tabla de negocio lleva `empresa_id`** (la empresa es el cliente que paga: una clínica o un grupo). Las sucursales cuelgan de ella.
- **Las reglas por fila filtran con `privado.mis_empresas()`.**
  - Es una función `SECURITY DEFINER` con `search_path` vacío, que lee `miembros` sin pasar por sus propias reglas.
  - Vive en `privado`, fuera de la API: nació en `public` y el Asesor de Seguridad avisó que así se podía llamar por `/rest/v1/rpc` (ver 0003).
  - Se usa envuelta en `select`, que es la recomendación de rendimiento de Supabase.
- **Una persona puede ser miembro de varias empresas**, con un puesto en cada una.
- **Dar de baja a un miembro** (`activo = false`) le cierra la puerta en la siguiente consulta, no cuando caduque su sesión.

## Consecuencias

- **Una clínica nueva es una fila, no un proyecto nuevo de Supabase.** Hoy cada clínica del bot pide el suyo, y el plan gratis solo deja dos.
- **El riesgo número uno pasa a ser una regla mal escrita** que deja ver otra empresa. Por eso:
  - cada tabla nueva entra con su prueba de aislamiento;
  - `002_guardas` revisa el catálogo en cada `pnpm check`.
