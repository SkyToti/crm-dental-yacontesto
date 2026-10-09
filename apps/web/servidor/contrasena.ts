/**
 * POST /api/contrasena: quien entró con la contraseña temporal pone la suya (subfase 1.2; docs/decisiones/0006).
 *
 * Solo sirve para eso: pide el token con el segundo factor y con la marca de contraseña temporal. Con la llave
 * secreta pone la nueva y quita la marca en el mismo paso, así que no hay un momento con contraseña nueva y
 * marca vieja, ni al revés. Después la app refresca su sesión y la base vuelve a darle lo suyo.
 */
import { camposDe } from "@crm/dominio/accesos";
import { esquemaContrasena } from "@crm/dominio/personal";
import type { Entorno } from "./entorno";
import { conContrasenaTemporal, cuerpoJson, fallo, sesionDe } from "./http";
import { clienteServicio } from "./supabase";

export async function cambiarContrasena(request: Request, entorno: Entorno): Promise<Response> {
  if (request.method !== "POST") return fallo(405, "Esta función solo recibe POST.");

  const servicio = clienteServicio(entorno);
  const sesion = await sesionDe(request, servicio);
  if (sesion instanceof Response) return sesion;
  if (!conContrasenaTemporal(sesion.claims)) {
    return fallo(409, "Tu contraseña ya no es temporal: aquí solo se cambia la temporal.");
  }

  const cuerpo = esquemaContrasena.safeParse(await cuerpoJson(request));
  if (!cuerpo.success) return fallo(400, "Revisa la contraseña.", camposDe(cuerpo.error));

  const { error } = await servicio.auth.admin.updateUserById(sesion.claims.sub, {
    password: cuerpo.data.nueva,
    app_metadata: { contrasena_temporal: false },
  });
  if (error) {
    if (error.code === "weak_password") {
      return fallo(400, "Supabase la rechazó por débil.", { nueva: "Es muy débil: usa una más larga." });
    }
    return fallo(502, "No pude cambiar la contraseña. Intenta de nuevo.");
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
