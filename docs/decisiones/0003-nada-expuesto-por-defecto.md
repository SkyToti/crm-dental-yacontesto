# 0003 · Nada expuesto por defecto, y el expediente solo por funciones

**Fecha:** 7-oct-2026 · **Estado:** vigente

## Contexto

- **Lo que Supabase concede de fábrica:** todo en `public` a `anon` y `authenticated` (la API pública). Ahí, la única defensa son las reglas por fila.
- **La falla típica de estos sistemas es una regla insuficiente.** Un ejemplo: los sitios hechos con Lovable, CVE-2025-48757, de 9.3.
- **Lo que pide la NOM-024 (3.42):** registrar las actividades de los usuarios, no solo los cambios.

## Decisión

1. **Se revoca lo que Supabase concede por defecto en `public`** a `anon` y `authenticated`, en tablas, secuencias y funciones.
   - **Además, el `EXECUTE` de toda función nueva a `PUBLIC`, de forma global.** PostgreSQL lo concede por defecto, y no se quita por esquema.
   - Lo encontró la prueba `001_aislamiento` el 7-oct: sin sesión se podía llamar a `mis_empresas()`.
2. **Cada tabla y cada función concede lo suyo, explícito.**
   - `002_guardas` falla si una tabla de `public` está sin reglas por fila, si `anon` tiene un permiso o si una función `SECURITY DEFINER` no fija su `search_path`.
   - También falla si `authenticated` ejecuta una función fuera de su lista.
3. **El expediente se lee solo por funciones** (desde la subfase 1.1).
   - Las tablas clínicas viven en un esquema que la API no expone.
   - La app llama funciones que revisan el puesto y la sucursal, anotan la consulta y devuelven solo lo necesario.
   - Las reglas por fila se quedan como segunda capa.

## Consecuencias

- **Cada función o tabla nueva lleva un paso más:** conceder y agregarla a la lista de `002_guardas`. Es a propósito.
- **El asistente de WhatsApp y la recepción no pueden leer notas clínicas** aunque una pantalla tenga un error.
