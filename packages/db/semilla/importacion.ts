/**
 * El archivo de ejemplo para probar la importación (subfase 1.3): como lo exportaría el sistema viejo de una clínica,
 * con 562 renglones ficticios y lo que hay que saber manejar:
 *   - 500 pacientes nuevos: nombre y apellidos en columnas separadas, el celular escrito de muchas formas, la fecha de
 *     nacimiento (en el CSV, día/mes/año; en el .xlsx, como número de Excel) y CURP en la mayoría.
 *     De ellos, 8 traen un dato opcional que no sirve (un teléfono de 7 dígitos, una CURP con el verificador mal, una
 *     fecha que no existe) y entran con aviso; 2 de esos se quedan sin teléfono ni CURP (sin llave); y 2 son familia
 *     de un paciente de la semilla: su mismo teléfono con otro nombre, y entran con aviso;
 *   - 20 que ya existen en la Clínica Dental Ejemplo: el nombre y el teléfono de la semilla, escritos de otra forma;
 *   - 30 repetidos dentro del mismo archivo: la misma CURP, o el mismo teléfono y nombre con otras mayúsculas;
 *   - 10 sin nombre, que no entran;
 *   - y 2 renglones vacíos, que ni se cuentan.
 * Marcado como ficticio: teléfonos de lada 000 (no existe) con 5 después, correos @ejemplo.test y CURP armadas con X.
 * Siempre sale igual (un generador con semilla).
 */
import { curpValida } from "@crm/dominio/pacientes";
import { escribirXlsx, type Celda } from "@crm/dominio/hojas";
import { APELLIDOS, filasDeSemilla, NOMBRES } from "./semilla.ts";

export const ENCABEZADOS = [
  "Nombre(s)",
  "Apellido Paterno",
  "Apellido Materno",
  "Teléfono celular",
  "E-mail",
  "Fecha de Nacimiento (dd/mm/aaaa)",
  "CURP",
  "Notas",
];

interface Renglon {
  nombres: string;
  paterno: string;
  materno: string;
  telefono: string;
  correo: string;
  /** «AAAA-MM-DD», o un texto que no es fecha (para el aviso) */
  fecha: string;
  curp: string;
  notas: string;
}

export interface ArchivoDeImportacion {
  renglones: Renglon[];
  /** lo que el ensayo debe decir; `vacias` no cuenta en `filas` */
  esperado: { filas: number; vacias: number; nuevas: number; existentes: number; repetidas: number; errores: number; avisos: number; sinLlave: number };
}

function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "");

/** Los 10 dígitos, escritos como los escribiría una recepcionista (todos son el mismo número) */
function escrito(diez: string, forma: number): string {
  const [a, b, c] = [diez.slice(0, 3), diez.slice(3, 6), diez.slice(6)];
  return [`${a} ${b} ${c}`, `(${a}) ${b}-${c}`, diez, `+52 ${a} ${b} ${c}`, `52 ${diez}`, `044 ${a} ${b} ${c}`, `${a}-${b}-${c}`][forma % 7]!;
}

/**
 * Una CURP ficticia (XAXX…NEXXX) de esa fecha y ese sexo, con su verificador, que no esté usada. La homoclave (el
 * carácter 17) es un dígito antes de 2000 y una letra desde 2000, como las de RENAPO.
 */
function curpLibre(usadas: Set<string>, fecha: string, sexo: "H" | "M"): string {
  const homoclaves = Number(fecha.slice(0, 4)) < 2000 ? "0123456789" : "ABCDEFGHIJKLMNPQRSTUVWXYZ";
  for (const h of homoclaves) {
    const base = `XAXX${fecha.slice(2, 4)}${fecha.slice(5, 7)}${fecha.slice(8, 10)}${sexo}NEXXX${h}`;
    const curp = Array.from({ length: 10 }, (_, d) => `${base}${d}`).find(curpValida)!;
    if (!usadas.has(curp)) {
      usadas.add(curp);
      return curp;
    }
  }
  throw new Error(`ya no hay CURP libres para ${fecha}`);
}

export function archivoDeImportacion(): ArchivoDeImportacion {
  const r = azar(1300);
  const elegir = <T>(lista: readonly T[]): T => lista[Math.floor(r() * lista.length)]!;
  const usadas = new Set<string>();

  // ── 500 nuevos ──
  const nuevos: Renglon[] = [];
  for (let i = 0; nuevos.length < 500; i++) {
    const [nombres, paterno, materno] = [elegir(NOMBRES), elegir(APELLIDOS), elegir(APELLIDOS)];
    const anio = 1940 + Math.floor(r() * 80);
    const fecha = `${anio}-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`;
    const curp = r() < 0.65 ? curpLibre(usadas, fecha, r() < 0.5 ? "H" : "M") : "";
    nuevos.push({
      nombres,
      paterno,
      materno,
      telefono: escrito(`0005${String(i).padStart(6, "0")}`, i),
      correo: r() < 0.4 ? `${sinAcentos(nombres)}.${sinAcentos(paterno)}.${i}@ejemplo.test`.toLowerCase() : "",
      fecha: r() < 0.75 ? fecha : "",
      curp,
      notas: r() < 0.1 ? "Viene de la clínica anterior (ejemplo)" : "",
    });
  }
  // Los que traen un dato que no sirve: entran, con aviso. Los dos primeros, además, sin CURP: quedan sin llave.
  for (const i of [3, 4, 5]) nuevos[i]!.telefono = "123 4567";
  nuevos[3]!.curp = "";
  nuevos[4]!.curp = "";
  nuevos[5]!.curp ||= curpLibre(usadas, "1990-05-05", "M"); // el 5, con llave: solo pierde el teléfono
  for (const i of [6, 7, 8]) nuevos[i]!.curp = nuevos[i]!.curp ? `${nuevos[i]!.curp.slice(0, 17)}${(Number(nuevos[i]!.curp[17]) + 1) % 10}` : "XAXX000101HNEXXXA4";
  for (const i of [9, 10]) nuevos[i]!.fecha = "31/02/1990";

  // ── 2 de la familia de un paciente de la semilla: su teléfono, otro nombre ──
  const semilla = filasDeSemilla({ lunes: "2026-10-12" }).pacientes;
  for (const [i, s] of [[11, semilla[0]!], [12, semilla[1]!]] as const) {
    nuevos[i]!.telefono = escrito(s.telefono!.slice(3), i);
    nuevos[i]!.nombres = "Hijo";
    nuevos[i]!.paterno = s.nombre.split(" ")[1]!;
    nuevos[i]!.materno = "Prueba (ficticio)";
    nuevos[i]!.curp = "";
  }

  // ── 20 que ya existen: los de la semilla, en mayúsculas y sin acentos, con el teléfono escrito distinto ──
  const existentes: Renglon[] = semilla.slice(20, 40).map((s, k) => {
    const [nombres, paterno, materno] = sinAcentos(s.nombre).toUpperCase().split(" ") as [string, string, string];
    return { nombres, paterno, materno, telefono: escrito(s.telefono!.slice(3), k + 1), correo: "", fecha: "", curp: "", notas: "Ya era paciente (ejemplo)" };
  });

  // ── 30 repetidos: 15 por la CURP (con otro teléfono) y 15 por el teléfono y el nombre (en minúsculas) ──
  const buenos = nuevos.slice(20);
  const conCurp = buenos.filter((x) => x.curp).slice(0, 15);
  const conTelefono = buenos.filter((x) => !x.curp).slice(0, 15);
  const repetidos: Renglon[] = [
    ...conCurp.map((x, k) => ({ ...x, telefono: escrito(`0006${String(k).padStart(6, "0")}`, k), notas: "Capturado dos veces (ejemplo)" })),
    ...conTelefono.map((x) => ({ ...x, nombres: x.nombres.toLowerCase(), paterno: x.paterno.toLowerCase(), notas: "Capturado dos veces (ejemplo)" })),
  ];

  // ── 10 sin nombre: traen teléfono, pero no entran ──
  const sinNombre: Renglon[] = Array.from({ length: 10 }, (_, k) => ({
    nombres: "",
    paterno: "",
    materno: "",
    telefono: escrito(`0007${String(k).padStart(6, "0")}`, k),
    correo: "",
    fecha: "",
    curp: "",
    notas: "Sin nombre en el sistema (ejemplo)",
  }));
  const vacio: Renglon = { nombres: "", paterno: "", materno: "", telefono: "", correo: "", fecha: "", curp: "", notas: "" };

  // El orden: los nuevos, y entre ellos los que ya existen, los sin nombre y dos vacíos; los repetidos, al final
  const renglones = [...nuevos];
  for (const x of [...existentes, ...sinNombre, vacio, vacio]) renglones.splice(1 + Math.floor(r() * renglones.length), 0, x);
  renglones.push(...repetidos);

  return {
    renglones,
    esperado: { filas: 560, vacias: 2, nuevas: 500, existentes: 20, repetidas: 30, errores: 10, avisos: 10, sinLlave: 2 },
  };
}

/** «AAAA-MM-DD» → los días de Excel (desde 1900); lo que no es fecha se queda como texto */
function diasDeExcel(fecha: string): Celda {
  const m = fecha.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return fecha || null;
  return (Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - Date.UTC(1899, 11, 30)) / 86_400_000;
}
const diaMesAnio = (fecha: string) => fecha.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");

const celdas = (x: Renglon, fecha: (f: string) => Celda): Celda[] => [
  x.nombres,
  x.paterno,
  x.materno,
  x.telefono,
  x.correo,
  fecha(x.fecha),
  x.curp,
  x.notas,
];

/** Como «CSV UTF-8» de Excel: con BOM, comas y comillas donde hacen falta */
export function comoCsv(a: ArchivoDeImportacion): Uint8Array {
  const campo = (c: Celda) => {
    const t = c === null ? "" : String(c);
    return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  const texto = [ENCABEZADOS, ...a.renglones.map((x) => celdas(x, diaMesAnio))].map((f) => f.map(campo).join(",")).join("\r\n");
  return new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(`${texto}\r\n`)]);
}

/** Como .xlsx: las fechas, como número de Excel */
export const comoXlsx = (a: ArchivoDeImportacion) =>
  escribirXlsx([ENCABEZADOS, ...a.renglones.map((x) => celdas(x, diasDeExcel).map((c) => (c === "" ? null : c)))]);
