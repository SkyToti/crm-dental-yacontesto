/**
 * POST /api/acceso: el dueño le restablece a alguien de su equipo la contraseña olvidada o el código de la app perdido,
 * sin llamar a YaContesto (la holgura de la fase 1, CRM-H1; docs/decisiones/0012).
 *
 * 1. Quien llama trae su token con el segundo factor y sin contraseña temporal.
 * 2. Primero su renglón en public.restablecimientos, con SU token: la regla por fila decide si puede (es dueño de esa
 *    empresa, y la persona es de su equipo, está activa, no es él ni el asistente y no trabaja en otra clínica) y la
 *    bitácora lo anota con su nombre. Si la base dice que no, Auth no se toca. Va antes que Auth a propósito: si Auth
 *    falla, queda anotado el intento; al revés, un cambio en Auth podría quedar sin su renglón.
 * 3. Con la llave secreta, solo en Supabase Auth:
 *    - la contraseña: una temporal nueva y marcada, como en el alta. Al entrar, la persona pasa su código de siempre y
 *      elige la suya (/api/contrasena). Vuelve una sola vez, para la pantalla del dueño, que la entrega en persona;
 *    - el código: se borran sus factores. Al entrar con su contraseña, inscribe uno nuevo con su celular.
 *    En los dos casos Supabase cierra sus sesiones (lo que ya tenía abierto deja de renovarse).
 */
import { camposDe, contrasenaTemporal } from "@crm/dominio/accesos";
import { esquemaRestablecer } from "@crm/dominio/personal";
import type { Entorno } from "./entorno";
import { conContrasenaTemporal, cuerpoJson, fallo, json, sesionDe } from "./http";
import { clienteComo, clienteServicio } from "./supabase";

export async function restablecerAcceso(request: Request, entorno: Entorno): Promise<Response> {
  if (request.method !== "POST") return fallo(405, "Esta función solo recibe POST.");

  const servicio = clienteServicio(entorno);
  const sesion = await sesionDe(request, servicio);
  if (sesion instanceof Response) return sesion;
  if (conContrasenaTemporal(sesion.claims)) return fallo(403, "Primero cambia tu contraseña temporal.");

  const cuerpo = esquemaRestablecer.safeParse(await cuerpoJson(request));
  if (!cuerpo.success) return fallo(400, "Revisa a quién y qué se restablece.", camposDe(cuerpo.error));
  const { empresa, usuario, que } = cuerpo.data;

  const { error: errorRenglon } = await clienteComo(entorno, sesion.token)
    .from("restablecimientos")
    .insert({ empresa_id: empresa, usuario_id: usuario, que });
  if (errorRenglon) {
    return errorRenglon.code === "42501" || errorRenglon.code === "23503"
      ? fallo(403, "No puedes restablecerle el acceso a esa persona.")
      : fallo(502, "No pude consultar la base. Intenta de nuevo.");
  }

  if (que === "contrasena") {
    const contrasena = contrasenaTemporal();
    const { error } = await servicio.auth.admin.updateUserById(usuario, {
      password: contrasena,
      app_metadata: { contrasena_temporal: true },
    });
    if (error) return fallo(502, "No pude cambiar la contraseña. Intenta de nuevo: el intento ya quedó en la bitácora.");
    return json(200, { contrasena_temporal: contrasena });
  }

  const { data, error: errorLista } = await servicio.auth.admin.mfa.listFactors({ userId: usuario });
  if (errorLista || !data) return fallo(502, "No pude leer su código. Intenta de nuevo: el intento ya quedó en la bitácora.");
  for (const f of data.factors) {
    const { error } = await servicio.auth.admin.mfa.deleteFactor({ id: f.id, userId: usuario });
    if (error) return fallo(502, "No pude borrar su código. Intenta de nuevo: el intento ya quedó en la bitácora.");
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
