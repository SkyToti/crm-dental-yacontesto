/**
 * Los rangos de tiempo de las citas (tstzrange) entre la base y la pantalla. La API los manda como texto,
 * «["2026-10-12 16:00:00+00","2026-10-12 17:00:00+00")», y la fecha se lee siempre con su zona: nunca se
 * adivina con el reloj de la computadora (CLAUDE.md, invariante 11).
 */
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";

// «2026-10-12 16:00:00+00», «2026-10-12 10:00:00.5-06» o ISO con «T» y «+05:30»
const INSTANTE = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}(?::?\d{2})?)$/;

export function instante(texto: string): Date | null {
  const m = texto.match(INSTANTE);
  if (!m) return null;
  const zona = m[3] === "Z" ? "Z" : m[3]!.length === 3 ? `${m[3]}:00` : m[3]!.replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
  const d = new Date(`${m[1]}T${m[2]}${zona}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function rangoDe(texto: unknown): { inicio: Date; fin: Date } | null {
  if (typeof texto !== "string") return null;
  const m = texto.match(/^[[(]"?([^",]+)"?,"?([^",)\]]+)"?[)\]]$/);
  if (!m) return null;
  const inicio = instante(m[1]!);
  const fin = instante(m[2]!);
  return inicio && fin ? { inicio, fin } : null;
}

/** El día de hoy en la zona de la sucursal, de medianoche a medianoche, como rango para filtrar citas */
export function diaDeHoy(ahora: Date, zona: string): string {
  const hoy = fechaLocalYMD(ahora, zona);
  const manana = new Date(`${hoy}T00:00:00Z`);
  manana.setUTCDate(manana.getUTCDate() + 1);
  const desde = instanteLocal(`${hoy}T00:00:00`, zona);
  const hasta = instanteLocal(`${manana.toISOString().slice(0, 10)}T00:00:00`, zona);
  return `[${desde.toISOString()},${hasta.toISOString()})`;
}
