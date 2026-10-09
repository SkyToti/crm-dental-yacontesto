/**
 * POST /api/personal: el dueño da de alta a alguien de su equipo (subfase 1.2; docs/decisiones/0006).
 *
 * 1. Quien llama trae su token con el segundo factor y sin contraseña temporal.
 * 2. La base dice si es dueño de esa empresa: con su propio token solo ve su renglón de miembros.
 * 3. Con la llave secreta se crea la cuenta: correo confirmado (no se manda ningún correo) y una contraseña
 *    temporal, marcada en app_metadata. Mientras la tenga, la base le da 0 filas.
 * 4. El alta en la empresa la hace public.alta_de_personal con el token del dueño: deciden las reglas por
 *    fila y la bitácora anota al dueño. Si la base dice que no, la cuenta recién creada se borra.
 * 5. La contraseña temporal vuelve una sola vez, para la pantalla del dueño. No se guarda en ningún otro lado.
 */
import type { PostgrestError } from "@supabase/supabase-js";
import { camposDe, contrasenaTemporal, type AltaHecha } from "@crm/dominio/accesos";
import { esquemaAlta } from "@crm/dominio/personal";
import type { Entorno } from "./entorno";
import { conContrasenaTemporal, cuerpoJson, fallo, json, sesionDe } from "./http";
import { clienteComo, clienteServicio } from "./supabase";

export async function darDeAlta(request: Request, entorno: Entorno): Promise<Response> {
  if (request.method !== "POST") return fallo(405, "Esta función solo recibe POST.");

  const servicio = clienteServicio(entorno);
  const sesion = await sesionDe(request, servicio);
  if (sesion instanceof Response) return sesion;
  if (conContrasenaTemporal(sesion.claims)) return fallo(403, "Primero cambia tu contraseña temporal.");

  const cuerpo = esquemaAlta.safeParse(await cuerpoJson(request));
  if (!cuerpo.success) return fallo(400, "Revisa los datos del alta.", camposDe(cuerpo.error));
  const alta = cuerpo.data;

  const como = clienteComo(entorno, sesion.token);
  const { data: yo, error: errorYo } = await como
    .from("miembros")
    .select("puesto, activo")
    .eq("empresa_id", alta.empresa)
    .eq("usuario_id", sesion.claims.sub)
    .maybeSingle();
  if (errorYo) return fallo(502, "No pude consultar la base. Intenta de nuevo.");
  if (!yo?.activo || yo.puesto !== "dueno") return fallo(403, "Solo el dueño da de alta a su personal.");

  const contrasena = contrasenaTemporal();
  const { data: creada, error: errorCuenta } = await servicio.auth.admin.createUser({
    email: alta.correo,
    password: contrasena,
    email_confirm: true,
    app_metadata: { contrasena_temporal: true },
  });
  if (errorCuenta || !creada.user) {
    if (errorCuenta?.code === "email_exists" || errorCuenta?.code === "user_already_exists") {
      return fallo(409, "Ya hay una cuenta con ese correo.", { correo: "Ya hay una cuenta con ese correo." });
    }
    if (errorCuenta?.code === "email_address_invalid") {
      return fallo(400, "Supabase no aceptó ese correo.", { correo: "Supabase no aceptó ese correo." });
    }
    return fallo(502, "No pude crear la cuenta. Intenta de nuevo.");
  }
  const usuario = creada.user.id;

  const { error: errorAlta } = await como.rpc("alta_de_personal", {
    p_empresa: alta.empresa,
    p_usuario: usuario,
    p_nombre: alta.nombre,
    p_puesto: alta.puesto,
    p_sucursales: alta.sucursales,
    ...(alta.doctor ? { p_doctor: alta.doctor } : {}),
  });
  if (errorAlta) {
    const { error: errorBorrar } = await servicio.auth.admin.deleteUser(usuario);
    // Sin datos personales en el registro: solo el id de la cuenta que quedó suelta, si quedó
    if (errorBorrar) console.error(`alta: la base dijo ${errorAlta.code} y no pude borrar la cuenta ${usuario}`);
    return falloDeLaBase(errorAlta);
  }

  return json(201, { usuario_id: usuario, correo: alta.correo, contrasena_temporal: contrasena } satisfies AltaHecha);
}

/** Lo que dijo la base, en palabras de la pantalla */
function falloDeLaBase(e: PostgrestError): Response {
  switch (e.code) {
    case "42501":
      return fallo(403, "La base no te deja dar de alta en esa empresa.");
    case "23505":
      return fallo(409, "Esa persona ya está en tu equipo.");
    case "23503":
      return fallo(400, "Esa sucursal o esa ficha no son de tu empresa.");
    case "22023":
      return fallo(400, e.message); // los mensajes de alta_de_personal ya vienen en español
    default:
      return fallo(502, "La base no pudo terminar el alta. Intenta de nuevo.");
  }
}
