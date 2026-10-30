/**
 * Lo que el tablero decide sin React (F2.5): de las filas de la base a lo que dice cada mosaico. Las cifras ya las
 * calculó la base; aquí solo se eligen, se comparan con la semana anterior y se dicen en palabras. El dinero, en
 * centavos enteros (@crm/dominio/dinero), nunca con parseFloat.
 */
import { lunesDe } from "@crm/dominio/agenda";
import { centavosDeLaBase } from "@crm/dominio/dinero";
import { fechaLocalYMD, ZONA_POR_DEFECTO } from "@crm/dominio/tiempo";
import type { DatosDelTablero, FilaOcupacion, FilaSemana } from "./tipos";

/** Cuántas semanas se piden: las de los gráficos, de la más vieja a la elegida */
export const SEMANAS = 8;

/** El lunes de esta semana, en la zona de la sucursal */
export const lunesDeHoy = (zona: string, ahora = new Date()) => lunesDe(fechaLocalYMD(ahora, zona));

/**
 * El lunes de «hoy» del tablero, con las zonas de las sucursales que se ven: con «Todas», la semana más nueva de
 * cualquiera (la base cuenta cada cita en la zona de su sucursal). Antes era la de la primera por nombre (la revisión
 * de fe); sin sucursales, la zona de fábrica.
 */
export function hoyDelTablero(zonas: readonly string[], ahora = new Date()): string {
  const lunes = (zonas.length ? zonas : [ZONA_POR_DEFECTO]).map((z) => lunesDeHoy(z, ahora));
  return lunes.reduce((a, b) => (b > a ? b : a));
}

/** Al elegir otra sucursal: si su semana de hoy todavía no llega a la que se veía, se pasa a su hoy */
export const semanaAlElegir = (lunes: string, hoy: string) => (lunes > hoy ? hoy : lunes);

/** a de b, en porcentaje redondeado; null si b es cero (no es 0 %: no hay de qué) */
export const porcentaje = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 100) : null);

/** «2 más que la semana anterior», «1 menos…», «igual que…» */
export function comparar(ahora: number, antes: number): string {
  if (ahora === antes) return "igual que la semana anterior";
  return `${Math.abs(ahora - antes)} ${ahora > antes ? "más" : "menos"} que la semana anterior`;
}

/** «45 min», «1 h 30 min», «20 h» */
export function horas(min: number): string {
  if (min > 0 && min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const MES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** El lunes de una semana como rótulo de un gráfico: «26 oct» */
export function semanaCorta(lunes: string): string {
  const [, m, d] = lunes.split("-").map(Number) as [number, number, number];
  return `${d} ${MES_CORTO[m - 1]}`;
}

export interface Ocupado {
  id: string;
  nombre: string;
  /** la del sillón; del doctor, nula */
  sucursal: string | null;
  ocupados: number;
  disponibles: number | null;
  /** ocupado de lo disponible; null si no hay horario de dónde sacarlo (los sillones) */
  pct: number | null;
}

const ocupado = (f: FilaOcupacion): Ocupado => ({
  id: f.id,
  nombre: f.nombre,
  sucursal: f.sucursal_id,
  ocupados: f.minutos_ocupados,
  disponibles: f.minutos_disponibles,
  pct: f.minutos_disponibles === null ? null : porcentaje(f.minutos_ocupados, f.minutos_disponibles),
});
// «Sillón 2» antes que «Sillón 10»
const porNombre = (a: Ocupado, b: Ocupado) => a.nombre.localeCompare(b.nombre, "es", { numeric: true });

export interface Resumen {
  semanas: FilaSemana[];
  /** la semana elegida (la última) y la de antes, si vino */
  semana: FilaSemana;
  anterior: FilaSemana | null;
  citas: {
    n: number;
    noLlego: number;
    /** las que ya tienen desenlace: atendidas o «no llegó» */
    cerradas: number;
    /** de las cerradas, cuántas no llegaron */
    inasistencia: number | null;
    contra: string | null;
  };
  origen: { whatsapp: number; recepcion: number; doctor: number; pctWhatsapp: number | null };
  nuevos: { n: number; contra: string | null };
  dinero: { cobrado: number; cobros: number; porCobrar: number };
  doctores: Ocupado[];
  sillones: Ocupado[];
}

export function resumir(d: DatosDelTablero): Resumen {
  const semana = d.semanas.at(-1);
  if (!semana) throw new Error("la base no mandó las semanas del tablero");
  const anterior = d.semanas.at(-2) ?? null;
  const cerradas = semana.atendidas + semana.no_llego;
  return {
    semanas: d.semanas,
    semana,
    anterior,
    citas: {
      n: semana.citas,
      noLlego: semana.no_llego,
      cerradas,
      inasistencia: porcentaje(semana.no_llego, cerradas),
      contra: anterior && comparar(semana.citas, anterior.citas),
    },
    origen: {
      whatsapp: semana.por_whatsapp,
      recepcion: semana.por_recepcion,
      doctor: semana.por_doctor,
      pctWhatsapp: porcentaje(semana.por_whatsapp, semana.citas),
    },
    nuevos: { n: semana.pacientes_nuevos, contra: anterior && comparar(semana.pacientes_nuevos, anterior.pacientes_nuevos) },
    dinero: {
      cobrado: centavosDeLaBase(d.dinero.cobrado),
      cobros: d.dinero.cobros,
      porCobrar: centavosDeLaBase(d.dinero.por_cobrar),
    },
    doctores: d.ocupacion.filter((f) => f.tipo === "doctor").map(ocupado).sort(porNombre),
    sillones: d.ocupacion.filter((f) => f.tipo === "sillon").map(ocupado).sort(porNombre),
  };
}

/**
 * Lo que dice a la derecha de las citas: cuántos no llegaron o que todos llegaron. Mientras ninguna esté atendida ni
 * marcada «no llegó» (el lunes temprano, o una semana sin citas), nada: «Todos llegaron» contradecía a la nota de abajo.
 */
export function estadoDeCitas(r: Resumen): string | null {
  if (r.citas.cerradas === 0) return null;
  if (r.citas.noLlego === 0) return "Todos llegaron";
  return `${r.citas.noLlego} ${r.citas.noLlego === 1 ? "no llegó" : "no llegaron"}`;
}

export interface OcupacionGeneral {
  /** lo ocupado dentro del horario: de cada doctor con horario, a lo más su disponible */
  dentro: number;
  disponibles: number;
  /** dentro de lo disponible; null si nadie tuvo horario */
  pct: number | null;
  /** lo que no cabe en el horario: de quien no tuvo, todo; de quien sí, lo que pasa de él (un día cerrado con citas) */
  fuera: number;
}

/**
 * La ocupación de todos los doctores (la revisión de fe): sumar lo ocupado de quien no tuvo horario, o lo que pasa del
 * horario de quien sí, subía el total sobre 100 % y lo contradecía con la lista. La base da minutos por semana, no por
 * día: lo que pasa del disponible es, por lo menos, lo que se atendió fuera de horario.
 */
export function ocupacionGeneral(doctores: readonly Ocupado[]): OcupacionGeneral {
  let dentro = 0;
  let disponibles = 0;
  let fuera = 0;
  for (const d of doctores) {
    const cabe = Math.min(d.ocupados, Math.max(d.disponibles ?? 0, 0));
    dentro += cabe;
    disponibles += Math.max(d.disponibles ?? 0, 0);
    fuera += d.ocupados - cabe;
  }
  return { dentro, disponibles, pct: porcentaje(dentro, disponibles), fuera };
}

/** Debajo del total: de cuánto sale, y lo de fuera de horario aparte, si hubo */
export function textoDeOcupacionGeneral(g: OcupacionGeneral): string {
  if (!g.disponibles) return `Ningún doctor tuvo horario esta semana${g.fuera ? ` · ${horas(g.fuera)} con pacientes fuera de horario` : ""}`;
  return `${horas(g.dentro)} con pacientes de ${horas(g.disponibles)} de consulta${g.fuera ? ` · + ${horas(g.fuera)} fuera de horario` : ""}`;
}

/** El renglón de un doctor o un sillón (sin horario propio: disponibles nulo) */
export function textoDeOcupado(f: Ocupado): string {
  if (f.disponibles === null) return `${horas(f.ocupados)} con pacientes`;
  if (f.disponibles === 0) return f.ocupados ? `${horas(f.ocupados)} con pacientes, fuera de horario` : "Sin horario esta semana";
  return `${f.pct} % · ${horas(f.ocupados)} de ${horas(f.disponibles)}`;
}

/**
 * Qué se ve mientras llega lo pedido: lo nuevo si ya llegó; si no, lo de antes, para que las cifras cuenten de una
 * semana a otra, pero solo si es de la misma sucursal. Con otra, la dueña leería las de todas bajo «…, en Norte» (la
 * revisión de fe).
 */
export function loQueSeVe<T>(listo: T | null, antes: { r: T; sucursal: string | null } | null, sucursal: string | null): T | null {
  return listo ?? (antes && antes.sucursal === sucursal ? antes.r : null);
}

/**
 * Los sillones como se leen: con «Todas» y más de una sucursal, cada uno con la suya («Sillón 1 · Centro»), por
 * sucursal y luego por sillón; si no, Centro y Norte con un «Sillón 1» cada una no se distinguían (31, en la captura).
 */
export function sillonesParaVer(sillones: readonly Ocupado[], sucursales: readonly { id: string; nombre: string }[], elegida: string | null): Ocupado[] {
  if (elegida !== null || sucursales.length < 2) return [...sillones];
  const nombre = new Map(sucursales.map((s) => [s.id, s.nombre]));
  const de = (s: Ocupado) => (s.sucursal ? nombre.get(s.sucursal) : undefined) ?? "";
  return [...sillones]
    .sort((a, b) => de(a).localeCompare(de(b), "es") || porNombre(a, b))
    .map((s) => ({ ...s, nombre: de(s) ? `${s.nombre} · ${de(s)}` : s.nombre }));
}
