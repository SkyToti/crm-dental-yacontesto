/**
 * El alta de una clínica real con un comando, sin una línea de SQL a mano (F2.0; docs/decisiones/0013).
 *
 *   node packages/db/semilla/alta.ts <plantilla.xlsx>        → el ensayo: revisa la hoja y dice qué crearía, tabla por tabla
 *   node packages/db/semilla/alta.ts <plantilla.xlsx> --si   → lo crea en el proyecto de CRM-DENTAL/.env.local
 *   … --si --credenciales .pruebas/<archivo>.json            → solo para ensayos: las temporales van a ese archivo (git lo
 *                                                              ignora), no a la pantalla
 *
 * La plantilla es la hoja de Excel que llena la clínica (plantilla.ts la genera; @crm/dominio/plantilla la lee y la
 * revisa). Con --si:
 *   1. antes de escribir, revisa que no exista una clínica con ese nombre ni una cuenta con alguno de los correos;
 *   2. crea por la API, con la llave secreta y en orden: la empresa con su aviso de privacidad, las sucursales, los sillones,
 *      los servicios, los doctores y sus horarios (como cargar.ts); las cuentas, con contraseña temporal y correo
 *      confirmado, sin mandar ningún correo (como usuarios.ts); y el renglón de cada quien en miembros, sus sucursales y la
 *      ficha de doctor ligada a su cuenta;
 *   3. cuadra tabla por tabla lo que quedó en la nube contra el ensayo;
 *   4. si algo truena a medias, borra lo que creó en esa corrida (la empresa, en cascada, y sus cuentas) y dice qué pasó.
 * Las contraseñas temporales salen una sola vez. Al entrar, cada quien inscribe su código y elige la suya. Nunca crea la
 * empresa de demostración. En producción, el --si lo corre Diego, porque crea cuentas (docs/PRODUCCION.md).
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contrasenaTemporal } from "@crm/dominio/accesos";
import { cuentasDe, leerPlantilla, type Plantilla } from "@crm/dominio/plantilla";
import { nube, type Nube } from "./nube.ts";

/** Las filas de cada tabla, con sus ids (como la semilla, se ponen aquí para ligarlas sin volver a leer) y las cuentas */
export function filasDelAlta(p: Plantilla, nuevoId: () => string = randomUUID) {
  const empresa_id = nuevoId();
  const sucursales = p.sucursales.map((s) => ({ id: nuevoId(), empresa_id, nombre: s.nombre, zona_horaria: s.zona }));
  const idDeSucursal = (nombre: string) => sucursales.find((s) => s.nombre === nombre)!.id;
  const doctores = p.doctores.map((d) => ({ id: nuevoId(), empresa_id, nombre: d.nombre, cedula: d.cedula, especialidad: d.especialidad }));
  const idDeDoctor = (nombre: string) => doctores.find((d) => d.nombre === nombre)!.id;
  return {
    empresas: [{ id: empresa_id, nombre: p.clinica.nombre, aviso_de_privacidad: p.clinica.aviso }],
    sucursales,
    sillones: p.sillones.map((s) => ({ id: nuevoId(), empresa_id, sucursal_id: idDeSucursal(s.sucursal), nombre: s.nombre })),
    servicios: p.servicios.map((s) => ({ id: nuevoId(), empresa_id, nombre: s.nombre, duracion_min: s.duracion, precio: s.precio })),
    doctores,
    horarios_doctor: p.horarios.map((h) => ({
      id: nuevoId(),
      empresa_id,
      doctor_id: idDeDoctor(h.doctor),
      sucursal_id: idDeSucursal(h.sucursal),
      dia: h.dia,
      abre: h.abre,
      cierra: h.cierra,
    })),
    cuentas: cuentasDe(p).map((c) => ({ ...c, sucursal_ids: c.sucursales.map(idDeSucursal), doctor_id: c.doctor ? idDeDoctor(c.doctor) : null })),
  };
}
export type FilasDelAlta = ReturnType<typeof filasDelAlta>;

/** Las tablas que se llenan antes de las cuentas, en este orden (cada una apunta a las de antes) */
const TABLAS = ["empresas", "sucursales", "sillones", "servicios", "doctores", "horarios_doctor"] as const;

/** El ensayo: cuántas filas quedan en cada tabla, cuántas cuentas y cuántas fichas de doctor ligadas a una cuenta */
export function ensayo(f: FilasDelAlta) {
  return {
    empresas: f.empresas.length,
    sucursales: f.sucursales.length,
    sillones: f.sillones.length,
    servicios: f.servicios.length,
    doctores: f.doctores.length,
    horarios_doctor: f.horarios_doctor.length,
    cuentas: f.cuentas.length,
    miembros: f.cuentas.length,
    miembro_sucursales: f.cuentas.reduce((n, c) => n + c.sucursal_ids.length, 0),
    doctores_con_cuenta: f.cuentas.filter((c) => c.doctor_id).length,
  };
}

/** Dónde se crea: la nube (la API con la llave secreta) o, en las pruebas, PGlite haciendo lo mismo */
export interface Destino {
  insertar(tabla: string, filas: object[]): Promise<unknown>;
  ligarFicha(doctor: string, usuario: string): Promise<unknown>;
  /** crea la cuenta con su contraseña temporal, marcada en app_metadata; devuelve su id */
  crearCuenta(correo: string, contrasena: string): Promise<string>;
  borrarCuenta(id: string): Promise<unknown>;
  borrarEmpresa(id: string): Promise<unknown>;
}

export interface Credencial {
  correo: string;
  nombre: string;
  puesto: string;
  usuario_id: string;
  contrasena: string;
}

/** Lo crea todo, en orden. Si algo truena a medias, borra lo que creó en esta corrida y avisa con lo que pasó */
export async function crear(d: Destino, f: FilasDelAlta, temporal: () => string = contrasenaTemporal): Promise<Credencial[]> {
  const empresa_id = f.empresas[0]!.id;
  const creadas: Credencial[] = [];
  let conEmpresa = false;
  try {
    for (const tabla of TABLAS) {
      if (f[tabla].length > 0) await d.insertar(tabla, f[tabla]);
      if (tabla === "empresas") conEmpresa = true;
    }
    for (const c of f.cuentas) {
      const contrasena = temporal();
      const usuario_id = await d.crearCuenta(c.correo, contrasena);
      creadas.push({ correo: c.correo, nombre: c.nombre, puesto: c.puesto, usuario_id, contrasena });
    }
    await d.insertar(
      "miembros",
      f.cuentas.map((c, i) => ({ empresa_id, usuario_id: creadas[i]!.usuario_id, puesto: c.puesto, nombre: c.nombre, activo: true })),
    );
    const asignadas = f.cuentas.flatMap((c, i) => c.sucursal_ids.map((sucursal_id) => ({ empresa_id, usuario_id: creadas[i]!.usuario_id, sucursal_id })));
    if (asignadas.length > 0) await d.insertar("miembro_sucursales", asignadas);
    for (const [i, c] of f.cuentas.entries()) if (c.doctor_id) await d.ligarFicha(c.doctor_id, creadas[i]!.usuario_id);
    return creadas;
  } catch (e) {
    const sueltos: string[] = [];
    for (const c of creadas) await d.borrarCuenta(c.usuario_id).catch(() => sueltos.push(`la cuenta ${c.usuario_id}`));
    if (conEmpresa) await d.borrarEmpresa(empresa_id).catch(() => sueltos.push(`la empresa ${empresa_id}`));
    const salvo = sueltos.length ? ` (no pude borrar ${sueltos.join(", ")})` : "";
    throw new Error(`El alta se quedó a medias y se deshizo lo que alcanzó a crear${salvo}: ${(e as Error).message}`);
  }
}

/** La nube, con la llave secreta: el mismo camino que cargar.ts y usuarios.ts */
export const destinoNube = (n: Nube): Destino => ({
  insertar: (tabla, filas) => n.insertar(tabla, filas),
  ligarFicha: (doctor, usuario) => n.cambiar("doctores", `id=eq.${doctor}`, { usuario_id: usuario }),
  crearCuenta: async (correo, contrasena) =>
    (await n.auth.crear({ email: correo, password: contrasena, email_confirm: true, app_metadata: { contrasena_temporal: true } })).id,
  borrarCuenta: (id) => n.auth.borrar(id),
  borrarEmpresa: (id) => n.borrar("empresas", `id=eq.${id}`),
});

const clave = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Lo que impide escribir: una clínica con el mismo nombre, o cuentas que ya existen (sumar a quien ya trabaja en otra no entra todavía) */
export async function antesDeEscribir(n: Nube, f: FilasDelAlta): Promise<string[]> {
  const problemas: string[] = [];
  const nombre = f.empresas[0]!.nombre;
  const empresas = await n.leer<{ nombre: string }>("empresas", "select=nombre");
  if (empresas.some((e) => clave(e.nombre) === clave(nombre))) problemas.push(`Ya hay una clínica que se llama «${nombre}»: el alta no se repite.`);
  const existentes = new Set((await n.auth.usuarios()).map((u) => u.email?.toLowerCase()));
  const tomados = f.cuentas.filter((c) => existentes.has(c.correo)).map((c) => c.correo);
  if (tomados.length > 0) {
    problemas.push(`Ya hay cuentas con ${tomados.join(", ")}. Sumar a alguien que ya tiene cuenta en otra clínica no entra todavía (PLAN-FASE-2, «No entra»).`);
  }
  return problemas;
}

/** Lo que quedó en la nube de esa empresa, contra el ensayo, tabla por tabla */
export async function cuadre(n: Nube, f: FilasDelAlta) {
  const e = `empresa_id=eq.${f.empresas[0]!.id}`;
  const correos = new Set(f.cuentas.map((c) => c.correo));
  const enLaNube: Record<keyof ReturnType<typeof ensayo>, number> = {
    empresas: await n.contar("empresas", `id=eq.${f.empresas[0]!.id}`),
    sucursales: await n.contar("sucursales", e),
    sillones: await n.contar("sillones", e),
    servicios: await n.contar("servicios", e),
    doctores: await n.contar("doctores", e),
    horarios_doctor: await n.contar("horarios_doctor", e),
    cuentas: (await n.auth.usuarios()).filter((u) => correos.has(u.email?.toLowerCase() ?? "")).length,
    miembros: await n.contar("miembros", e),
    miembro_sucursales: await n.contar("miembro_sucursales", e),
    doctores_con_cuenta: await n.contar("doctores", `${e}&usuario_id=not.is.null`),
  };
  return (Object.entries(ensayo(f)) as [keyof typeof enLaNube, number][]).map(([tabla, esperadas]) => ({ tabla, ensayo: esperadas, en_la_nube: enLaNube[tabla] }));
}

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argumento = (nombre: string) => {
    const i = process.argv.indexOf(`--${nombre}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const archivo = process.argv[2];
  const credenciales = argumento("credenciales");
  // las temporales solo van a un archivo dentro de .pruebas/, que git ignora: nunca a uno que se pueda subir
  const destinoCredenciales = credenciales ? resolve(credenciales) : null;
  if (!archivo || archivo.startsWith("--")) {
    console.error("Uso: node packages/db/semilla/alta.ts <plantilla.xlsx> [--si] [--credenciales .pruebas/<archivo>.json]");
    process.exitCode = 1;
  } else if (destinoCredenciales && /^(\.\.|[a-z]:)/i.test(relative(resolve(RAIZ, ".pruebas"), destinoCredenciales))) {
    console.error("--credenciales solo escribe dentro de CRM-DENTAL/.pruebas/ (git lo ignora).");
    process.exitCode = 1;
  } else {
    const lectura = await leerPlantilla(new Uint8Array(readFileSync(archivo)));
    for (const a of lectura.avisos) console.log(`Aviso: ${a}`);
    if (!lectura.ok) {
      console.error(`\nLa plantilla trae ${lectura.errores.length} ${lectura.errores.length === 1 ? "error" : "errores"}; no se creó nada:`);
      for (const e of lectura.errores) console.error(`  • ${e}`);
      process.exitCode = 1;
    } else {
      const f = filasDelAlta(lectura.plantilla);
      console.log(`\n«${lectura.plantilla.clinica.nombre}», con su aviso de privacidad en ${lectura.plantilla.clinica.aviso}`);
      console.table(Object.entries(ensayo(f)).map(([tabla, filas]) => ({ tabla, filas })));
      console.table(f.cuentas.map((c) => ({ correo: c.correo, puesto: c.puesto, sucursales: c.sucursales.join(", ") || "todas", ficha: c.doctor ?? "" })));
      if (!process.argv.includes("--si")) {
        console.log("Es el ensayo: no se escribió nada. Con --si se crea en el proyecto de CRM-DENTAL/.env.local.");
      } else {
        const n = nube();
        console.log(`Proyecto: ${new URL(n.url).hostname.split(".")[0]} (${n.entorno})`);
        const problemas = await antesDeEscribir(n, f);
        if (problemas.length > 0) {
          for (const p of problemas) console.error(`No se creó nada. ${p}`);
          process.exitCode = 1;
        } else {
          const creadas = await crear(destinoNube(n), f);
          const tabla = await cuadre(n, f);
          console.table(tabla);
          const cuadra = tabla.every((t) => t.ensayo === t.en_la_nube);
          console.log(cuadra ? `Cuadra: la nube tiene todo lo del ensayo. La empresa es ${f.empresas[0]!.id}.` : "NO CUADRA: revisa la tabla de arriba.");
          if (destinoCredenciales) {
            mkdirSync(dirname(destinoCredenciales), { recursive: true });
            writeFileSync(destinoCredenciales, JSON.stringify({ creada: new Date().toISOString(), empresa_id: f.empresas[0]!.id, cuentas: creadas }, null, 2));
            console.log(`Las contraseñas temporales quedaron en ${relative(RAIZ, destinoCredenciales)} (git lo ignora).`);
          } else {
            console.log("\nLas contraseñas temporales (no se vuelven a mostrar; se entregan en persona o se dictan, nunca por correo ni chat):");
            for (const c of creadas) console.log(`   ${c.correo} (${c.puesto}): ${c.contrasena}`);
            console.log("Al entrar, cada quien inscribe la app de códigos de su celular y elige su contraseña.");
          }
          if (!cuadra) process.exitCode = 1;
        }
      }
    }
  }
}
