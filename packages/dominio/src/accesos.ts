/**
 * Los accesos (subfase 1.2; docs/decisiones/0006): lo que comparten la pantalla y las funciones de Vercel.
 *
 * Decide la base: sin la sesión completa (segundo factor y sin la contraseña temporal) no da nada, y el alta
 * la hace public.alta_de_personal con las reglas por fila. Esto valida antes, con las mismas reglas, para que
 * el error se vea junto al campo y no como un 400.
 *
 * Sin Zod (1.7): este módulo baja con la primera pantalla (la de entrar y el cierre por falta de uso). Los esquemas de
 * Zod del alta y de la contraseña viven en personal.ts.
 */

/** Los puestos que el dueño da de alta desde la app. A otro dueño y al asistente los da de alta YaContesto. */
export const PUESTOS_DE_ALTA = ["doctor", "recepcion"] as const;
export type PuestoDeAlta = (typeof PUESTOS_DE_ALTA)[number];

/** Lo que trae un error de Zod (sin cargar Zod para leerlo) */
interface ErrorDeCampos {
  issues: readonly { path: readonly PropertyKey[]; message: string }[];
}

/** El primer mensaje de cada campo, para ponerlo junto a él en la pantalla (o devolverlo en un 400) */
export function camposDe(error: ErrorDeCampos): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const i of error.issues) campos[String(i.path[0] ?? "general")] ??= i.message;
  return campos;
}

/** Lo que devuelve la función de alta: la contraseña temporal se ve una sola vez, en la pantalla del dueño */
export interface AltaHecha {
  usuario_id: string;
  correo: string;
  contrasena_temporal: string;
}

export const LARGO_MINIMO_CONTRASENA = 10;

/**
 * Lo que le falta a una contraseña nueva, o null si sirve. bcrypt, con el que Supabase Auth guarda las contraseñas,
 * solo toma los primeros 72 bytes. La usan la pantalla de entrar y, dentro de Zod, la función de Vercel (personal.ts).
 */
export function problemaDeContrasena(nueva: string): string | null {
  if (nueva.length < LARGO_MINIMO_CONTRASENA) return `Usa al menos ${LARGO_MINIMO_CONTRASENA} caracteres.`;
  if (new TextEncoder().encode(nueva).length > 72) return "Es demasiado larga: usa menos de 72 letras (las letras con acento cuentan doble).";
  return null;
}

/** Minúsculas y dígitos sin 0, o, 1, l ni i: no se confunden al dictarla en voz alta o leerla en la pantalla */
export const ALFABETO_TEMPORAL = "abcdefghjkmnpqrstuvwxyz23456789";

const bytesAlAzar = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/**
 * Una contraseña temporal: 16 caracteres al azar en cuatro grupos (unos 79 bits), como «kfm7-wq9x-ht3p-r4zn».
 * Los guiones son parte de ella: se escribe tal como se ve. Los bytes de 248 en adelante se descartan, para
 * que las 31 letras salgan igual de seguido (248 = 31 × 8).
 */
export function contrasenaTemporal(azar: (n: number) => Uint8Array = bytesAlAzar): string {
  const letras: string[] = [];
  while (letras.length < 16) {
    for (const b of azar(32)) {
      if (b < 248 && letras.length < 16) letras.push(ALFABETO_TEMPORAL[b % 31]!);
    }
  }
  return [0, 4, 8, 12].map((i) => letras.slice(i, i + 4).join("")).join("-");
}

/** La sesión se cierra sola tras estos minutos sin que nadie toque la pantalla (decisión de Diego, 7-oct-2026) */
export const MINUTOS_SIN_USO = 5;
/** El aviso «se va a cerrar» aparece estos segundos antes */
export const SEGUNDOS_DE_AVISO = 30;

/**
 * Cuántos milisegundos le quedan a la sesión desde el último uso; 0 = ya se cierra. Si el reloj se fue para
 * atrás más de un minuto, no se le cree: se cierra. Un ajuste de unos segundos se cuenta como cero.
 */
export function restanteSinUso(ultimoUso: number, ahora: number, minutos = MINUTOS_SIN_USO): number {
  const pasado = ahora - ultimoUso;
  if (pasado < -60_000) return 0;
  return Math.max(0, minutos * 60_000 - Math.max(0, pasado));
}
