/**
 * Cuando una clínica tiene un solo dueño y ese dueño olvidó su contraseña o perdió su celular (la holgura, CRM-H1;
 * docs/decisiones/0012): YaContesto se lo restablece con la llave secreta. Es lo mismo que hace un dueño por otro en
 * «Personal» (POST /api/acceso), con su renglón en restablecimientos, pero a nombre de YaContesto: la bitácora de la
 * clínica dice «YaContesto (el sistema)». Por eso, al instalar, cada clínica lleva dos dueños: así no hace falta esto.
 *
 *   node packages/db/semilla/restablecer.ts --correo dueno@clinica.mx --que contrasena|codigo        (dice a quién)
 *   node packages/db/semilla/restablecer.ts --correo dueno@clinica.mx --que contrasena|codigo --si   (lo hace)
 *
 * Antes de correrlo con --si, YaContesto confirma que es esa persona (en persona o por una llamada que reconozca). La
 * contraseña temporal sale UNA vez en la pantalla y se le dicta por teléfono o en persona, nunca por correo ni chat; al
 * entrar con ella y su código de siempre, elige la suya. Con «codigo», se borran sus factores y al entrar con su
 * contraseña escanea uno nuevo. En los dos casos Supabase cierra sus sesiones abiertas.
 */
import { pathToFileURL } from "node:url";
import { contrasenaTemporal, QUE_SE_RESTABLECE, type QueSeRestablece } from "@crm/dominio/accesos";
import { nube, type Nube } from "./nube.ts";

interface Miembro {
  empresa_id: string;
  puesto: string;
  activo: boolean;
  nombre: string | null;
}

/** A quién: la cuenta de ese correo, activa en una sola empresa y que no sea el asistente (su acceso va en su llave) */
export async function aQuien(n: Nube, correo: string): Promise<{ usuario: string; miembro: Miembro }> {
  const cuenta = (await n.auth.usuarios()).find((u) => u.email?.toLowerCase() === correo.trim().toLowerCase());
  if (!cuenta) throw new Error(`No hay ninguna cuenta con el correo ${correo}.`);
  const miembros = await n.leer<Miembro>("miembros", `select=empresa_id,puesto,activo,nombre&usuario_id=eq.${cuenta.id}`);
  if (miembros.length !== 1) throw new Error(`Esa cuenta está en ${miembros.length} empresas: aquí solo se restablece a quien está en una.`);
  const miembro = miembros[0]!;
  if (!miembro.activo) throw new Error("Esa persona está dada de baja: primero la reactiva un dueño de su clínica.");
  if (miembro.puesto === "asistente") throw new Error("Es la recepcionista de WhatsApp: su acceso va en su llave. Se emite una nueva (llave.ts).");
  return { usuario: cuenta.id, miembro };
}

/** Lo restablece: primero el renglón (a nombre del sistema) y luego Auth. Con «contrasena», devuelve la temporal */
export async function restablecer(n: Nube, usuario: string, empresa: string, que: QueSeRestablece): Promise<string | null> {
  await n.insertar("restablecimientos", [{ empresa_id: empresa, usuario_id: usuario, que }]);
  if (que === "contrasena") {
    const temporal = contrasenaTemporal();
    await n.auth.cambiar(usuario, { password: temporal, app_metadata: { contrasena_temporal: true } });
    return temporal;
  }
  for (const f of await n.auth.factores(usuario)) await n.auth.borrarFactor(usuario, f.id);
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argumento = (nombre: string) => {
    const i = process.argv.indexOf(`--${nombre}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const correo = argumento("correo");
  const que = argumento("que") as QueSeRestablece | undefined;
  if (!correo || !que || !QUE_SE_RESTABLECE.includes(que)) {
    console.error("Uso: node packages/db/semilla/restablecer.ts --correo <correo> --que contrasena|codigo [--si]");
    process.exitCode = 1;
  } else {
    const n = nube();
    const { usuario, miembro } = await aQuien(n, correo);
    const quien = `${miembro.nombre ?? "Sin nombre"} (${miembro.puesto})`;
    const lo = que === "contrasena" ? "una contraseña temporal" : "un código nuevo (se borran sus factores)";
    if (!process.argv.includes("--si")) {
      console.log(`Le daría ${lo} a ${quien}. Si ya confirmaste que es esa persona, repítelo con --si.`);
    } else {
      const temporal = await restablecer(n, usuario, miembro.empresa_id, que);
      console.log(`Listo: ${quien}. Queda en la bitácora de su clínica a nombre de YaContesto (el sistema).`);
      if (temporal) console.log(`\n   Contraseña temporal (díctasela; no se vuelve a mostrar): ${temporal}\n`);
      else console.log("Al entrar con su contraseña, escaneará un código nuevo con su celular.");
    }
  }
}
