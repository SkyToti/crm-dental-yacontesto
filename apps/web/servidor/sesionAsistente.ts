/**
 * La sesión de la recepcionista de WhatsApp (subfase 1.5; docs/decisiones/0009). La función entra como el asistente
 * solo con lo que trae su llave: el correo de su cuenta (sale del id), su contraseña y el código de su TOTP. Así tiene
 * la sesión completa (aal2) sin la llave secreta, y manda la regla por fila del asistente.
 *
 * La sesión se guarda mientras la función vive. Supabase Auth acepta 15 retos o verificaciones del segundo factor por
 * minuto por IP (su documentación, «Rate limits», consultada el 8-oct-2026): entrar en cada mensaje no aguantaría a
 * varios pacientes a la vez. El token dura una hora; se vuelve a entrar 5 minutos antes de que venza, o cuando la base
 * dice que la llave fue revocada (olvidarSesion). Dos peticiones que llegan a la vez entran una sola vez.
 */
import { createClient, type AuthError } from "@supabase/supabase-js";
import type { Database } from "@crm/db/tipos";
import { correoDelAsistente, hashDeLlave, leerLlave, type PartesDeLlave } from "@crm/dominio/llave";
import { totp } from "@crm/dominio/totp";
import type { EntornoPublico } from "./entorno";
import { fallo } from "./http";

export interface SesionDelAsistente {
  token: string;
  /** El id de la cuenta del asistente */
  usuario: string;
  /** Cuándo vence el token (ms desde 1970) */
  vence: number;
}

const MARGEN_MS = 5 * 60_000;
const sesiones = new Map<string, SesionDelAsistente>();
const entrando = new Map<string, Promise<SesionDelAsistente | Response>>();

/** La llave ya no sirve (la revocaron): la próxima petición vuelve a entrar, y Auth o la base dirán que no */
export const olvidarSesion = (llave: string) => sesiones.delete(hashDeLlave(llave));

/** Para las pruebas: cada una empieza sin sesiones guardadas */
export function olvidarTodas() {
  sesiones.clear();
  entrando.clear();
}

export async function sesionDelAsistente(llave: string, entorno: EntornoPublico): Promise<SesionDelAsistente | Response> {
  const partes = leerLlave(llave);
  if (!partes) return fallo(401, "Eso no es una llave del CRM.");
  const clave = hashDeLlave(llave);
  const guardada = sesiones.get(clave);
  if (guardada && guardada.vence - Date.now() > MARGEN_MS) return guardada;

  let pendiente = entrando.get(clave);
  if (!pendiente) {
    pendiente = entrar(partes, entorno).finally(() => entrando.delete(clave));
    entrando.set(clave, pendiente);
  }
  const sesion = await pendiente;
  if (!(sesion instanceof Response)) sesiones.set(clave, sesion);
  return sesion;
}

async function entrar(p: PartesDeLlave, entorno: EntornoPublico): Promise<SesionDelAsistente | Response> {
  const cliente = createClient<Database>(entorno.url, entorno.publicable, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(entorno.fetch && { global: { fetch: entorno.fetch } }),
  });
  const { data, error } = await cliente.auth.signInWithPassword({ email: correoDelAsistente(p.id), password: p.contrasena });
  if (error || !data.user) return falloDeAuth(error, "La llave no abre ninguna cuenta: no es válida o ya no existe.");
  const factor = data.user.factors?.find((f) => f.factor_type === "totp" && f.status === "verified");
  if (!factor) return fallo(401, "La cuenta del asistente no tiene su segundo factor.");
  const v = await cliente.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(p.totp) });
  if (v.error || !v.data) return falloDeAuth(v.error, "El segundo factor de la llave no pasó.");
  return { token: v.data.access_token, usuario: data.user.id, vence: Date.now() + (v.data.expires_in ?? 3600) * 1000 };
}

/** Lo que dijo Supabase Auth: si limitó, que el bot reintente en un momento; si dijo que no, la llave no sirve */
function falloDeAuth(error: AuthError | null, sinPermiso: string): Response {
  if (error?.status === 429) return fallo(503, "Supabase Auth pidió esperar. Intenta en un momento.");
  if (error && error.status !== undefined && error.status >= 400 && error.status < 500) return fallo(401, sinPermiso);
  return fallo(502, "No pude entrar a Supabase Auth. Intenta de nuevo.");
}
