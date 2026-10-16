/**
 * Lo que la recepcionista de WhatsApp necesita saber de la agenda (subfase 1.5; docs/decisiones/0009): lo abierto de una
 * sucursal un día, lo libre de cada doctor y a qué doctor le toca una cita. Puro: lo usan las funciones de Vercel con lo
 * que la base le deja ver al asistente (horarios, días cerrados y abiertos, doctores y citas de su sucursal, sin
 * pacientes). Desde F2.1, todo con lo de por fecha: un día cerrado no se ofrece, y una apertura sí.
 *
 * Por qué lo libre va por doctor y no junto: si una doctora está libre de 9 a 10 y otro de 9:30 a 11, juntos se ve
 * libre de 9 a 11, pero una cita de 90 min a las 9 no cabe con ninguno. El bot calcula las horas de inicio doctor por
 * doctor, y así no ofrece una hora que la base va a rechazar.
 */
import { z } from "zod";
import { bloquesDeLaFecha, enHorario, enLaSucursal, masDias, type Horario, type PorFecha } from "./agenda";
import { telefonoMx } from "./pacientes";
import { instanteLocal, traeZonaHoraria } from "./tiempo";

/** [desde, hasta) en minutos desde la medianoche de la sucursal */
export interface Tramo {
  desde: number;
  hasta: number;
}

/** Una cita viva (agendada, en sillón o atendida) que ocupa a su doctor */
export interface CitaOcupada {
  id: string;
  doctor: string;
  inicio: Date;
  fin: Date;
}

/** Junta lo encimado o pegado y lo ordena; los tramos vacíos se van */
export function juntar(tramos: readonly Tramo[]): Tramo[] {
  const juntos: Tramo[] = [];
  for (const t of [...tramos].filter((x) => x.hasta > x.desde).sort((a, b) => a.desde - b.desde || a.hasta - b.hasta)) {
    const ultimo = juntos[juntos.length - 1];
    if (ultimo && t.desde <= ultimo.hasta) ultimo.hasta = Math.max(ultimo.hasta, t.hasta);
    else juntos.push({ ...t });
  }
  return juntos;
}

/** Lo de `a` que no está en `b` */
export function restar(a: readonly Tramo[], b: readonly Tramo[]): Tramo[] {
  const quitar = juntar(b);
  const quedan: Tramo[] = [];
  for (const t of juntar(a)) {
    let cursor = t.desde;
    for (const q of quitar) {
      if (q.hasta <= cursor || q.desde >= t.hasta) continue;
      if (q.desde > cursor) quedan.push({ desde: cursor, hasta: q.desde });
      cursor = Math.max(cursor, q.hasta);
    }
    if (cursor < t.hasta) quedan.push({ desde: cursor, hasta: t.hasta });
  }
  return quedan;
}

/** La parte de [inicio, fin) que cae en ese día local, en minutos; lo de antes o después se corta en 0 y 1440 */
export function tramoEnElDia(inicio: Date, fin: Date, fecha: string, zona: string): Tramo | null {
  const a = enLaSucursal(inicio, zona);
  const b = enLaSucursal(fin, zona);
  if (a.fecha > fecha || b.fecha < fecha) return null;
  const desde = a.fecha < fecha ? 0 : a.ms / 60_000;
  const hasta = b.fecha > fecha ? 1440 : b.ms / 60_000;
  return hasta > desde ? { desde, hasta } : null;
}

/** El instante de un minuto del día de la sucursal; 1440 es la medianoche siguiente */
export function aInstante(fecha: string, minuto: number, zona: string): Date {
  const dia = minuto >= 1440 ? masDias(fecha, Math.floor(minuto / 1440)) : fecha;
  const m = minuto % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, "0");
  const mm = String(Math.floor(m % 60)).padStart(2, "0");
  return instanteLocal(`${dia}T${hh}:${mm}:00`, zona);
}

export interface DiaDelAsistente {
  /** La unión de los horarios de los doctores activos de la sucursal ese día */
  abierto: Tramo[];
  /** Cada doctor activo con horario ese día, por la hora en que abre: lo suyo libre y cuántas citas tiene */
  doctores: { doctor: string; libres: Tramo[]; citas: number }[];
}

/** Lo abierto de la sucursal un día y lo libre de cada doctor (sus horarios menos sus citas vivas) */
export function diaDelAsistente(a: {
  fecha: string;
  zona: string;
  sucursal: string;
  horarios: readonly Horario[];
  /** los días cerrados y abiertos de la sucursal (F2.1) */
  porFecha: PorFecha;
  /** los ids de los doctores activos */
  doctores: readonly string[];
  citas: readonly CitaOcupada[];
}): DiaDelAsistente {
  const activos = new Set(a.doctores);
  const bloques = bloquesDeLaFecha(a.horarios, a.porFecha, a.sucursal, a.fecha).filter((b) => activos.has(b.doctor));
  const orden = [...new Set(bloques.map((b) => b.doctor))];
  return {
    abierto: juntar(bloques.map((b) => ({ desde: b.abre, hasta: b.cierra }))),
    doctores: orden.map((doctor) => {
      const ocupado = a.citas
        .filter((c) => c.doctor === doctor)
        .map((c) => tramoEnElDia(c.inicio, c.fin, a.fecha, a.zona))
        .filter((x): x is Tramo => x !== null);
      return {
        doctor,
        libres: restar(
          bloques.filter((b) => b.doctor === doctor).map((b) => ({ desde: b.abre, hasta: b.cierra })),
          ocupado,
        ),
        citas: ocupado.length,
      };
    }),
  };
}

const porNombre = new Intl.Collator("es", { sensitivity: "base" });

/**
 * A qué doctores les toca una cita de [inicio, fin): los activos que atienden ahí la cita completa (la misma regla que
 * privado.en_horario) y no tienen otra cita viva encima. Primero el `preferido` (al mover: el doctor que ya tenía), luego
 * el que tiene menos citas ese día, luego por nombre. `excepto` es la cita que se mueve: no se estorba a sí misma.
 * `conHorario` dice si alguien atiende ahí a esa hora, aunque esté ocupado: sin nadie, es «fuera de horario».
 */
export function candidatos(a: {
  inicio: Date;
  fin: Date;
  zona: string;
  sucursal: string;
  horarios: readonly Horario[];
  porFecha: PorFecha;
  doctores: readonly { id: string; nombre: string }[];
  citas: readonly CitaOcupada[];
  excepto?: string;
  preferido?: string;
}): { conHorario: boolean; libres: string[] } {
  const fecha = enLaSucursal(a.inicio, a.zona).fecha;
  const conHorario = a.doctores.filter((d) => enHorario(a.horarios, d.id, a.sucursal, a.inicio, a.fin, a.zona, a.porFecha));
  const otras = a.citas.filter((c) => c.id !== a.excepto);
  const ocupado = (doctor: string) => otras.some((c) => c.doctor === doctor && c.inicio < a.fin && a.inicio < c.fin);
  const delDia = (doctor: string) => otras.filter((c) => c.doctor === doctor && enLaSucursal(c.inicio, a.zona).fecha === fecha).length;
  const libres = conHorario
    .filter((d) => !ocupado(d.id))
    .sort(
      (x, y) =>
        Number(y.id === a.preferido) - Number(x.id === a.preferido) ||
        delDia(x.id) - delDia(y.id) ||
        porNombre.compare(x.nombre, y.nombre) ||
        (x.id < y.id ? -1 : 1),
    )
    .map((d) => d.id);
  return { conHorario: conHorario.length > 0, libres };
}

/**
 * El primer día después de `despues` (hasta `dias` días) en que algún doctor activo atiende en la sucursal, con lo de por
 * fecha (F2.1: se salta un día cerrado y encuentra una apertura), y los días que se saltó; null si en ese tramo nadie
 * atiende ahí: no se inventa un día.
 */
export function siguienteDiaConHorario(a: {
  despues: string;
  dias: number;
  sucursal: string;
  horarios: readonly Horario[];
  porFecha: PorFecha;
  doctores: readonly string[];
}): { fecha: string; saltados: string[] } | null {
  const activos = new Set(a.doctores);
  const saltados: string[] = [];
  for (let i = 1; i <= a.dias; i++) {
    const fecha = masDias(a.despues, i);
    if (bloquesDeLaFecha(a.horarios, a.porFecha, a.sucursal, fecha).some((b) => activos.has(b.doctor))) return { fecha, saltados };
    saltados.push(fecha);
  }
  return null;
}

// ── Lo que llega a la puerta (/api/asistente/v1/): lo valida la función de Vercel ─────────────────

const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "una fecha AAAA-MM-DD")
  .refine((f) => {
    const d = new Date(`${f}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(f);
  }, "una fecha que exista");
const instante = z
  .string()
  .refine((t) => traeZonaHoraria(t) && !Number.isNaN(new Date(t).getTime()), "una hora ISO con su zona (Z o ±hh:mm)");
const telefono = z.string().min(1).max(40);
// z.guid y no z.uuid, como en accesos: el formato basta, y el tipo uuid de la base valida lo demás
const cita = z.guid();
const duracion = z.number().int().min(5).max(720);

/** Lo que recibe cada operación del contrato v1 */
export const ESQUEMAS_DEL_ASISTENTE = {
  ocupados: z.object({ fecha }),
  "siguiente-dia": z.object({ despues: fecha, dias: z.number().int().min(1).max(60).default(30) }),
  crear: z.object({
    telefono,
    nombre: z.string().trim().min(1).max(120),
    servicio: z.string().trim().min(1).max(120),
    inicio: instante,
    duracion_min: duracion,
  }),
  buscar: z.object({ telefono }),
  // Con `servicio`, además cambia el servicio (el paciente pidió otro: el bot ya mandó su duración)
  mover: z.object({
    telefono,
    cita,
    version: z.number().int().optional(),
    inicio: instante,
    duracion_min: duracion,
    servicio: z.string().trim().min(1).max(120).optional(),
  }),
  cancelar: z.object({ telefono, cita, version: z.number().int().optional() }),
};
export type OperacionDelAsistente = keyof typeof ESQUEMAS_DEL_ASISTENTE;
export const OPERACIONES_DEL_ASISTENTE = Object.keys(ESQUEMAS_DEL_ASISTENTE) as OperacionDelAsistente[];

/**
 * El teléfono de WhatsApp en E.164: los de México con su regla (+52 y 10 dígitos, sin el 1 de antes: WhatsApp manda
 * «5217771234567»); los de otro país, + y sus dígitos, que WhatsApp siempre manda con su código de país.
 */
export function telefonoDeWhatsapp(texto: string): string | null {
  const mx = telefonoMx(texto);
  if (mx) return mx;
  const digitos = texto.trim().replace(/^\+/, "");
  return /^[1-9]\d{7,14}$/.test(digitos) ? `+${digitos}` : null;
}
