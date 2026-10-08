/**
 * Los usuarios de la «Clínica Dental Ejemplo» en la nube (subfase 1.2). Ficticios y marcados: correos
 * @ejemplo.test (dominio reservado, RFC 2606) y «(ficticia)» en el nombre.
 *
 *   node packages/db/semilla/usuarios.ts
 *     Uno de cada puesto: la dueña, una doctora de Centro, la doctora que rota, recepción de Norte y el
 *     asistente de WhatsApp de Centro. Cada corrida les pone contraseñas nuevas al azar, les quita el factor
 *     (para que la prueba de punta a punta lo inscriba) y los vuelve a dar de alta en la empresa de ejemplo.
 *     Las contraseñas quedan en CRM-DENTAL/.pruebas/usuarios.json, que git ignora. Nunca en la pantalla.
 *
 *   node packages/db/semilla/usuarios.ts --dueno tu@correo.com --nombre "Tu nombre"
 *     Una cuenta de dueño de la clínica de ejemplo para una persona real (Diego), con contraseña temporal:
 *     se muestra UNA vez, y al entrar se inscribe la app de códigos y se elige la contraseña propia.
 *
 * Los dueños y el asistente los da de alta YaContesto, con la llave secreta (docs/decisiones/0006): la app
 * solo deja al dueño dar de alta doctores y recepción.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { contrasenaTemporal } from "@crm/dominio/accesos";
import { EMPRESA_EJEMPLO } from "./semilla.ts";
import { nube, type Nube } from "./nube.ts";

type Puesto = "dueno" | "doctor" | "recepcion" | "asistente";

export const USUARIOS_DE_EJEMPLO: {
  clave: string;
  correo: string;
  nombre: string;
  puesto: Puesto;
  sucursales: string[];
  /** la cédula de su ficha de doctor en la semilla */
  cedula?: string;
}[] = [
  { clave: "duena", correo: "duena@ejemplo.test", nombre: "Dueña Ejemplo (ficticia)", puesto: "dueno", sucursales: [] },
  { clave: "ruiz", correo: "dra.ruiz@ejemplo.test", nombre: "Dra. Elena Ruiz (ficticia)", puesto: "doctor", sucursales: ["Centro"], cedula: "0000001" },
  {
    clave: "ferrer",
    correo: "dra.ferrer@ejemplo.test",
    nombre: "Dra. Paula Ferrer (ficticia)",
    puesto: "doctor",
    sucursales: ["Centro", "Norte"],
    cedula: "0000003",
  },
  { clave: "norte", correo: "recepcion.norte@ejemplo.test", nombre: "Recepción Norte (ficticia)", puesto: "recepcion", sucursales: ["Norte"] },
  { clave: "asistente", correo: "asistente.centro@ejemplo.test", nombre: "Asistente de WhatsApp (ficticio)", puesto: "asistente", sucursales: ["Centro"] },
];

export interface Credencial {
  clave: string;
  correo: string;
  contrasena: string;
  usuario_id: string;
  puesto: Puesto;
  nombre: string;
  sucursales: string[];
}

async function sucursalesDeEjemplo(n: Nube) {
  const sucursales = await n.leer<{ id: string; nombre: string }>("sucursales", `select=id,nombre&empresa_id=eq.${EMPRESA_EJEMPLO}`);
  if (sucursales.length === 0) throw new Error("No está la Clínica Dental Ejemplo: corre primero node packages/db/semilla/cargar.ts");
  return (nombre: string) => {
    const s = sucursales.find((x) => x.nombre === nombre);
    if (!s) throw new Error(`La semilla no tiene la sucursal «${nombre}»`);
    return s.id;
  };
}

/** Su renglón en la empresa de ejemplo, sus sucursales y su ficha de doctor (con la llave secreta) */
async function darDeAlta(n: Nube, usuario: string, u: Pick<Credencial, "puesto" | "nombre" | "sucursales"> & { cedula?: string | undefined }) {
  const idDe = await sucursalesDeEjemplo(n);
  await n.insertar("miembros", [{ empresa_id: EMPRESA_EJEMPLO, usuario_id: usuario, puesto: u.puesto, nombre: u.nombre, activo: true }], "empresa_id,usuario_id");
  await n.borrar("miembro_sucursales", `empresa_id=eq.${EMPRESA_EJEMPLO}&usuario_id=eq.${usuario}`);
  if (u.sucursales.length > 0) {
    await n.insertar("miembro_sucursales", u.sucursales.map((s) => ({ empresa_id: EMPRESA_EJEMPLO, usuario_id: usuario, sucursal_id: idDe(s) })));
  }
  if (u.cedula) await n.cambiar("doctores", `empresa_id=eq.${EMPRESA_EJEMPLO}&cedula=eq.${u.cedula}`, { usuario_id: usuario });
}

/** Deja listos los cinco usuarios de ejemplo: contraseñas nuevas, sin factor y dados de alta en la empresa */
export async function prepararUsuariosDeEjemplo(n: Nube = nube()): Promise<Credencial[]> {
  await sucursalesDeEjemplo(n);
  const existentes = await n.auth.usuarios();
  const credenciales: Credencial[] = [];
  for (const u of USUARIOS_DE_EJEMPLO) {
    const contrasena = randomBytes(18).toString("base64url"); // 24 caracteres, al azar en cada corrida
    const datos = { password: contrasena, app_metadata: { contrasena_temporal: false } };
    const previo = existentes.find((e) => e.email === u.correo);
    const usuario = previo ? await n.auth.cambiar(previo.id, datos) : await n.auth.crear({ email: u.correo, email_confirm: true, ...datos });
    for (const f of await n.auth.factores(usuario.id)) await n.auth.borrarFactor(usuario.id, f.id);
    await darDeAlta(n, usuario.id, u);
    credenciales.push({ clave: u.clave, correo: u.correo, contrasena, usuario_id: usuario.id, puesto: u.puesto, nombre: u.nombre, sucursales: u.sucursales });
  }
  return credenciales;
}

export const ARCHIVO_DE_CREDENCIALES = new URL("../../../.pruebas/usuarios.json", import.meta.url);

export function guardarCredenciales(datos: unknown) {
  mkdirSync(new URL(".", ARCHIVO_DE_CREDENCIALES), { recursive: true });
  writeFileSync(ARCHIVO_DE_CREDENCIALES, JSON.stringify(datos, null, 2));
}

/** Una cuenta de dueño de la empresa de ejemplo, con contraseña temporal (para una persona real) */
export async function altaDeDueno(n: Nube, correo: string, nombre: string) {
  const existentes = await n.auth.usuarios();
  if (existentes.some((e) => e.email === correo.toLowerCase())) throw new Error(`Ya hay una cuenta con ${correo}`);
  const temporal = contrasenaTemporal();
  const usuario = await n.auth.crear({ email: correo, password: temporal, email_confirm: true, app_metadata: { contrasena_temporal: true } });
  await darDeAlta(n, usuario.id, { puesto: "dueno", nombre, sucursales: [] });
  return temporal;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argumento = (nombre: string) => {
    const i = process.argv.indexOf(`--${nombre}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const dueno = argumento("dueno");
  if (dueno) {
    const temporal = await altaDeDueno(nube(), dueno.trim(), argumento("nombre")?.trim() || "Dueño");
    console.log(`Listo: ${dueno} ya es dueño de la Clínica Dental Ejemplo (ficticia).`);
    console.log(`Su contraseña temporal (no se vuelve a mostrar): ${temporal}`);
    console.log("Al entrar, inscribe la app de códigos de tu celular y elige tu contraseña.");
  } else {
    const credenciales = await prepararUsuariosDeEjemplo();
    guardarCredenciales({ preparados: new Date().toISOString(), usuarios: credenciales });
    console.table(credenciales.map(({ clave, correo, puesto, sucursales }) => ({ clave, correo, puesto, sucursales: sucursales.join(", ") || "todas" })));
    console.log("Contraseñas en CRM-DENTAL/.pruebas/usuarios.json (git lo ignora). Ninguno tiene factor todavía.");
  }
}
