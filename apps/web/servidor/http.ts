import type { JwtPayload } from "@supabase/supabase-js";
import type { Cliente } from "./supabase";

/** Respuesta en JSON que nadie guarda en caché (lleva datos de una sola persona) */
export const json = (estado: number, cuerpo: unknown): Response =>
  Response.json(cuerpo, { status: estado, headers: { "cache-control": "no-store" } });

/** Un error para la pantalla: el mensaje general y, si aplica, el de cada campo */
export const fallo = (estado: number, error: string, campos?: Record<string, string>): Response =>
  json(estado, campos ? { error, campos } : { error });

export async function cuerpoJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** ¿El token trae la marca de contraseña temporal? (app_metadata: solo la escribe la llave secreta) */
export const conContrasenaTemporal = (claims: JwtPayload): boolean => claims.app_metadata?.contrasena_temporal === true;

/**
 * Quién llama: su token, firmado por el proyecto y vigente. getClaims lo valida aquí mismo con la llave pública
 * del proyecto (ES256, de /auth/v1/.well-known/jwks.json), sin preguntarle a Supabase Auth en cada petición.
 * Además pide el segundo factor (aal2): sin él, ninguna función hace nada.
 */
export async function sesionDe(request: Request, servicio: Cliente): Promise<{ token: string; claims: JwtPayload } | Response> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return fallo(401, "Falta la sesión. Vuelve a entrar.");
  const invalida = () => fallo(401, "La sesión no es válida o ya venció. Vuelve a entrar.");
  let claims: JwtPayload;
  try {
    const { data, error } = await servicio.auth.getClaims(token);
    if (error || !data) return invalida();
    claims = data.claims;
  } catch {
    return invalida(); // un token que ni siquiera tiene forma de JWT
  }
  if (claims.aal !== "aal2") return fallo(403, "Falta el segundo factor: escribe el código de tu app.");
  return { token, claims };
}
