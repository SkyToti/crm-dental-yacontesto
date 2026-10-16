# Producción: el paso a paso

> F2.0 del plan de la fase 2 (`docs/PLAN-FASE-2.md`), con la decisión 0013. Separa lo que crea y paga Diego de lo que corre YaContesto (Claude, desde la PC) y de lo que hace la clínica. **En producción no se crea ni se paga nada sin el OK de Diego**, y este documento nunca lleva una llave, una contraseña ni un dato de pacientes.

## Antes de empezar: lo que decide Diego

| | Qué | Hace falta para |
|---|---|---|
| D3 | Quién es la clínica piloto y cuándo arranca | Todo lo de abajo |
| D4 | Cuándo se paga. **Dato** (REVISION-STACK §11, 3-oct): ≈ 130 USD al mes solo la base (Pro 25 + cómputo Small 15 − 10 de crédito + PITR de 7 días 100); ≈ 167 con Vercel Pro (20), Railway (5 + uso) y la copia de las firmas en R2 (≈ 1.50 por 100 GB, **supuesto** de volumen). Recomendación: hasta que la piloto firme | Crear el proyecto |
| D8 | El dominio de la app (por ejemplo, un subdominio de yacontesto.com) | Publicar |
| D5 | El abogado: el aviso de privacidad de la clínica, el contrato de encargado, la firma con el dedo y el cierre con código (NOM-004, 5.10) y el dueño que restablece el acceso de un doctor (0012) | El primer paciente real |

## 1. Lo que crea y paga Diego

Son clics y tarjeta suyos (`../CLAUDE.md` §1). Ninguna contraseña ni llave se copia a un documento ni al chat.

1. **El proyecto de Supabase de producción**, en una organización de YaContesto con plan Pro:
   - cómputo **Small**, el mínimo para PITR, y **PITR de 7 días**;
   - región **us-east-1**, la de desarrollo: Supabase no tiene región en México (REVISION-STACK §9), y el aviso de privacidad dice dónde viven los datos;
   - la contraseña de la base, generada y guardada en su gestor de contraseñas.
   - El proyecto de desarrollo se queda en el plan gratis, en su organización: así no se cobra.
2. **En Authentication del proyecto nuevo:**
   - el registro abierto, **apagado**: las cuentas solo las crea YaContesto con la llave secreta;
   - el largo mínimo de contraseña, **10**;
   - la protección de contraseñas filtradas, **encendida** (es de Pro; en desarrollo es el único aviso del Asesor);
   - el código de la app (TOTP), **habilitado**, como viene.
3. **Las llaves**, en `CRM-DENTAL/.env.produccion` (git lo ignora: `.env.*`), con los mismos nombres que `.env.example`. Se copian del panel a mano, nunca desde una tabla de markdown (regla 3 de `../CLAUDE.md`). Con ese archivo, los scripts de producción apuntan ahí solo cuando se les pide (`CRM_NUBE=produccion`, sección 2).
4. **Las cuentas con llave física o passkey**: GitHub, Vercel, Supabase y Railway (REVISION-STACK §5, P0-5).
5. **El proyecto de Vercel de producción, con su dominio (D8)**: plan Pro, las variables públicas (`VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`) y la llave secreta para las funciones, que sube Diego con `llave-en-vercel.ts`, como en la vista previa. **Abierto:** cómo se publica la app ahí (hoy solo existe `vista-previa.ts`, para el proyecto de la vista previa). Se arma cuando se decida D8.
6. **El destino de la copia de las firmas**: una cubeta en otro proveedor (R2 u otro) y su llave, solo para escribir. En desarrollo la copia va a `.pruebas/copia-de-firmas/`.
7. **Lo que crea cuentas en producción también lo corre Diego**: el `--si` del alta (paso 2.3), `llave.ts` (la llave de la recepcionista de WhatsApp, que va a `CRM_LLAVE` en Railway) y, si un dueño se queda solo y sin acceso, `restablecer.ts --si`. La contraseña o la llave salen una vez en su pantalla y se entregan en persona o se dictan, nunca por correo ni chat.

## 2. Lo que corre YaContesto

Claude, desde la PC, con el OK de Diego para cada paso que escribe en producción.

**A qué proyecto apunta cada script.** Sin nada, al de desarrollo (`.env.local`). Con `CRM_NUBE=produccion`, al de producción (`.env.produccion`), y solo los scripts de producción: `alta.ts`, `esquema.ts`, `firmas.ts`, `restablecer.ts` y `llave.ts`. Los de la demo y las pruebas (`cargar.ts`, `reiniciar.ts`, `usuarios.ts`, las e2e, la revisión de `apps/web/scripts/`) se niegan: **en producción nunca se crea la empresa de demostración** (4g). Cada script dice al empezar el proyecto al que apunta.

1. **Las migraciones**, en orden, por el MCP de Supabase (`apply_migration`) contra el proyecto de producción: los archivos de `packages/db/supabase/migrations/`, del más viejo al más nuevo (hoy 17).
   - Después de cada una, lo aplicado debe ser idéntico al archivo: el md5 de `array_to_string(statements, '')` contra `tr -d '\r' < archivo | md5sum` (`CLAUDE.md`, invariante 5).
   - **En producción el MCP les pone otra versión**, la hora en que se aplican. Los archivos se quedan con la de desarrollo: lo que asegura que los dos esquemas son iguales es el paso 2.
2. **El esquema, igual al del código**: `CRM_NUBE=produccion node packages/db/semilla/esquema.ts` debe decir «Igual: N de N». Además, el Asesor (`get_advisors`) sin avisos del esquema y las consultas de `002_guardas` vacías (`execute_sql`). Los tipos (`packages/db/tipos.ts`) no se regeneran: salen del mismo esquema, y la comparación lo asegura.
3. **El alta de la clínica**, sin una línea de SQL:
   1. `node packages/db/semilla/plantilla.ts --vacia <ruta>.xlsx`: la plantilla en blanco, con sus instrucciones, para que la llene la clínica;
   2. `node packages/db/semilla/alta.ts <la que llenó>.xlsx`: el ensayo. Dice todos los errores de un jalón, con su hoja y su renglón; se le regresan a la clínica, o se corrigen con ella. Sin errores, dice qué crearía, tabla por tabla, y qué cuentas;
   3. `CRM_NUBE=produccion node packages/db/semilla/alta.ts <la que llenó>.xlsx --si` **lo corre Diego** (crea cuentas). Revisa antes que no existan la clínica ni los correos, crea todo, cuadra tabla por tabla y, si algo truena a medias, deshace lo que creó. Las contraseñas temporales salen una vez.
4. **La copia de las firmas**: `CRM_NUBE=produccion node packages/db/semilla/firmas.ts --destino <carpeta>` baja lo que falte, comprueba cada huella y cuadra en número y en huella con `clinico.firmas`. **Abierto:** que corra sola cada día (REVISION-STACK §5, P0-4) y que escriba directo al destino de Diego; se decide con D4.
5. **Después de cada migración nueva** (F2.1 en adelante): primero en desarrollo, con su ritual; luego en producción, con los pasos 1 y 2.

## 3. Lo que hace la clínica

- Llena la plantilla, en Excel o en Google Sheets (Descargar → .xlsx): sus sucursales, sillones, servicios con precio, doctores, horarios y personal, con al menos dos dueños, y **el enlace a su aviso de privacidad**. El texto del aviso es suyo y lo revisa su abogado (D5).
- El día de la instalación, cada persona entra con su contraseña temporal, escanea el código con la app de su celular y elige su contraseña.
- Después, el dueño importa a sus pacientes («Importar», 1.3). Antes de pedirle sus datos a un paciente nuevo, recepción le ofrece el aviso: está arriba del alta.

## 4. Antes del primer paciente real

Lo de REVISION-STACK §5 (P0) que toca producción, para palomear el día de la instalación:

- [ ] D5: el abogado revisó el aviso y el contrato de encargado.
- [ ] PITR encendido, y un ensayo de restauración completo (REVISION-STACK §5, P0-4).
- [ ] La copia de las firmas cuadra (paso 2.4) y tiene su destino fuera de Supabase.
- [ ] `esquema.ts` dice «Igual» contra producción; el Asesor, sin avisos; las guardas de 002, vacías.
- [ ] Registro abierto apagado, contraseña de 10, contraseñas filtradas y TOTP, como en el paso 1.2.
- [ ] Llave física o passkey en GitHub, Vercel, Supabase y Railway.
- [ ] La clínica tiene sus dos dueños, y cada uno entró con su factor.
