# 0013 · Producción y puesta en marcha: la plantilla, el alta con un comando, el aviso de privacidad, el esquema comparado y la copia de las firmas

**Fecha:** 16-oct-2026 · **Estado:** vigente (Diego aprobó el plan de F2.0 el 16-oct, con el cambio del catálogo; encargo CRM-F2.0)

## Contexto

- **Una clínica nueva solo se podía dar de alta con SQL o con la semilla** (`docs/PLAN-FASE-2.md`, «De dónde parte»). Para una piloto hace falta un comando, sin SQL a mano.
- **No hay piloto ni producción todavía.** D3 (la piloto), D4 (cuándo se paga) y D8 (el dominio) siguen abiertas: todo se ensayó en el proyecto de desarrollo con la «Clínica Piloto Ficticia».
- **Lo que asegura que producción quede igual que el código** no existía: las migraciones se cotejaban una por una (md5), pero no el esquema que dejan.
- **Los respaldos de la base (PITR) no traen los archivos de Storage** (REVISION-STACK, fuente 16): las firmas del expediente necesitan su propia copia.
- **El aviso de privacidad de cada clínica** no tenía dónde vivir: la LFPDPPP lo pide para recabar datos personales (arts. 14 a 16), y el CRM los recaba desde el primer día.

## Decisión

**D1 · La plantilla es una hoja de Excel, y la llena la clínica** (Diego, 16-oct). Con JSON, alguien de YaContesto tendría que pasarla a mano.
- **Una hoja por tema:** Clínica (el nombre y el enlace del aviso), Sucursales (con su zona), Sillones, Servicios (duración y precio), Doctores (cédula, especialidad y correo si entra al CRM), Horarios («lunes a viernes», «2 pm»; un turno partido son dos renglones) y Personal (al menos dos dueños, 0012 D3, y recepción con sus sucursales). Más las instrucciones.
- **El doctor que también es dueño** va en las dos hojas con el mismo correo: una sola cuenta de dueño, ligada a su ficha (0005, decisión 2).
- **`@crm/dominio/plantilla`** la lee (con `@crm/dominio/hojas`, que ahora lee cada hoja por su nombre) y da todos los errores de un jalón, con su hoja, su renglón y su columna. Cada celda, con Zod; lo que cruza hojas, con las reglas que pondría la base.
- **Las sucursales de recepción se separan solo con coma** («Matriz, Norte» o «todas»): una sucursal se puede llamar «Juárez y Reforma». Los días sí se separan también con «y».

**D2 · El alta va por la API con la llave secreta, sin migración** (`packages/db/semilla/alta.ts`).
- Sin `--si`, el ensayo: las filas de cada tabla y las cuentas.
- Con `--si`: revisa antes que no existan la clínica ni los correos, crea en orden (como `cargar.ts` y `usuarios.ts`), cuadra tabla por tabla y, si algo truena a medias, borra lo que creó en esa corrida (la empresa en cascada y sus cuentas; la bitácora se queda). Las temporales salen una vez; `--credenciales` solo escribe en `.pruebas/`.
- **En producción, el `--si` lo corre Diego**: crea cuentas.
- **Se descartó** una función de la base que lo creara todo en una transacción: duplicaba en SQL lo que ya valida Zod, y las cuentas de Auth no entran en esa transacción de todos modos.

**D3 · El aviso de privacidad es un enlace en `empresas.aviso_de_privacidad`.**
- Solo un enlace https completo, sin espacios y de 500 caracteres o menos: la misma regla en la base y en `@crm/dominio/plantilla` (`pruebas/alta.test.ts` las compara caso por caso).
- **Obligatorio en la plantilla**; en la base puede ir vacío (la demo no tiene).
- **Recepción lo ve arriba del alta de un paciente** (Pacientes y la cita nueva): «Abrir el aviso» en otra pestaña y «Copiar el enlace» para mandárselo. Sin aviso, no sale nada.
- Lo leen todos los de la empresa; nadie de la app lo cambia todavía: el dueño, desde «Clínica», en F2.1.
- El texto es de la clínica y lo revisa su abogado (D5 del plan).

**D4 · El esquema se compara con una función del catálogo, no con `execute_sql`** (el cambio al plan que aprobó Diego el 16-oct). Con `execute_sql`, cientos de objetos pasarían por el chat y copiarlos a mano mete errores.
- **`public.catalogo_del_esquema()`** da la foto de lo que deciden las migraciones en `public`, `privado` y `clinico`, y lo nuestro en Storage y en Realtime: tablas y reglas por fila, columnas, restricciones, índices, reglas, funciones (si corren con privilegios, su `search_path` y la huella de su cuerpo), quién de la API las ejecuta, permisos por tabla y por columna, disparadores, tipos, Realtime, la cubeta, las extensiones y lo que recibe por omisión lo que se cree después. Ningún dato. Solo la llave secreta; corre con los permisos de quien la llama (el catálogo lo lee cualquier rol).
- **`packages/db/semilla/esquema.ts`** aplica las migraciones desde cero en PGlite, pide la misma foto a la nube por la API (de mil en mil) y la compara renglón por renglón. **Contra desarrollo, el 16-oct: igual, 673 de 673.**
- **Lo que difiere por la versión** (PGlite corre PostgreSQL 18.3; la nube, 17.11): 18 guarda las NOT NULL también como restricciones (`contype 'n'`, 137 en PGlite y 0 en la nube) y 17 no. La foto las deja fuera de las restricciones y las compara por columna (137 en las dos).
- **Lo que difería sin ser de versión**, y se arregló:
  - la restricción de la zona horaria guarda un instante, y PostgreSQL lo escribe en la zona de la sesión (PGlite toma la de la PC, `Etc/GMT+6`; la API, UTC). La foto local se toma en UTC;
  - los fines de línea: git en Windows (`core.autocrlf`) puede sacar una migración con `\r\n`, y el cuerpo de sus funciones de varios renglones ya no era el de la nube (pasó con la de agenda y pacientes, sacada otra vez por git después de romperla a propósito: 2 funciones). PGlite aplica ahora las migraciones en LF (`pruebas/entorno.ts`), como las tiene la nube y como ya se comparaba el md5.
- **Con las 17 migraciones, el 16-oct: igual, 677 de 677.**

**D5 · La copia de las firmas sale con la ruta y la huella de cada una, por `public.huellas_de_las_firmas()`.**
- La llave secreta no entra a `clinico` (002_guardas). La que lee corre con privilegios en `privado` y revisa el token; su envoltura en `public` la deja llamar por la API. Las dos, solo a la llave secreta, como `reiniciar_la_demostracion()`.
- Da la ruta y la huella de todas las empresas, y nada más: ni el nombre de quien firmó, ni de qué documento es. No deja renglón en `consultas`: no es una persona leyendo un expediente.
- **`packages/db/semilla/firmas.ts`** baja lo que la copia no tenga ya con la misma huella, comprueba cada SHA-256, no guarda la que no cuadra, y al final vuelve a leer la copia del disco y la cuadra con la base en número y en huella.
- En desarrollo, a `.pruebas/copia-de-firmas/`. El destino de producción (R2 u otro) lo abre Diego.

**D6 · A qué proyecto apunta cada script** (`packages/db/semilla/nube.ts`). Sin nada, al de desarrollo (`.env.local`). Con `CRM_NUBE=produccion`, al de producción (`.env.produccion`, que git ignora), y solo los scripts de producción: `alta.ts`, `esquema.ts`, `firmas.ts`, `restablecer.ts` y `llave.ts`. La demo, la semilla, los usuarios de ejemplo, las e2e y la revisión se niegan: en producción no existe la empresa de demostración (4g).

## Consecuencias

- **Pruebas, escritas antes y vistas fallar:**
  - pgTAP `020_aviso_de_privacidad` (20), `021_catalogo_del_esquema` (16) y `022_huellas_de_las_firmas` (12), y las dos funciones nuevas en las listas de `002_guardas`;
  - del dominio, la plantilla (11) y el libro de varias hojas (2);
  - de la base, `alta.test.ts` (la piloto entra por el mismo `crear()` que la nube, en PGlite como la llave secreta), `esquema.test.ts`, `firmas.test.ts` y `nube.test.ts`;
  - `e2e:piloto`, contra la nube, al final de la cadena `e2e`.
- **Rotas a propósito:** la migración del aviso (aceptar `http`, quitar el tope), el alta (sin ligar las fichas, sin borrar la empresa al deshacer) y una regla renombrada en la migración local (la comparación sale con 2 diferencias y error). Cada vez se puso en rojo lo que tocaba.
- **La Clínica Piloto Ficticia** se dio de alta en desarrollo con el comando y se queda ahí: la única empresa que se borra es la demo (4g).
- **vitest de la base corre con 4 procesos:** con 9 archivos de PGlite a la vez, más las pruebas de los otros paquetes, la PC se quedó sin memoria («Fatal process out of memory: Zone»).
- **Lo que se acepta:**
  - una hoja guardada con Excel de verdad no se probó en esta PC (no hay Excel): se probó con la que escribe el código, cuyas 14 partes son XML bien formado, y la prueba queda para Diego;
  - si Excel convierte una cédula en número, pierde los ceros de la izquierda: las instrucciones piden escribirla con un apóstrofo antes, y una cédula escrita como número se lee sin ellos;
  - el enlace del aviso no se abre para comprobar que existe: se revisa su forma;
  - `alta.ts` revisa los correos contra la primera página de Auth (1,000 cuentas).
- **Lo que queda abierto:**
  - cómo se publica la app en el proyecto de Vercel de producción (D8; hoy solo existe la vista previa);
  - que la copia de las firmas corra sola cada día y escriba directo al destino de Diego (con D4);
  - el dueño cambia el aviso desde «Clínica» (F2.1), y la recepcionista de WhatsApp se lo manda al paciente nuevo (F2.2, si entra);
  - sumar a una persona que ya tiene cuenta en otra clínica (el 409 del plan, «No entra»).
