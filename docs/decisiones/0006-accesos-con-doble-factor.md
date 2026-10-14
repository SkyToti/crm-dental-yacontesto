# 0006 · Los accesos: doble factor obligatorio, contraseña temporal y alta por una función de Vercel

**Fecha:** 7-oct-2026 · **Estado:** vigente (Diego aprobó el plan de la subfase 1.2 y sus cuatro decisiones)

## Contexto

- **El plan pedía el TOTP obligatorio, exigido en la base**, no solo en la pantalla: sin el segundo factor no se lee nada, aunque la app falle.
- **Datos de Supabase (documentación consultada el 7-oct):**
  - el TOTP es gratis y viene prendido en todo proyecto;
  - el token dice el nivel en `aal`, y un token sin ese dato cuenta como `aal1`;
  - `app_metadata` solo la escribe la llave secreta, no el usuario;
  - la caducidad de sesiones por inactividad es del plan Pro (REVISION-STACK [22]).
- **El proyecto firma sus tokens con ES256** (su JWKS público, 7-oct): una función puede validarlos sin preguntarle a Supabase Auth.
- **Diego decidió, el 7-oct:**
  1. que la base también vigile la contraseña temporal;
  2. cerrar la sesión a los 5 minutos sin uso;
  3. que el dueño dé de alta personal (doctores y recepción), y que `miembros` lleve el nombre;
  4. «cambiar de usuario» a mi criterio, sabiendo que **el CRM se usará sobre todo en las PC de las clínicas**.

## Decisión

**La sesión completa: aal2 y sin contraseña temporal** (`privado.sesion_completa()`).
- La exigen las cinco funciones de permisos de `privado` (`mis_empresas`, `empresas_como`, `sucursales_como`, `puesto_en` y `doctor_en`) y las dos reglas de «solo su renglón» (`miembros` y `miembro_sucursales`).
- Como casi todas las reglas por fila, los disparadores y el expediente pasan por esas funciones, sin sesión completa la base da 0 filas en cada tabla y no abre el expediente.
- **La marca de la contraseña temporal** es `app_metadata.contrasena_temporal`: solo la escribe la llave secreta.

**El alta de personal: una función de Vercel y una función de la base.**
- `POST /api/personal` (`apps/web/api/personal.ts`) es el único lugar con la llave secreta, y la usa solo para Supabase Auth: crea la cuenta con el correo confirmado (no manda correos) y una contraseña temporal de unos 79 bits, marcada.
- El alta en la empresa la hace `public.alta_de_personal` **con el token del dueño** (`SECURITY INVOKER`): deciden las reglas por fila y la bitácora anota al dueño. Si la base dice que no, la función borra la cuenta recién creada.
- **Por la app, el dueño solo da de alta doctores y recepción.** A otro dueño y al asistente de WhatsApp los da de alta YaContesto con la llave secreta (`packages/db/semilla/usuarios.ts`), al instalar.
- La contraseña temporal se ve una sola vez, en la pantalla del dueño, y se entrega en persona.

**Cambiar la temporal: `POST /api/contrasena`.**
- Solo sirve si el token trae la marca y el segundo factor. Pone la nueva y quita la marca en el mismo paso, con la llave secreta.
- **Supabase Auth cierra todas las sesiones de quien cambia su contraseña** (sus registros dicen «Session not found» justo después, 7-oct). Por eso la app entra sola con la contraseña recién escrita y pide el código una vez más.

**En la pantalla compartida (la PC de recepción, o la tableta):**
- **Se cierra sola a los 5 minutos sin uso**, con un aviso 30 s antes (`MINUTOS_SIN_USO` en `@crm/dominio/accesos`).
  - Cuenta con el reloj de pared y el último uso queda en el navegador: también al volver del reposo, al recargar y entre pestañas.
  - Sin registro del último uso, la sesión guardada se da por vencida.
- **«Cambiar de usuario» cierra solo la sesión de esa pantalla** (`signOut` con `scope: "local"`), no la del celular de esa persona.
  - La pantalla recuerda quién la ha usado (nombre y correo, nada secreto): se toca el nombre y faltan la contraseña y el código.
  - **No hay PIN:** sería un factor más débil que la contraseña.
- **La empresa y la sucursal activas** se eligen después de entrar. Si hay una sola, se elige sola, y la elección se recuerda por persona. Elegir no da permisos: solo decide qué agenda se muestra.

## Consecuencias

- **Pruebas:**
  - `009_doble_factor` y `010_alta_de_personal` (pgTAP). Con `aal1`, sin `aal` o con la marca, cada puesto ve 0 filas en las 12 tablas de `public`, cuya lista se compara exacta contra el catálogo.
  - El 7-oct se rompió la regla de 10 maneras, una por una, y cada vez se puso roja su prueba.
  - La prueba de punta a punta corre contra la nube: `corepack pnpm --filter @crm/web e2e`.
- **Lo que no cubre el plan gratis:**
  - un token robado sirve hasta que vence (1 h);
  - la sesión no caduca sola en el servidor: el cierre por falta de uso lo hace la app;
  - no hay bloqueo de contraseñas filtradas.
- **El asistente de WhatsApp también necesita `aal2`.** En la subfase 1.5 su función entrará con contraseña y TOTP, los dos guardados en Vercel.
- **Quedan para después:**
  - restablecer una contraseña olvidada o un factor perdido; **hecho en la holgura (13-oct, `0012`, D2 y D3)**;
  - dar de baja desde la app; **hecho en la holgura (13-oct, `0012`, D2)**;
  - sumar a una empresa a alguien que ya tiene cuenta en otra (hoy el alta responde 409).
