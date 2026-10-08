/**
 * La llave de la recepcionista de WhatsApp (subfase 1.5; docs/decisiones/0009, decisión de Diego del 8-oct-2026).
 *
 * Cada llave abre su propia cuenta de asistente en Supabase Auth: lleva el id (de él sale el correo de la cuenta), su
 * contraseña y la clave de su TOTP. Así la función de Vercel entra como el asistente, con el segundo factor (aal2), sin
 * guardar nada por clínica y sin la llave secreta, y manda la regla por fila del asistente. En la base solo vive su hash
 * (public.llaves_asistente). La tiene el bot (CRM_LLAVE); quien la tenga, tiene lo que el asistente tiene en la base
 * hasta que el dueño la revoca.
 *
 *   crm1.<id: 32 hex>.<contraseña: 43 de base64url>.<clave del TOTP: base32, como la da Supabase>
 *
 * Solo en el servidor y en los scripts (node:crypto): la app no la importa.
 */
import { createHash, randomBytes } from "node:crypto";

/** Los correos de las cuentas del asistente: un dominio reservado (RFC 2606), que nunca recibe correo */
export const DOMINIO_DEL_ASISTENTE = "asistente.yacontesto.test";

export interface PartesDeLlave {
  /** El id de la llave (y de su renglón en llaves_asistente), con guiones */
  id: string;
  contrasena: string;
  /** La clave del TOTP de la cuenta, en base32 */
  totp: string;
}

const FORMA = /^crm1\.([0-9a-f]{32})\.([A-Za-z0-9_-]{43})\.([A-Z2-7]{16,128})$/;

const sinGuiones = (id: string) => id.replace(/-/g, "").toLowerCase();
const conGuiones = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

/** Las partes de una llave, o null si no tiene su forma exacta (ni un espacio de más) */
export function leerLlave(llave: string): PartesDeLlave | null {
  const m = FORMA.exec(llave);
  return m ? { id: conGuiones(m[1]!), contrasena: m[2]!, totp: m[3]! } : null;
}

export const armarLlave = (p: PartesDeLlave) => `crm1.${sinGuiones(p.id)}.${p.contrasena}.${p.totp}`;

/** El correo de la cuenta que abre la llave */
export const correoDelAsistente = (id: string) => `asistente.${sinGuiones(id)}@${DOMINIO_DEL_ASISTENTE}`;

/** Lo que ve el dueño para reconocerla: «crm1.» y los primeros 8 caracteres del id. No es secreto */
export const prefijoDeLlave = (id: string) => `crm1.${sinGuiones(id).slice(0, 8)}`;

/** Lo único que guarda la base: SHA-256, en hexadecimal */
export const hashDeLlave = (llave: string) => createHash("sha256").update(llave, "utf8").digest("hex");

/** La contraseña de una cuenta nueva: 32 bytes al azar (43 caracteres de base64url) */
export const nuevaContrasena = () => randomBytes(32).toString("base64url");
