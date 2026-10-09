/**
 * Lo que la agenda decide sin React (subfase 1.4): de las filas de la base a citas, cómo se aplica lo que llega en vivo,
 * los carriles del día, de minutos a píxeles y de vuelta, dónde cae una cita arrastrada, los textos de un choque y las
 * fechas que se ven. Las reglas del negocio (choques, horarios) son de @crm/dominio/agenda; esto es lo de la pantalla.
 */
import { diaIsoDe, diasEntre, enLaSucursal, esViva, lunesDe, masDias, type CitaParaReglas, type EstadoCita, type Lado } from "@crm/dominio/agenda";
import { rangoDe } from "../datos/rango";

export type Vista = "dia" | "semana" | "mes";
export type Origen = "recepcion" | "doctor" | "whatsapp";

export interface Cita {
  id: string;
  /** la sube la base en cada cambio: se manda al mover o cambiar de estado, y con una vieja la base contesta «cambio» */
  version: number;
  inicio: Date;
  fin: Date;
  estado: EstadoCita;
  origen: Origen;
  sucursal: string;
  doctor: string;
  sillon: string | null;
  paciente: string;
  servicio: string | null;
}

/** Una fila de citas tal como llega de la API o de Realtime (el rango, como texto) */
export interface FilaCita {
  id: string;
  version: number;
  rango: unknown;
  estado: EstadoCita;
  origen: Origen;
  sucursal_id: string;
  doctor_id: string;
  sillon_id: string | null;
  paciente_id: string;
  servicio_id: string | null;
}

/** La fila como cita; null si su rango no se entiende (no debería pasar: la base lo valida) */
export function citaDe(f: FilaCita): Cita | null {
  const r = rangoDe(f.rango);
  if (!r) return null;
  return {
    id: f.id,
    version: f.version,
    ...r,
    estado: f.estado,
    origen: f.origen,
    sucursal: f.sucursal_id,
    doctor: f.doctor_id,
    sillon: f.sillon_id,
    paciente: f.paciente_id,
    servicio: f.servicio_id,
  };
}

export const paraReglas = (c: Cita): CitaParaReglas => ({
  id: c.id,
  inicio: c.inicio,
  fin: c.fin,
  estado: c.estado,
  doctor: c.doctor,
  sillon: c.sillon,
  paciente: c.paciente,
});

/**
 * Aplica una cita que llegó (de Realtime o de la respuesta de la base) a las de la pantalla. No se queda con una versión
 * más vieja que la que ya tiene: el eco en vivo de un cambio propio puede llegar después de la respuesta, y otra
 * pantalla pudo cambiarla otra vez. Si ya no cae en lo que se ve (la movieron a otro día), sale.
 */
export function aplicar(citas: readonly Cita[], cita: Cita, seVe: (c: Cita) => boolean): Cita[] {
  const antes = citas.find((c) => c.id === cita.id);
  if (antes && antes.version > cita.version) return citas as Cita[];
  const sin = citas.filter((c) => c.id !== cita.id);
  return seVe(cita) ? [...sin, cita].sort(porInicio) : sin;
}

export const quitar = (citas: readonly Cita[], id: string) => citas.filter((c) => c.id !== id);

export const porInicio = (a: Cita, b: Cita) => a.inicio.getTime() - b.inicio.getTime() || (a.id < b.id ? -1 : 1);

// ── El día ─────────────────────────────────────────────────────────────────────────────────────────

/** Los minutos de una cita contados desde la medianoche local del día que se ve (la de 10:30 → 630) */
export function minutosEnElDia(c: { inicio: Date; fin: Date }, dia: string, zona: string): { desde: number; hasta: number } {
  const en = (i: Date) => {
    const p = enLaSucursal(i, zona);
    return diasEntre(dia, p.fecha) * 1440 + p.ms / 60_000;
  };
  return { desde: en(c.inicio), hasta: en(c.fin) };
}

/** El lienzo del día: de minutos a píxeles y de vuelta. `izq` es el margen de la etiqueta del sillón */
export function escalaDelDia(tramo: { desde: number; hasta: number }, ancho: number, izq = 96, der = 8) {
  const util = Math.max(10, ancho - izq - der);
  const pxPorMin = util / (tramo.hasta - tramo.desde);
  return {
    pxPorMin,
    x: (min: number) => izq + (min - tramo.desde) * pxPorMin,
    minDe: (px: number) => tramo.desde + (px - izq) / pxPorMin,
  };
}

export const ajustar = (min: number, paso = 15) => Math.round(min / paso) * paso;
export const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Carril {
  /** null: «Sin sillón» (las citas que todavía no tienen sillón, como las del asistente de WhatsApp) */
  id: string | null;
  nombre: string;
}

/**
 * Los carriles del día: los sillones de la sucursal (los dados de baja, solo si tienen citas ese día) y, si alguna
 * cita viva no tiene sillón, «Sin sillón» al final.
 */
export function carrilesDe(sillones: readonly { id: string; nombre: string; activo: boolean; sucursal_id: string }[], sucursal: string, citas: readonly Cita[]): Carril[] {
  const usados = new Set(citas.map((c) => c.sillon));
  const carriles: Carril[] = sillones
    .filter((s) => s.sucursal_id === sucursal && (s.activo || usados.has(s.id)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }))
    .map((s) => ({ id: s.id, nombre: s.nombre }));
  if (citas.some((c) => c.sillon === null && esViva(c.estado))) carriles.push({ id: null, nombre: "Sin sillón" });
  return carriles;
}

/**
 * Dónde caería una cita arrastrada: la hora, cada 15 minutos y sin salirse del tramo del día, y el carril, sin salirse
 * de los que hay. `dx` y `dy` son lo que se movió el puntero; `paso` es lo que mide un carril con su separación.
 */
export function destinoDelArrastre(
  origen: { desde: number; dura: number; carril: number },
  dx: number,
  dy: number,
  pxPorMin: number,
  paso: number,
  nCarriles: number,
  tramo: { desde: number; hasta: number },
): { desde: number; carril: number } {
  return {
    desde: limitar(origen.desde + ajustar(dx / pxPorMin), tramo.desde, tramo.hasta - origen.dura),
    carril: limitar(origen.carril + Math.round(dy / paso), 0, nCarriles - 1),
  };
}

/** «10:30» de un minuto del día */
export const hh = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/** «45 min», «1 h», «1 h 30 min» */
export function duracion(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** «Ana González Ruiz» → «Ana G.»: lo que cabe en un bloque angosto */
export function corto(nombre: string): string {
  const [primero, segundo] = nombre.trim().split(/\s+/);
  return segundo ? `${primero} ${segundo[0]!.toUpperCase()}.` : (primero ?? nombre);
}

/** «María González López» → «MG»: quién es, en un bloque donde no cabe ni el nombre corto (1.7). Sin «de», «la»… */
export function iniciales(nombre: string): string {
  const palabras = nombre
    .trim()
    .split(/\s+/)
    .filter((p) => p && !/^(de|del|la|las|los|y)$/i.test(p) && /\p{L}/u.test(p));
  return palabras
    .slice(0, 2)
    .map((p) => p.match(/\p{L}/u)![0].toUpperCase())
    .join("");
}

/**
 * Lo que cabe en un bloque de la agenda según su ancho (1.7, D3): «ancha» lleva la hora, el nombre y el servicio;
 * «media», la hora, el nombre corto en hasta dos renglones y la primera palabra del servicio; «angosta», la hora y las
 * iniciales. Debajo de 40 px la hora va en dos renglones («16» y «:00»), nunca en vertical; debajo de 26 px
 * («estrecha»), con menos margen y una sola inicial.
 */
export function tamDelBloque(ancho: number): { tam: "ancha" | "media" | "angosta"; partida: boolean; estrecha: boolean } {
  const tam = ancho >= 118 ? "ancha" : ancho >= 56 ? "media" : "angosta";
  return { tam, partida: tam === "angosta" && ancho < 40, estrecha: ancho < 26 };
}

/**
 * ¿La pastilla de la hora de ahora («12:53») taparía la etiqueta de esta hora en la regla? Mide unos 46 px y la
 * etiqueta unos 32: si sus centros quedan a menos de 43 px, la etiqueta no se pinta (1.7: el recorrido las vio encimadas).
 */
export const tapadaPorAhora = (xHora: number, xAhora: number | null) => xAhora !== null && Math.abs(xHora - xAhora) < 43;

/** El nombre de un doctor sin su segundo apellido: «Dra. Elena Ruiz Campos» → «Dra. Ruiz» */
export function doctorCorto(nombre: string): string {
  const m = nombre.match(/^(Dra?\.)\s+\S+\s+(\S+)/);
  return m ? `${m[1]} ${m[2]}` : nombre;
}

/**
 * El texto de un choque, para el aviso en ámbar. `otra` es la cita contra la que chocó, con sus nombres; null si quien
 * agenda no la puede ver (es de una sucursal que no es suya).
 */
export function textoDelChoque(
  por: Lado,
  otra: { hora: string; paciente: string | null; doctor: string; sillon: string | null } | null,
  propia: { doctor: string; sillon: string | null; paciente: string | null },
): string {
  if (!otra) {
    if (por === "doctor") return `${propia.doctor} ya tiene otra cita a esa hora, en una sucursal que no ves.`;
    if (por === "paciente") return `${propia.paciente ?? "El paciente"} ya tiene otra cita a esa hora, en una sucursal que no ves.`;
    return `${propia.sillon ?? "El sillón"} ya está ocupado a esa hora.`;
  }
  const quien = otra.paciente ? corto(otra.paciente) : "otro paciente";
  if (por === "doctor") return `Choca con ${quien}, a las ${otra.hora}: ${otra.doctor} ya tiene esa hora.`;
  if (por === "sillon") return `Choca con ${quien}, a las ${otra.hora}: ${otra.sillon ?? "el sillón"} ya está ocupado.`;
  return `${otra.paciente ? corto(otra.paciente) : "El paciente"} ya tiene cita a las ${otra.hora}, con ${otra.doctor}.`;
}

/** La lista del día en el teléfono: por hora, en la hora de la sucursal */
export function porHora(citas: readonly Cita[], dia: string, zona: string): [number, Cita[]][] {
  const grupos = new Map<number, Cita[]>();
  for (const c of [...citas].sort(porInicio)) {
    const h = Math.floor(minutosEnElDia(c, dia, zona).desde / 60);
    grupos.set(h, [...(grupos.get(h) ?? []), c]);
  }
  return [...grupos.entries()];
}

/** Lo del resumen: cuántas citas vivas hay, cuántas ya se atendieron y cuántas faltan (en sillón cuenta como por atender) */
export function resumenDe(citas: readonly Cita[]) {
  const vivas = citas.filter((c) => esViva(c.estado));
  return {
    citas: vivas.length,
    atendidas: vivas.filter((c) => c.estado === "atendida").length,
    porAtender: vivas.filter((c) => c.estado !== "atendida").length,
    fuera: citas.filter((c) => !esViva(c.estado)).length,
  };
}

// ── Las fechas que se ven ──────────────────────────────────────────────────────────────────────────

const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
export const DIA_CORTO = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

const partes = (ymd: string) => ymd.split("-").map(Number) as [number, number, number];

/** «lunes 12 de octubre»; con el año si no es el de hoy */
export function diaLargo(ymd: string, hoy?: string): string {
  const [a, m, d] = partes(ymd);
  const anio = hoy && hoy.slice(0, 4) !== ymd.slice(0, 4) ? ` de ${a}` : "";
  return `${DIA[diaIsoDe(ymd) - 1]} ${d} de ${MES[m - 1]}${anio}`;
}

/** El título de la fecha según la vista: el día, la semana o el mes */
export function tituloDe(vista: Vista, ymd: string, hoy?: string): string {
  if (vista === "dia") return diaLargo(ymd, hoy);
  if (vista === "mes") {
    const [a, m] = partes(ymd);
    return `${MES[m - 1]} de ${a}`;
  }
  const lunes = lunesDe(ymd);
  const domingo = masDias(lunes, 6);
  const [, m1, d1] = partes(lunes);
  const [, m2, d2] = partes(domingo);
  return `semana del ${d1}${m1 !== m2 ? ` de ${MES[m1 - 1]}` : ""} al ${d2} de ${MES[m2 - 1]}`;
}

/** Los siete días de la semana de una fecha, de lunes a domingo */
export const diasDeLaSemana = (ymd: string) => Array.from({ length: 7 }, (_, i) => masDias(lunesDe(ymd), i));

/** La cuadrícula del mes: de lunes a domingo, con los días de los meses vecinos marcados como fuera */
export function diasDelMes(ymd: string): { fecha: string; num: number; fuera: boolean }[] {
  const primero = `${ymd.slice(0, 7)}-01`;
  const inicio = lunesDe(primero);
  const siguiente = masDias(primero, 32).slice(0, 7);
  const ultimo = masDias(`${siguiente}-01`, -1);
  const semanas = Math.ceil((diasEntre(inicio, ultimo) + 1) / 7);
  return Array.from({ length: semanas * 7 }, (_, i) => {
    const fecha = masDias(inicio, i);
    return { fecha, num: Number(fecha.slice(8)), fuera: fecha.slice(0, 7) !== ymd.slice(0, 7) };
  });
}

/** Un paso adelante o atrás en la vista: un día, una semana o un mes */
export function paso(vista: Vista, ymd: string, n: number): string {
  if (vista === "dia") return masDias(ymd, n);
  if (vista === "semana") return masDias(ymd, 7 * n);
  const [a, m] = partes(ymd);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
}

/** Los días que pide cada vista: el primero y cuántos */
export function diasDeLaVista(vista: Vista, ymd: string): { desde: string; dias: number } {
  if (vista === "dia") return { desde: ymd, dias: 1 };
  if (vista === "semana") return { desde: lunesDe(ymd), dias: 7 };
  const celdas = diasDelMes(ymd);
  return { desde: celdas[0]!.fecha, dias: celdas.length };
}
