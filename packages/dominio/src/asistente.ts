/**
 * Lo que la recepcionista de WhatsApp necesita saber de la agenda (subfase 1.5; docs/decisiones/0009): lo abierto de una
 * sucursal un día, lo libre de cada doctor y a qué doctor le toca una cita. Puro: lo usan las funciones de Vercel con lo
 * que la base le deja ver al asistente (horarios, días cerrados y abiertos, doctores y citas de su sucursal, sin
 * pacientes). Desde F2.1, todo con lo de por fecha: un día cerrado no se ofrece, y una apertura sí.
 *
 * Por qué lo libre va por doctor y no junto: si una doctora está libre de 9 a 10 y otro de 9:30 a 11, juntos se ve
 * libre de 9 a 11, pero una cita de 90 min a las 9 no cabe con ninguno. El bot calcula las horas de inicio doctor por
 * doctor, y así no ofrece una hora que la base va a rechazar.
 *
 * Desde F2.2, también lo que la recepcionista le dice al paciente de la clínica (docs/decisiones/0015): el horario de la
 * sucursal en la semana y los días de una ventana en que no es ese, con la misma regla que lo abierto de un día. Sin
 * motivos de cierre ni nombres: solo fechas y horas.
 */
import { z } from "zod";
// Con su extensión, como plantilla.ts: desde F2.2 la prueba de punta a punta (Node, sin empaquetar) usa este módulo
import { bloquesDeLaFecha, bloquesDelDia, diaIsoDe, enHorario, enLaSucursal, masDias, type Bloque, type Horario, type PorFecha } from "./agenda.ts";
import { telefonoMx } from "./pacientes.ts";
import { instanteLocal, traeZonaHoraria } from "./tiempo.ts";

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

// ── Lo que la recepcionista dice de la clínica (F2.2) ────────────────────────────────────────────────

/** Lo abierto de unos bloques, solo con los doctores activos: la misma cuenta que `abierto` en diaDelAsistente */
const abiertoDe = (bloques: readonly Bloque[], activos: ReadonlySet<string>): Tramo[] =>
  juntar(bloques.filter((b) => activos.has(b.doctor)).map((b) => ({ desde: b.abre, hasta: b.cierra })));

const mismosTramos = (a: readonly Tramo[], b: readonly Tramo[]) => a.length === b.length && a.every((t, i) => t.desde === b[i]!.desde && t.hasta === b[i]!.hasta);

/**
 * El horario de la sucursal en la semana: lo abierto cada día (1 = lunes … 7 = domingo), la unión de los turnos de sus
 * doctores activos, sin lo de por fecha. Un turno partido son dos tramos; un día en que nadie atiende ahí, ninguno.
 */
export function semanaDeLaSucursal(a: { sucursal: string; horarios: readonly Horario[]; doctores: readonly string[] }): { dia: number; abierto: Tramo[] }[] {
  const activos = new Set(a.doctores);
  return [1, 2, 3, 4, 5, 6, 7].map((dia) => ({ dia, abierto: abiertoDe(bloquesDelDia(a.horarios, a.sucursal, dia), activos) }));
}

/**
 * Los días de [desde, desde + dias) en que lo abierto de la sucursal no es el de su semana (F2.1: un cierre o una
 * apertura que lo cambia), con lo que sí está abierto (ninguno = cerrado). Las vacaciones de un doctor que otro cubre no
 * cambian lo abierto, así que no salen. La regla es la de `ocupados` (bloquesDeLaFecha).
 */
export function fechasDistintas(a: {
  sucursal: string;
  horarios: readonly Horario[];
  porFecha: PorFecha;
  doctores: readonly string[];
  desde: string;
  dias: number;
}): { fecha: string; abierto: Tramo[] }[] {
  const activos = new Set(a.doctores);
  const semana = semanaDeLaSucursal(a);
  const distintas: { fecha: string; abierto: Tramo[] }[] = [];
  for (let i = 0; i < a.dias; i++) {
    const fecha = masDias(a.desde, i);
    const abierto = abiertoDe(bloquesDeLaFecha(a.horarios, a.porFecha, a.sucursal, fecha), activos);
    if (!mismosTramos(abierto, semana[diaIsoDe(fecha) - 1]!.abierto)) distintas.push({ fecha, abierto });
  }
  return distintas;
}

/** Un minuto del día como lo dice el contrato: «09:00», y «24:00» para un turno que cierra a medianoche */
export function horaDelContrato(minuto: number): string {
  const m = Math.floor(minuto);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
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
  // F2.2: el catálogo y el horario, con los días distintos de [desde, desde + dias): el bot pide los de su tabla de días
  clinica: z.object({ desde: fecha, dias: z.number().int().min(1).max(60).default(30) }),
  // F2.3 (docs/decisiones/0016): las citas de mañana para el recordatorio. No pide nada: cuál es mañana lo decide la base,
  // en la hora de la sucursal, y así no hay forma de pedir los teléfonos de otro día
  "por-recordar": z.object({}),
  // Aparta el recordatorio de una cita antes de mandarlo (solo un corrido gana) o lo suelta si Meta dijo que no
  recordatorio: z.object({ cita, version: z.number().int(), accion: z.enum(["apartar", "soltar"]) }),
  // Lo que contestó el paciente (el «sí» o el «no puedo» del recordatorio): solo citas de ese teléfono, como cancelar
  confirmar: z.object({ telefono, cita, version: z.number().int().optional(), respuesta: z.enum(["confirmada", "no_puede"]) }),
};
export type OperacionDelAsistente = keyof typeof ESQUEMAS_DEL_ASISTENTE;
export const OPERACIONES_DEL_ASISTENTE = Object.keys(ESQUEMAS_DEL_ASISTENTE) as OperacionDelAsistente[];

// ── Lo que contesta la puerta (F2.2): estrictos, para que no se cuele nada de más (un motivo, un paciente) ──

const hora = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/, "una hora HH:MM (24:00 es la medianoche del cierre)");
const abiertoEnHoras = z.array(z.strictObject({ abre: hora, cierra: hora }));

/** clinica: el catálogo con el precio exacto (texto: es numeric y no se redondea), la semana completa y los días distintos */
export const RESPUESTA_CLINICA = z.strictObject({
  zona: z.string().min(1),
  servicios: z.array(
    z.strictObject({
      nombre: z.string().min(1),
      duracion_min: duracion,
      precio: z.string().regex(/^\d+(?:\.\d{1,2})?$/, "pesos con punto decimal, como «650.00»"),
    }),
  ),
  semana: z.array(z.strictObject({ dia: z.number().int().min(1).max(7), abierto: abiertoEnHoras })).length(7),
  fechas: z.array(z.strictObject({ fecha, abierto: abiertoEnHoras })),
});
export type RespuestaClinica = z.infer<typeof RESPUESTA_CLINICA>;

/** Una cita como la contestan crear, mover y buscar: desde F2.2 con el nombre del doctor (null si no se sabe) */
export const CITA_DEL_ASISTENTE = z.strictObject({
  id: z.guid(),
  version: z.number().int(),
  inicio: instante,
  fin: instante,
  servicio: z.string().nullable(),
  doctor: z.string().nullable(),
});
export type CitaDelAsistente = z.infer<typeof CITA_DEL_ASISTENTE>;

// ── F2.3: los recordatorios y la confirmación (docs/decisiones/0016) ────────────────────────────────

/** Lo que contestó el paciente de su cita (o recepción por él), o null si nada todavía */
const confirmacion = z.enum(["confirmada", "no_puede"]).nullable();

/** La cita de buscar: la de F2.2, y además lo que contestó el paciente y cuándo salió su recordatorio (o null) */
export const CITA_BUSCADA = z.strictObject({ ...CITA_DEL_ASISTENTE.shape, confirmacion, recordatorio: instante.nullable() });
export type CitaBuscada = z.infer<typeof CITA_BUSCADA>;

/**
 * por-recordar: las citas de mañana (la `fecha`, en la hora de la sucursal) con lo único que la frontera del asistente
 * creció: el teléfono en E.164 y el PRIMER nombre del paciente (una sola palabra). Nada más de él.
 */
export const RESPUESTA_POR_RECORDAR = z.strictObject({
  fecha,
  zona: z.string().min(1),
  citas: z.array(
    z.strictObject({
      id: z.guid(),
      version: z.number().int(),
      inicio: instante,
      fin: instante,
      telefono: z.string().regex(/^\+[1-9]\d{1,14}$/, "el teléfono en E.164"),
      nombre: z.string().regex(/^\S+$/, "solo el primer nombre"),
    }),
  ),
});
export type RespuestaPorRecordar = z.infer<typeof RESPUESTA_POR_RECORDAR>;

/** recordatorio: «listo» (es de quien lo apartó, o quedó suelto), «ya» (otro corrido lo apartó), «cambio» o «no_se_puede» */
export const RESPUESTA_RECORDATORIO = z.strictObject({ resultado: z.enum(["listo", "ya", "cambio", "no_se_puede"]) });

/** confirmar: «listo», «cambio» (la movieron: el paciente confirmó otra hora) o «no_se_puede» (ya empezó o se canceló) */
export const RESPUESTA_CONFIRMAR = z.strictObject({ resultado: z.enum(["listo", "cambio", "no_se_puede"]) });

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
