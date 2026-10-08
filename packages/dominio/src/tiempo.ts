/**
 * Fechas en la zona horaria de cada sucursal.
 *
 * Copiado del bot (`recepcionista-ia-whatsapp/src/tiempo.ts`, probado con pacientes reales) con un cambio:
 * allá la zona es una sola por proceso, porque cada instancia es una clínica; aquí cada sucursal tiene la
 * suya, así que la zona entra como parámetro. Los algoritmos son los mismos.
 *
 * Por qué existe: `new Date("2026-07-28T10:30:00")` usa el reloj de quien corre el código. En la nube eso
 * es UTC, y México tiene tres husos: la conversión se hace siempre contra la zona de la sucursal.
 */

export const ZONA_POR_DEFECTO = "America/Mexico_City";

/** ¿Es una zona IANA que este motor entiende? */
export function esZonaValida(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false; // Intl lanza RangeError con una zona desconocida
  }
}

/**
 * La zona de una sucursal, limpia. Vacía o ausente cae al centro de México; una que no existe truena aquí,
 * al configurarla, y no después en cada cita (la lección del defecto 12 del bot).
 */
export function zonaDeSucursal(tz?: string | null): string {
  const limpia = tz?.trim();
  if (!limpia) return ZONA_POR_DEFECTO;
  if (!esZonaValida(limpia)) {
    throw new Error(
      `La zona horaria "${limpia}" no existe. Usa una zona IANA: America/Mexico_City (centro), ` +
        `America/Cancun (Quintana Roo) o America/Tijuana (frontera norte).`,
    );
  }
  return limpia;
}

/** Un formateador por zona (con y sin segundos): crearlo es lo caro, y la agenda convierte horas a cada rato (1.4) */
const formateadores = new Map<string, Intl.DateTimeFormat>();

function partes(instante: Date, zona: string, conSegundos: boolean): Record<string, string> {
  const clave = `${zona}|${conSegundos}`;
  let dtf = formateadores.get(clave);
  if (!dtf) {
    dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: zona,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      ...(conSegundos ? { second: "2-digit" as const } : {}),
    });
    formateadores.set(clave, dtf);
  }
  const p: Record<string, string> = {};
  for (const parte of dtf.formatToParts(instante)) p[parte.type] = parte.value;
  if (p.hour === "24") p.hour = "00"; // medianoche puede venir como "24"
  return p;
}

/** Minutos entre la zona y UTC para ese instante (centro de México: -360) */
function offsetMinutos(instante: Date, zona: string): number {
  const p = partes(instante, zona, true);
  const comoUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return (comoUtc - instante.getTime()) / 60_000;
}

/**
 * Día de la semana (0 = domingo … 6 = sábado) y minutos desde medianoche de un instante, VISTOS en la zona
 * de la sucursal: si una cita cae en domingo o fuera de horario depende de la sucursal, no del servidor.
 */
export function partesEnZona(instante: Date, zona: string): { diaSemana: number; minutosDelDia: number } {
  const p = partes(instante, zona, false);
  const diaSemana = new Date(Date.UTC(+p.year!, +p.month! - 1, +p.day!)).getUTCDay();
  return { diaSemana, minutosDelDia: +p.hour! * 60 + +p.minute! };
}

/** ¿La cadena ya trae zona («Z» o ±hh:mm al final)? Si la trae, se respeta tal cual. */
export function traeZonaHoraria(fechaHora: string): boolean {
  return /(Z|[+-]\d{2}:\d{2})$/.test(fechaHora);
}

/**
 * Convierte una fecha y hora LOCAL de la sucursal ("2026-07-28T10:30:00") al instante real que le
 * corresponde. Si la cadena ya trae zona (Z o +hh:mm), se respeta. Una fecha basura da Invalid Date.
 */
export function instanteLocal(fechaHora: string, zona: string): Date {
  if (traeZonaHoraria(fechaHora)) return new Date(fechaHora);

  const tentativo = new Date(`${fechaHora}Z`); // primero se lee como si fuera UTC
  if (Number.isNaN(tentativo.getTime())) return tentativo;

  const off = offsetMinutos(tentativo, zona);
  const instante = new Date(tentativo.getTime() - off * 60_000);

  // Segunda pasada: junto a un cambio de horario de verano el offset puede variar
  const off2 = offsetMinutos(instante, zona);
  return off2 === off ? instante : new Date(tentativo.getTime() - off2 * 60_000);
}

/** "2026-09-04": la fecha de un instante VISTA en la zona de la sucursal (sin que el servidor corra el día) */
export function fechaLocalYMD(instante: Date, zona: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    instante,
  );
}

/** "martes, 28 de julio, 10:30 a.m." en la zona de la sucursal */
export function fechaLegible(fecha: Date | string, zona: string): string {
  const d = typeof fecha === "string" ? instanteLocal(fecha, zona) : fecha;
  return d.toLocaleString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zona,
  });
}

/** "miércoles, 7 de octubre": el día, sin la hora, en la zona de la sucursal */
export function diaLegible(instante: Date, zona: string): string {
  return instante.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: zona });
}

/** "10:30 a.m." en la zona de la sucursal */
export function horaLegible(fecha: Date | string, zona: string): string {
  const d = typeof fecha === "string" ? instanteLocal(fecha, zona) : fecha;
  if (Number.isNaN(d.getTime())) return String(fecha);
  return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", timeZone: zona });
}
