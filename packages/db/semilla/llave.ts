/**
 * La llave de la recepcionista de WhatsApp de una sucursal (subfase 1.5; docs/decisiones/0009). La emite YaContesto con
 * la llave secreta, al instalar el bot de una clínica, como al asistente (docs/decisiones/0006); la ve y la revoca su
 * dueño desde la app (Clínica → Recepcionista de WhatsApp).
 *
 *   node packages/db/semilla/llave.ts --sucursal Norte [--empresa <id>] [--archivo <ruta>]
 *
 *   1. Crea la cuenta del asistente: el correo sale del id de la llave (un dominio reservado, que no recibe correo) y la
 *      contraseña, al azar.
 *   2. Entra con ella e inscribe su TOTP, como lo haría una persona con la app de su celular (aal2).
 *   3. La da de alta en la empresa como asistente de esa sucursal.
 *   4. Guarda en llaves_asistente solo el hash y el prefijo.
 *   5. Muestra la llave UNA vez: va en CRM_LLAVE del bot de esa clínica (Railway → Variables), nunca en el repo. Con
 *      --archivo la escribe en ese archivo y no en la pantalla (para las pruebas: CRM-DENTAL/.pruebas/, que git ignora).
 *
 * Sin --empresa, la Clínica Dental Ejemplo (ficticia). Si la llave se pierde, no se recupera: se emite otra y el dueño
 * revoca la vieja.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { armarLlave, correoDelAsistente, hashDeLlave, nuevaContrasena, prefijoDeLlave } from "@crm/dominio/llave";
import { pasoDe, totp } from "@crm/dominio/totp";
import { EMPRESA_EJEMPLO } from "./semilla.ts";
import { nube, type Nube } from "./nube.ts";

export interface LlaveEmitida {
  llave: string;
  id: string;
  prefijo: string;
  /** La cuenta del asistente que abre */
  usuario: string;
  sucursal: string;
  /** El paso de 30 s en que se usó el código del TOTP: quien entre justo después espera al siguiente */
  pasoUsado: number;
}

/** Supabase Auth como lo usa una persona (la llave publicable y su token), para inscribir el factor */
async function auth<T>(n: Nube, ruta: string, cuerpo: object, token?: string): Promise<T> {
  const publicable = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!publicable) throw new Error("Falta VITE_SUPABASE_PUBLISHABLE_KEY en CRM-DENTAL/.env.local");
  const r = await fetch(`${n.url}/auth/v1/${ruta}`, {
    method: "POST",
    headers: { apikey: publicable, "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`auth ${ruta.split("?")[0]} → ${r.status}: ${texto.slice(0, 200)}`);
  return JSON.parse(texto) as T;
}

export async function emitirLlave(n: Nube, a: { empresa: string; sucursal: string; nombre?: string }): Promise<LlaveEmitida> {
  const [sucursal] = await n.leer<{ id: string; nombre: string }>(
    "sucursales",
    `select=id,nombre&empresa_id=eq.${a.empresa}&nombre=eq.${encodeURIComponent(a.sucursal)}`,
  );
  if (!sucursal) throw new Error(`La empresa ${a.empresa} no tiene la sucursal «${a.sucursal}»`);

  const id = randomUUID();
  const contrasena = nuevaContrasena();
  const correo = correoDelAsistente(id);
  const cuenta = await n.auth.crear({ email: correo, password: contrasena, email_confirm: true, app_metadata: { contrasena_temporal: false } });

  // El factor, como con la app del celular: entrar, inscribirlo y verificarlo con su primer código
  const sesion = await auth<{ access_token: string }>(n, "token?grant_type=password", { email: correo, password: contrasena });
  const factor = await auth<{ id: string; totp: { secret: string } }>(
    n,
    "factors",
    { factor_type: "totp", friendly_name: `Recepcionista de WhatsApp (${prefijoDeLlave(id)})`, issuer: "CRM YaContesto" },
    sesion.access_token,
  );
  const reto = await auth<{ id: string }>(n, `factors/${factor.id}/challenge`, {}, sesion.access_token);
  const pasoUsado = pasoDe();
  await auth(n, `factors/${factor.id}/verify`, { challenge_id: reto.id, code: totp(factor.totp.secret) }, sesion.access_token);

  await n.insertar("miembros", [{ empresa_id: a.empresa, usuario_id: cuenta.id, puesto: "asistente", nombre: a.nombre ?? `Recepcionista de WhatsApp (${sucursal.nombre})`, activo: true }]);
  await n.insertar("miembro_sucursales", [{ empresa_id: a.empresa, usuario_id: cuenta.id, sucursal_id: sucursal.id }]);
  const llave = armarLlave({ id, contrasena, totp: factor.totp.secret });
  await n.insertar("llaves_asistente", [{ id, empresa_id: a.empresa, usuario_id: cuenta.id, prefijo: prefijoDeLlave(id), hash: hashDeLlave(llave) }]);
  return { llave, id, prefijo: prefijoDeLlave(id), usuario: cuenta.id, sucursal: sucursal.id, pasoUsado };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argumento = (nombre: string) => {
    const i = process.argv.indexOf(`--${nombre}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const sucursal = argumento("sucursal");
  if (!sucursal) {
    console.error("Uso: node packages/db/semilla/llave.ts --sucursal <nombre> [--empresa <id>] [--archivo <ruta>]");
    process.exit(1);
  }
  const emitida = await emitirLlave(nube(), { empresa: argumento("empresa") ?? EMPRESA_EJEMPLO, sucursal });
  const archivo = argumento("archivo");
  console.log(`Listo: la llave ${emitida.prefijo}… de la sucursal ${sucursal} ya abre su cuenta de asistente.`);
  if (archivo) {
    mkdirSync(dirname(archivo), { recursive: true });
    writeFileSync(archivo, JSON.stringify(emitida, null, 2));
    console.log(`La llave quedó en ${archivo}. No la subas a ningún repo.`);
  } else {
    console.log("Va en CRM_LLAVE del bot de esa clínica (Railway → Variables). No se vuelve a mostrar:");
    console.log(emitida.llave);
  }
}
