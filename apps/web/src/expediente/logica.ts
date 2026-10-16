/**
 * Lo que la pantalla del expediente calcula sin React (subfase 1.6): el orden de las notas con sus adendas, cómo se
 * dice quién la cerró y cuándo, y las fechas en la hora de la sucursal. Se prueba en expediente.test.ts.
 */
import type { NotaLeida } from "./datos";

/**
 * El lugar que propone un consentimiento nuevo (9.6.9.9 de la NOM-013): la sucursal y, si el dueño ya lo puso en «Clínica»,
 * su domicilio (F2.1, lo abierto de 0010). Quien lo llena lo puede cambiar
 */
export function lugarDelConsentimiento(sucursal: { nombre: string; domicilio?: string | null }): string {
  return sucursal.domicilio ? `${sucursal.nombre}, ${sucursal.domicilio}` : sucursal.nombre;
}

/** «8 oct 2026, 20:41», en la hora de la sucursal */
export function fechaHora(iso: string, zona: string): string {
  return new Date(iso)
    .toLocaleString("es-MX", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zona })
    .replaceAll(".", "");
}

/** «8 oct 2026», en la hora de la sucursal */
export function fecha(iso: string, zona: string): string {
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: zona }).replaceAll(".", "");
}

/** «2026-10-08» → «8 oct 2026»: un día sin hora, tal cual */
export function diaSinHora(ymd: string): string {
  const [a, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d} ${MES[m - 1]} ${a}`;
}

/** «Dra. Elena Ruiz · céd. 0000001»; si no se conoce la ficha, «Doctor» */
export function nombreDeDoctor(doctores: ReadonlyMap<string, { nombre: string; cedula: string | null }>, id: string): string {
  const d = doctores.get(id);
  if (!d) return "Doctor";
  return d.cedula ? `${d.nombre} · céd. ${d.cedula}` : d.nombre;
}

/**
 * Las notas como se leen en el expediente: de la más reciente a la más vieja, y debajo de cada una sus adendas, en el
 * orden en que se escribieron. Una adenda cuya nota no se ve (no debería pasar) va sola, en su fecha.
 */
export function enOrden(notas: readonly NotaLeida[]): { nota: NotaLeida; adendas: NotaLeida[] }[] {
  const ids = new Set(notas.map((n) => n.id));
  const raiz = notas.filter((n) => !n.adenda_de || !ids.has(n.adenda_de));
  const despues = (a: NotaLeida, b: NotaLeida) => a.creada_en.localeCompare(b.creada_en) || a.id.localeCompare(b.id);
  return [...raiz]
    .sort((a, b) => despues(b, a))
    .map((nota) => ({ nota, adendas: notas.filter((n) => n.adenda_de === nota.id).sort(despues) }));
}

/**
 * Las firmas de un documento como en el papel (el modelo del apéndice B de la NOM-013): primero el paciente o su
 * representante, después los testigos. La base las da por hora y por id, y las de un consentimiento se guardan en la
 * misma transacción, con la misma hora: su orden lo decidía el id, que es al azar. Entre iguales queda el de la base.
 */
export function firmasEnOrden<T extends { quien: string }>(firmas: readonly T[]): T[] {
  const lugar = (quien: string) => (quien === "testigo" ? 1 : 0);
  return [...firmas].sort((a, b) => lugar(a.quien) - lugar(b.quien));
}

/** Lo que se lee de una nota en su renglón: su actividad, o el principio de su evolución */
export function resumenDeNota(nota: Pick<NotaLeida, "texto" | "datos">): string {
  const actividad = nota.datos.actividad?.trim();
  if (actividad) return actividad;
  const texto = nota.texto.trim().split("\n")[0] ?? "";
  return texto.length > 90 ? `${texto.slice(0, 89)}…` : texto;
}
