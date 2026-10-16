/**
 * La plantilla de una clínica nueva (F2.0; docs/decisiones/0013): la hoja de Excel que llena la clínica y con la que
 * YaContesto la da de alta (packages/db/semilla/alta.ts). Una hoja por tema: la clínica con su aviso de privacidad, las
 * sucursales con su zona horaria, los sillones, los servicios con su duración y su precio, los doctores, sus horarios y el
 * personal: al menos dos dueños (docs/decisiones/0012, D3) y recepción con sus sucursales.
 *
 * leerPlantilla lo revisa todo antes de tocar la base y dice todos los errores de un jalón, cada uno con su hoja, su
 * renglón y su columna, como el config del bot. Lo de cada celda, con Zod; lo que cruza hojas (un horario de un doctor que
 * no existe, dos horarios que se empalman, un correo repetido), aquí mismo, con las reglas que pondría la base. Lo que solo
 * conviene saber (un doctor sin correo no entra al CRM) va en los avisos.
 */
import { z } from "zod";
// con su extensión: el alta (packages/db/semilla/alta.ts) corre en Node, sin empaquetar
import { esZip, leerLibro, type Celda, type Libro } from "./hojas.ts";

export const HOJAS = ["Clínica", "Sucursales", "Sillones", "Servicios", "Doctores", "Horarios", "Personal"] as const;
export type Hoja = (typeof HOJAS)[number];

/** Los títulos de cada hoja, en su orden. Al leer, no importan las mayúsculas, los acentos ni lo que va entre paréntesis */
export const ENCABEZADOS: Record<Hoja, string[]> = {
  Clínica: ["Nombre de la clínica", "Aviso de privacidad (enlace https)"],
  Sucursales: ["Sucursal", "Zona horaria"],
  Sillones: ["Sucursal", "Sillón"],
  Servicios: ["Servicio", "Duración (minutos)", "Precio (pesos)"],
  Doctores: ["Nombre", "Cédula profesional", "Especialidad", "Correo (si entra al CRM)"],
  Horarios: ["Doctor", "Sucursal", "Días", "Abre", "Cierra"],
  Personal: ["Nombre", "Correo", "Puesto (dueño o recepción)", "Sucursales (solo recepción)"],
};

export type Puesto = "dueno" | "recepcion";

/** La clínica tal como queda después de leerla: nombres como en sus hojas, horas «HH:MM» y un horario por día */
export interface Plantilla {
  clinica: { nombre: string; aviso: string };
  sucursales: { nombre: string; zona: string }[];
  sillones: { sucursal: string; nombre: string }[];
  servicios: { nombre: string; duracion: number; precio: number }[];
  doctores: { nombre: string; cedula: string | null; especialidad: string | null; correo: string | null }[];
  /** día: 1 = lunes … 7 = domingo (ISO), como horarios_doctor.dia */
  horarios: { doctor: string; sucursal: string; dia: number; abre: string; cierra: string }[];
  personal: { nombre: string; correo: string; puesto: Puesto; sucursales: string[] }[];
}

export type Lectura =
  | { ok: true; plantilla: Plantilla; errores: []; avisos: string[] }
  | { ok: false; errores: string[]; avisos: string[] };

/** Una cuenta que se crea al dar de alta la clínica: su puesto, sus sucursales y la ficha de doctor ligada, si tiene */
export interface Cuenta {
  correo: string;
  nombre: string;
  puesto: Puesto | "doctor";
  sucursales: string[];
  doctor: string | null;
}

// ── Lo que escribe una persona en cada celda ─────────────────────────────────────────────────────────

const sinAcentos = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "");
/** Para comparar nombres: minúsculas, sin acentos y sin espacios de más */
const clave = (s: string) => sinAcentos(s).toLowerCase().replace(/\s+/g, " ").trim();
/** Lo que hay en una celda, como texto y sin espacios de más; vacía = "" */
const comoTexto = (c: Celda | undefined) => (c === null || c === undefined ? "" : String(c).replace(/\s+/g, " ").trim());

const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

function unDia(texto: string): number | null {
  const t = clave(texto).replace(/\.$/, "");
  const i = DIAS.findIndex((d) => t === clave(d) || t === clave(d).slice(0, 3));
  return i < 0 ? null : i + 1;
}

/** «lunes a viernes», «martes y jueves», «sáb», «lun-vie», «de lunes a sábado» → [1 … 7], sin repetir y en orden */
export function diasDe(texto: string): { dias: number[] } | { error: string } {
  const t = clave(texto).replace(/^de /, "");
  if (!t) return { error: "faltan los días" };
  const dias = new Set<number>();
  for (const parte of t.split(/\s*(?:,|;|\/|\by\b)\s*/).filter(Boolean)) {
    const extremos = parte.split(/\s+a\s+|\s*-\s*/).map((x) => x.replace(/^de /, ""));
    if (extremos.length > 2) return { error: `no entiendo «${parte}» como días` };
    const [desde, hasta = desde] = extremos as [string, string?];
    const a = unDia(desde);
    if (a === null) return { error: `no entiendo «${desde}» como día` };
    const b = unDia(hasta!);
    if (b === null) return { error: `no entiendo «${hasta}» como día` };
    if (a > b) return { error: `«${parte}» va al revés: escribe «${DIAS[b - 1]} a ${DIAS[a - 1]}»` };
    for (let d = a; d <= b; d++) dias.add(d);
  }
  return { dias: [...dias].sort((x, y) => x - y) };
}

/** Una hora como «HH:MM»: la fracción del día que guarda Excel, una hora entera (9) o escrita («9:30», «2 pm») */
export function horaDe(c: Celda | undefined): string | null {
  if (c === null || c === undefined) return null;
  let minutos: number;
  if (typeof c === "number") {
    if (c >= 0 && c < 1) minutos = Math.round(c * 1440);
    else if (Number.isInteger(c) && c >= 0 && c <= 23) minutos = c * 60;
    else return null;
  } else {
    const m = clave(c).match(/^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*(a\.?\s*m\.?|p\.?\s*m\.?|hrs?\.?|h)?$/);
    if (!m) return null;
    let h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    const sufijo = m[3]?.replace(/[\s.]/g, "");
    if (min > 59) return null;
    if (sufijo === "am" || sufijo === "pm") {
      if (h < 1 || h > 12) return null;
      h = (h % 12) + (sufijo === "pm" ? 12 : 0);
    }
    if (h > 23) return null;
    minutos = h * 60 + min;
  }
  if (minutos >= 1440) return null;
  return `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
}

/** Un precio en pesos: un número, o escrito como «$1,200.50». Con más de dos decimales o «1.200,50», no */
export function precioDe(c: Celda | undefined): number | null {
  if (c === null || c === undefined) return null;
  if (typeof c === "number") return Number.isFinite(c) && Math.abs(Math.round(c * 100) - c * 100) < 1e-6 ? c : null;
  const t = c.replace(/[$\s]/g, "").replace(/mxn$/i, "");
  if (!/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$|^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  return Number(t.replace(/,/g, ""));
}

/** Una duración en minutos enteros: 30, «45 min», «90 minutos» */
export function duracionDe(c: Celda | undefined): number | null {
  if (typeof c === "number") return Number.isInteger(c) ? c : null;
  if (typeof c !== "string") return null;
  const m = clave(c).match(/^(\d+)\s*(?:mins?|minutos?)?\.?$/);
  return m ? Number(m[1]) : null;
}

// Las zonas de México por su nombre de todos los días (la del centro, si va vacía); también vale la de IANA
const ZONAS_DE_MEXICO: Record<string, string> = {
  centro: "America/Mexico_City",
  sureste: "America/Cancun",
  pacifico: "America/Mazatlan",
  sonora: "America/Hermosillo",
  noroeste: "America/Tijuana",
};

export function zonaDe(c: Celda | undefined): string | null {
  const t = comoTexto(c);
  if (!t) return ZONAS_DE_MEXICO.centro!;
  const deMexico = ZONAS_DE_MEXICO[clave(t)];
  if (deMexico) return deMexico;
  try {
    return new Intl.DateTimeFormat("es-MX", { timeZone: t }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

// La misma regla que la base (empresas_aviso_de_privacidad_es_un_enlace): https, un dominio con punto, sin espacios.
// pruebas/alta.test.ts compara las dos caso por caso.
const ENLACE_HTTPS = /^https:\/\/[^/?#\s]+\.[^/?#\s]+(\/\S*)?$/;
export const avisoDePrivacidadValido = (t: string) => t.length <= 500 && ENLACE_HTTPS.test(t);

// ── Cada celda, con Zod ──────────────────────────────────────────────────────────────────────────────

interface Falla {
  error: string;
}
const falla = (error: string): Falla => ({ error });
const esFalla = (r: unknown): r is Falla => typeof r === "object" && r !== null && !Array.isArray(r) && "error" in r;

/** Una celda que se convierte con su función: si no se puede, el mensaje dice por qué */
const celda = <T>(convertir: (c: Celda, texto: string) => T | Falla) =>
  z.custom<Celda>().transform((c, ctx): T => {
    const r = convertir(c, comoTexto(c));
    if (esFalla(r)) {
      ctx.addIssue({ code: "custom", message: r.error });
      return z.NEVER;
    }
    return r;
  });

const requerido = (falta: string, max: number) =>
  celda((_, t) => (!t ? falla(falta) : t.length > max ? falla(`va en ${max} caracteres o menos`) : t));
const opcional = (max: number) => celda((_, t) => (t.length > max ? falla(`va en ${max} caracteres o menos`) : t || null));
const correoDe = (t: string): string | Falla =>
  z.email().safeParse(t.toLowerCase()).success ? t.toLowerCase() : falla(`«${t}» no es un correo válido`);

const ESQUEMAS = {
  nombreClinica: requerido("falta el nombre de la clínica", 120),
  aviso: celda((_, t) =>
    !t
      ? falla("falta el enlace al aviso de privacidad de la clínica")
      : avisoDePrivacidadValido(t)
        ? t
        : falla(`el enlace debe empezar con https:// y estar completo, sin espacios (dice «${t}»)`),
  ),
  sucursal: requerido("falta el nombre de la sucursal", 80),
  zona: celda((c, t) => zonaDe(c) ?? falla(`no conozco la zona «${t}»: escribe Centro, Sureste, Pacífico, Sonora o Noroeste`)),
  sillon: requerido("falta el nombre del sillón", 60),
  servicio: requerido("falta el nombre del servicio", 80),
  duracion: celda((c, t) => {
    if (!t) return falla("falta la duración, en minutos");
    const d = duracionDe(c);
    if (d === null) return falla(`no entiendo «${t}» como duración: escríbela en minutos, como 30`);
    return d >= 5 && d <= 720 ? d : falla(`va de 5 a 720 minutos (dice ${t})`);
  }),
  precio: celda((c, t) => {
    if (!t) return falla("falta el precio");
    const p = precioDe(c);
    if (p === null) return falla(`no entiendo «${t}» como precio: escríbelo como 1200.50`);
    if (p < 0) return falla(`no puede ser negativo (dice ${t})`);
    return p < 1e10 ? p : falla("es demasiado grande");
  }),
  nombreDoctor: requerido("falta el nombre del doctor", 120),
  cedula: celda((c, t) => {
    if (!t) return null;
    if (typeof c === "number" && !Number.isInteger(c)) return falla(`lleva solo números (dice «${t}»)`);
    const solo = t.replace(/\s/g, "");
    return /^\d{1,12}$/.test(solo) ? solo : falla(`lleva solo números (dice «${t}»)`);
  }),
  especialidad: opcional(80),
  correoOpcional: celda((_, t) => (t ? correoDe(t) : null)),
  correo: celda((_, t) => (t ? correoDe(t) : falla("falta el correo"))),
  dias: celda((_, t) => {
    const r = diasDe(t);
    if ("dias" in r) return r.dias;
    const ejemplo = /^(no entiendo|faltan)/.test(r.error) ? ": escribe, por ejemplo, «lunes a viernes» o «martes y jueves»" : "";
    return falla(`${r.error}${ejemplo}`);
  }),
  hora: celda((c, t) => (!t ? falla("falta la hora") : (horaDe(c) ?? falla(`no entiendo «${t}» como hora: escríbela como 09:00 o 16:30`)))),
  nombre: requerido("falta el nombre", 120),
  puesto: celda((_, t) => {
    const p = clave(t);
    if (!p) return falla("falta el puesto: «dueño» o «recepción»");
    if (p === "dueno" || p === "duena") return "dueno" as const;
    if (p === "recepcion" || p === "recepcionista") return "recepcion" as const;
    return falla("es «dueño» o «recepción»; los doctores van en la hoja Doctores");
  }),
};

// ── La plantilla completa ────────────────────────────────────────────────────────────────────────────

const etiqueta = (encabezado: string) => encabezado.replace(/\s*\(.*\)\s*$/, "");
const claveDeTitulo = (titulo: string) => clave(titulo.replace(/\(.*?\)/g, ""));
const mensaje = (hoja: Hoja, renglon: number | null, campo: string | null, texto: string) =>
  `${hoja}${renglon ? `, renglón ${renglon}` : ""}${campo ? ` (${campo})` : ""}: ${texto}.`;

interface Renglon {
  numero: number;
  /** la celda de cada columna de la plantilla, por su título */
  de: (titulo: string) => Celda;
}

/** Los renglones con algo escrito de cada hoja, con sus celdas por título; o lo que le falta al libro */
function hojasDe(libro: Libro): { hojas: Record<Hoja, Renglon[]> } | { errores: string[] } {
  const errores: string[] = [];
  const hojas = {} as Record<Hoja, Renglon[]>;
  for (const nombre of HOJAS) {
    const hoja = libro.hojas.find((h) => clave(h.nombre) === clave(nombre));
    if (!hoja) {
      errores.push(`Falta la hoja «${nombre}».`);
      continue;
    }
    const titulos = (hoja.filas[0] ?? []).map((c) => claveDeTitulo(comoTexto(c)));
    const columnas = new Map<string, number>();
    for (const titulo of ENCABEZADOS[nombre]) {
      const i = titulos.indexOf(claveDeTitulo(titulo));
      if (i < 0) errores.push(mensaje(nombre, null, null, `falta la columna «${titulo}»`));
      else columnas.set(titulo, i);
    }
    hojas[nombre] = hoja.filas
      .map((celdas, i) => ({ numero: i + 1, de: (titulo: string) => celdas[columnas.get(titulo)!] ?? null, celdas }))
      .filter((r) => r.numero > 1 && r.celdas.some((c) => comoTexto(c) !== ""));
  }
  return errores.length ? { errores } : { hojas };
}

/** Lee la plantilla: todo lo que trae, ya revisado, o todos sus errores de un jalón */
export async function leerPlantilla(bytes: Uint8Array): Promise<Lectura> {
  if (!esZip(bytes)) {
    return { ok: false, errores: ["La plantilla no es un archivo de Excel (.xlsx). Ábrela en Excel o en Google Sheets y guárdala como .xlsx."], avisos: [] };
  }
  let libro: Libro;
  try {
    libro = await leerLibro(bytes);
  } catch (e) {
    return { ok: false, errores: [(e as Error).message], avisos: [] };
  }
  const leidas = hojasDe(libro);
  if ("errores" in leidas) return { ok: false, errores: leidas.errores, avisos: [] };
  return revisar(leidas.hojas);
}

function revisar(hojas: Record<Hoja, Renglon[]>): Lectura {
  const errores: string[] = [];
  const avisos: string[] = [];

  /** El valor de una celda, o undefined si no sirve (y su error, con su hoja, renglón y columna) */
  function valor<T>(hoja: Hoja, r: Renglon, titulo: string, esquema: z.ZodType<T>): T | undefined {
    const v = esquema.safeParse(r.de(titulo));
    if (v.success) return v.data;
    errores.push(mensaje(hoja, r.numero, etiqueta(titulo), v.error.issues[0]!.message));
    return undefined;
  }
  const error = (hoja: Hoja, r: Renglon | null, titulo: string | null, texto: string) =>
    errores.push(mensaje(hoja, r?.numero ?? null, titulo && etiqueta(titulo), texto));

  const p: Plantilla = { clinica: { nombre: "", aviso: "" }, sucursales: [], sillones: [], servicios: [], doctores: [], horarios: [], personal: [] };

  // ── Clínica: un solo renglón ──
  const [C1, C2] = ENCABEZADOS.Clínica as [string, string];
  if (hojas.Clínica.length === 0) error("Clínica", null, null, "falta el renglón con el nombre de la clínica y su aviso de privacidad");
  if (hojas.Clínica.length > 1) error("Clínica", null, null, `va un solo renglón (hay ${hojas.Clínica.length})`);
  for (const r of hojas.Clínica.slice(0, 1)) {
    p.clinica = { nombre: valor("Clínica", r, C1, ESQUEMAS.nombreClinica) ?? "", aviso: valor("Clínica", r, C2, ESQUEMAS.aviso) ?? "" };
  }

  // ── Sucursales ──
  const sucursales = new Map<string, { nombre: string; renglon: number }>();
  const [S1, S2] = ENCABEZADOS.Sucursales as [string, string];
  for (const r of hojas.Sucursales) {
    const nombre = valor("Sucursales", r, S1, ESQUEMAS.sucursal);
    const previa = nombre === undefined ? undefined : sucursales.get(clave(nombre));
    if (previa) error("Sucursales", r, S1, `«${nombre}» ya está en el renglón ${previa.renglon}`);
    const zona = valor("Sucursales", r, S2, ESQUEMAS.zona);
    if (nombre === undefined || previa) continue;
    sucursales.set(clave(nombre), { nombre, renglon: r.numero });
    if (zona !== undefined) p.sucursales.push({ nombre, zona });
  }
  if (hojas.Sucursales.length === 0) error("Sucursales", null, null, "falta al menos una sucursal");
  /** La sucursal de esa celda, por su nombre como está en la hoja Sucursales; undefined si no existe (con su error) */
  const sucursalDe = (hoja: Hoja, r: Renglon, titulo: string, texto: string) => {
    if (!texto) return void error(hoja, r, titulo, "falta la sucursal");
    const s = sucursales.get(clave(texto));
    if (!s) return void error(hoja, r, titulo, `no hay ninguna sucursal «${texto}» en la hoja Sucursales`);
    return s.nombre;
  };

  // ── Sillones ──
  const sillones = new Map<string, number>();
  const [L1, L2] = ENCABEZADOS.Sillones as [string, string];
  for (const r of hojas.Sillones) {
    const sucursal = sucursalDe("Sillones", r, L1, comoTexto(r.de(L1)));
    const nombre = valor("Sillones", r, L2, ESQUEMAS.sillon);
    if (sucursal === undefined || nombre === undefined) continue;
    const llave = `${clave(sucursal)}|${clave(nombre)}`;
    const previo = sillones.get(llave);
    if (previo) {
      error("Sillones", r, L2, `«${nombre}» ya está en ${sucursal} (renglón ${previo})`);
      continue;
    }
    sillones.set(llave, r.numero);
    p.sillones.push({ sucursal, nombre });
  }
  for (const s of sucursales.values()) {
    if (!p.sillones.some((x) => x.sucursal === s.nombre)) error("Sillones", null, null, `la sucursal ${s.nombre} no tiene ningún sillón`);
  }

  // ── Servicios ──
  const servicios = new Map<string, number>();
  const [V1, V2, V3] = ENCABEZADOS.Servicios as [string, string, string];
  for (const r of hojas.Servicios) {
    const nombre = valor("Servicios", r, V1, ESQUEMAS.servicio);
    const previo = nombre === undefined ? undefined : servicios.get(clave(nombre));
    if (previo) error("Servicios", r, V1, `«${nombre}» ya está en el renglón ${previo}`);
    const duracion = valor("Servicios", r, V2, ESQUEMAS.duracion);
    const precio = valor("Servicios", r, V3, ESQUEMAS.precio);
    if (nombre === undefined || previo) continue;
    servicios.set(clave(nombre), r.numero);
    if (duracion !== undefined && precio !== undefined) p.servicios.push({ nombre, duracion, precio });
  }
  if (hojas.Servicios.length === 0) error("Servicios", null, null, "falta al menos un servicio");

  // ── Doctores ──
  const doctores = new Map<string, { nombre: string; renglon: number; correo: string | null }>();
  const correosDeDoctores = new Map<string, { nombre: string; renglon: number }>();
  const [D1, D2, D3, D4] = ENCABEZADOS.Doctores as [string, string, string, string];
  for (const r of hojas.Doctores) {
    const nombre = valor("Doctores", r, D1, ESQUEMAS.nombreDoctor);
    const previo = nombre === undefined ? undefined : doctores.get(clave(nombre));
    if (previo) error("Doctores", r, D1, `«${nombre}» ya está en el renglón ${previo.renglon}`);
    const cedula = valor("Doctores", r, D2, ESQUEMAS.cedula);
    const especialidad = valor("Doctores", r, D3, ESQUEMAS.especialidad);
    let correo = valor("Doctores", r, D4, ESQUEMAS.correoOpcional);
    const otro = correo ? correosDeDoctores.get(correo) : undefined;
    if (correo && otro) {
      error("Doctores", r, D4, `${correo} ya es el correo de ${otro.nombre} (renglón ${otro.renglon})`);
      correo = undefined;
    }
    if (nombre === undefined || previo) continue;
    doctores.set(clave(nombre), { nombre, renglon: r.numero, correo: correo ?? null });
    if (correo) correosDeDoctores.set(correo, { nombre, renglon: r.numero });
    if (correo === null) avisos.push(mensaje("Doctores", r.numero, null, `${nombre} no tiene correo: su ficha se crea, pero no entra al CRM`));
    if (cedula !== undefined && especialidad !== undefined && correo !== undefined) p.doctores.push({ nombre, cedula, especialidad, correo });
  }
  if (hojas.Doctores.length === 0) error("Doctores", null, null, "falta al menos un doctor");

  // ── Horarios: un doctor no está en dos lugares a la vez (horarios_doctor_sin_empalme, en cualquier sucursal) ──
  const ocupado: { doctor: string; dia: number; abre: string; cierra: string; renglon: number }[] = [];
  const [H1, H2, H3, H4, H5] = ENCABEZADOS.Horarios as [string, string, string, string, string];
  for (const r of hojas.Horarios) {
    const texto = comoTexto(r.de(H1));
    const doctor = !texto ? void error("Horarios", r, H1, "falta el doctor") : doctores.get(clave(texto))?.nombre;
    if (texto && doctor === undefined) error("Horarios", r, H1, `no hay ningún doctor «${texto}» en la hoja Doctores`);
    const sucursal = sucursalDe("Horarios", r, H2, comoTexto(r.de(H2)));
    const dias = valor("Horarios", r, H3, ESQUEMAS.dias);
    const abre = valor("Horarios", r, H4, ESQUEMAS.hora);
    const cierra = valor("Horarios", r, H5, ESQUEMAS.hora);
    if (abre !== undefined && cierra !== undefined && abre >= cierra) {
      error("Horarios", r, H5, `la hora de cierre (${cierra}) debe ser después de la de apertura (${abre})`);
      continue;
    }
    if (doctor === undefined || sucursal === undefined || dias === undefined || abre === undefined || cierra === undefined) continue;
    const choque = dias
      .map((dia) => ocupado.find((o) => o.doctor === doctor && o.dia === dia && o.abre < cierra && abre < o.cierra))
      .find(Boolean);
    if (choque) {
      error(
        "Horarios",
        r,
        null,
        `${doctor} ya atiende el ${DIAS[choque.dia - 1]} de ${choque.abre} a ${choque.cierra} (renglón ${choque.renglon}); un doctor no está en dos lugares a la vez`,
      );
      continue;
    }
    for (const dia of dias) {
      ocupado.push({ doctor, dia, abre, cierra, renglon: r.numero });
      p.horarios.push({ doctor, sucursal, dia, abre, cierra });
    }
  }

  // ── Personal: los dueños y recepción ──
  const correosDelPersonal = new Map<string, number>();
  const [P1, P2, P3, P4] = ENCABEZADOS.Personal as [string, string, string, string];
  for (const r of hojas.Personal) {
    const nombre = valor("Personal", r, P1, ESQUEMAS.nombre);
    // el puesto se lee antes, sin decir nada: el correo de un doctor solo vale para un dueño
    const puestoLeido = ESQUEMAS.puesto.safeParse(r.de(P3));
    let correo = valor("Personal", r, P2, ESQUEMAS.correo);
    if (correo !== undefined) {
      const previo = correosDelPersonal.get(correo);
      const doctor = correosDeDoctores.get(correo);
      if (previo) {
        error("Personal", r, P2, `«${correo}» ya está en el renglón ${previo}`);
        correo = undefined;
      } else if (doctor && !(puestoLeido.success && puestoLeido.data === "dueno")) {
        error("Personal", r, P2, `${correo} ya es el correo de ${doctor.nombre}, en Doctores: solo un dueño puede ser también doctor`);
        correo = undefined;
      }
    }
    const puesto = valor("Personal", r, P3, ESQUEMAS.puesto);
    const textoSucursales = comoTexto(r.de(P4));
    let suyas: string[] | undefined = [];
    if (puesto === "recepcion") {
      if (!textoSucursales) {
        error("Personal", r, P4, "falta su sucursal: escribe una, varias separadas por coma, o «todas»");
        suyas = undefined;
      } else if (clave(textoSucursales) === "todas") {
        suyas = [...sucursales.values()].map((s) => s.nombre);
      } else {
        // solo por coma: una sucursal se puede llamar «Juárez y Reforma»
        const pedidas = textoSucursales.split(/\s*[,;]\s*/).filter(Boolean);
        const encontradas = pedidas.map((t) => sucursalDe("Personal", r, P4, t));
        suyas = encontradas.includes(undefined) ? undefined : [...sucursales.values()].map((s) => s.nombre).filter((s) => encontradas.includes(s));
      }
    } else if (puesto === "dueno" && textoSucursales && nombre !== undefined) {
      avisos.push(mensaje("Personal", r.numero, null, `${nombre} es dueño: ve todas las sucursales, así que su columna Sucursales no se usa`));
    }
    if (correo !== undefined) correosDelPersonal.set(correo, r.numero);
    if (nombre === undefined || correo === undefined || puesto === undefined || suyas === undefined) continue;
    p.personal.push({ nombre, correo, puesto, sucursales: puesto === "dueno" ? [] : suyas });
  }

  // ── Lo que cruza todo ──
  const duenos = p.personal.filter((x) => x.puesto === "dueno");
  if (duenos.length < 2) {
    error("Personal", null, null, `hacen falta al menos dos dueños (hay ${duenos.length}), para que nadie se quede fuera si uno pierde su acceso`);
  }
  for (const d of doctores.values()) {
    const dueno = d.correo ? duenos.find((x) => x.correo === d.correo) : undefined;
    if (d.correo && !dueno && !p.horarios.some((h) => h.doctor === d.nombre)) {
      error("Doctores", { numero: d.renglon, de: () => null }, null, `${d.nombre} entra al CRM pero no tiene horario: no tendría ninguna sucursal`);
    }
  }
  for (const d of doctores.values()) {
    const dueno = d.correo ? duenos.find((x) => x.correo === d.correo) : undefined;
    if (dueno) avisos.push(mensaje("Doctores", d.renglon, null, `${d.nombre} entra con la cuenta de dueño de ${dueno.nombre}, ligada a su ficha`));
  }

  return errores.length ? { ok: false, errores, avisos } : { ok: true, plantilla: p, errores: [], avisos };
}

/**
 * Las cuentas que se crean: los dueños y recepción (en el orden de Personal) y los doctores con correo propio, con las
 * sucursales de sus horarios. El doctor que también es dueño entra con su cuenta de dueño, ligada a su ficha: así escribe
 * en el expediente con su cédula (la matriz 0005, decisión 2).
 */
export function cuentasDe(p: Plantilla): Cuenta[] {
  const fichaDe = (correo: string) => p.doctores.find((d) => d.correo === correo)?.nombre ?? null;
  const delPersonal = new Set(p.personal.map((x) => x.correo));
  return [
    ...p.personal.map((x) => ({ correo: x.correo, nombre: x.nombre, puesto: x.puesto, sucursales: x.sucursales, doctor: x.puesto === "dueno" ? fichaDe(x.correo) : null })),
    ...p.doctores
      .filter((d): d is typeof d & { correo: string } => d.correo !== null && !delPersonal.has(d.correo))
      .map((d) => ({
        correo: d.correo,
        nombre: d.nombre,
        puesto: "doctor" as const,
        sucursales: p.sucursales.map((s) => s.nombre).filter((s) => p.horarios.some((h) => h.doctor === d.nombre && h.sucursal === s)),
        doctor: d.nombre,
      })),
  ];
}
