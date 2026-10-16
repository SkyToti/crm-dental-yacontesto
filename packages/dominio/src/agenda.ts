/**
 * Las reglas de la agenda que la pantalla sabe antes de preguntarle a la base (subfase 1.4; docs/decisiones/0008).
 *
 * Decide la base: las restricciones de exclusión (doctor, sillón y paciente), privado.en_horario y las reglas por
 * fila. Esto es lo mismo, para avisar antes: el ámbar al arrastrar, lo abierto de cada doctor y qué acciones ofrecer.
 * La regla del horario es la de privado.en_horario, y packages/db/pruebas/agenda.test.ts las compara caso por caso.
 *
 * Todo se calcula en la hora de la sucursal: nunca con el reloj de la computadora (CLAUDE.md, invariante 11).
 */

export type EstadoCita = "agendada" | "en_sillon" | "atendida" | "no_llego" | "cancelada";
/** Las que ocupan su hueco: «no llegó» y «cancelada» lo liberan */
export const ESTADOS_VIVOS: readonly EstadoCita[] = ["agendada", "en_sillon", "atendida"];
export const esViva = (estado: EstadoCita) => ESTADOS_VIVOS.includes(estado);

/** Por dónde choca una cita con otra: el orden es el de la base (revisa primero al doctor, luego el sillón, luego al paciente) */
export type Lado = "doctor" | "sillon" | "paciente";
export const LADOS: readonly Lado[] = ["doctor", "sillon", "paciente"];

/** Lo que necesitan las reglas de una cita: [inicio, fin), como en la base */
export interface CitaParaReglas {
  id: string;
  inicio: Date;
  fin: Date;
  estado: EstadoCita;
  doctor: string;
  sillon: string | null;
  paciente: string;
}

/** [inicio, fin): la que empieza justo cuando termina la otra no se empalma */
export const seEmpalman = (a: { inicio: Date; fin: Date }, b: { inicio: Date; fin: Date }) =>
  a.inicio.getTime() < b.fin.getTime() && b.inicio.getTime() < a.fin.getTime();

const mismoLado = (lado: Lado, a: CitaParaReglas, b: CitaParaReglas) =>
  lado === "doctor" ? a.doctor === b.doctor : lado === "sillon" ? a.sillon !== null && a.sillon === b.sillon : a.paciente === b.paciente;

/**
 * Con qué cita viva chocaría una cita en esta lista, y por qué lado. Busca como la base: primero alguna del mismo
 * doctor, luego del mismo sillón (sin sillón no choca por sillón), luego del mismo paciente; dentro de cada lado, la
 * que empieza antes. La propia cita (mismo id) no cuenta: así se prueba moverla.
 */
export function conQueChoca(cita: CitaParaReglas, citas: readonly CitaParaReglas[]): { cita: CitaParaReglas; por: Lado } | null {
  if (!esViva(cita.estado)) return null;
  const otras = citas
    .filter((c) => c.id !== cita.id && esViva(c.estado) && seEmpalman(c, cita))
    .sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || (a.id < b.id ? -1 : 1));
  for (const por of LADOS) {
    const otra = otras.find((c) => mismoLado(por, c, cita));
    if (otra) return { cita: otra, por };
  }
  return null;
}

/** Las citas vivas que se empalman con otra (para pintarlas en ámbar). En la base no puede haber; en la pantalla, sí */
export function choquesDe(citas: readonly CitaParaReglas[]): Set<string> {
  const ids = new Set<string>();
  const vivas = citas.filter((c) => esViva(c.estado));
  for (let i = 0; i < vivas.length; i++)
    for (let j = i + 1; j < vivas.length; j++) {
      const a = vivas[i]!;
      const b = vivas[j]!;
      if (seEmpalman(a, b) && LADOS.some((l) => mismoLado(l, a, b))) {
        ids.add(a.id);
        ids.add(b.id);
      }
    }
  return ids;
}

// ── El calendario, en fechas locales AAAA-MM-DD (sin reloj de la computadora) ──────────────────────

const comoUtc = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** El día ISO de una fecha local: 1 = lunes … 7 = domingo (como extract(isodow …) de la base) */
export function diaIsoDe(ymd: string): number {
  const d = comoUtc(ymd).getUTCDay();
  return d === 0 ? 7 : d;
}

/** La fecha local n días después (o antes, con n negativo) */
export function masDias(ymd: string, n: number): string {
  const d = comoUtc(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** El lunes de la semana de una fecha local */
export const lunesDe = (ymd: string) => masDias(ymd, 1 - diaIsoDe(ymd));

/** Cuántos días hay de una fecha local a otra */
export const diasEntre = (desde: string, hasta: string) => Math.round((comoUtc(hasta).getTime() - comoUtc(desde).getTime()) / 864e5);

/** Un formateador por zona: crearlo es lo caro, y la agenda pregunta miles de veces */
const formateadores = new Map<string, Intl.DateTimeFormat>();
function formateadorDe(zona: string): Intl.DateTimeFormat {
  let f = formateadores.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zona,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formateadores.set(zona, f);
  }
  return f;
}

/** Las partes de un instante en la hora de la sucursal: su fecha y los milisegundos desde su medianoche */
export function enLaSucursal(instante: Date, zona: string): { fecha: string; ms: number } {
  const p: Record<string, string> = {};
  for (const parte of formateadorDe(zona).formatToParts(instante)) p[parte.type] = parte.value;
  const hora = p.hour === "24" ? 0 : Number(p.hour);
  const ms = ((hora * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000 + instante.getUTCMilliseconds();
  return { fecha: `${p.year}-${p.month}-${p.day}`, ms };
}

/** Los minutos desde la medianoche de la sucursal (10:30 → 630) */
export const minutoLocal = (instante: Date, zona: string) => Math.floor(enLaSucursal(instante, zona).ms / 60_000);

/** «09:00» o «09:00:00» (como llega un time de la base) → minutos desde la medianoche; «24:00» → 1440 */
export function minutosDe(hora: string): number {
  const m = hora.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) throw new Error(`hora sin forma HH:MM: «${hora}»`);
  return Number(m[1]) * 60 + Number(m[2]) + Number(m[3] ?? 0) / 60;
}

/** 630 → «10:30» */
export const horaDe = (minutos: number) => `${Math.floor(minutos / 60)}:${String(Math.round(minutos % 60)).padStart(2, "0")}`;

// ── Lo abierto de cada doctor ──────────────────────────────────────────────────────────────────────

/** Un renglón de horarios_doctor: el día ISO y las horas locales de la sucursal */
export interface Horario {
  doctor: string;
  sucursal: string;
  dia: number;
  abre: string;
  cierra: string;
}

/** Un horario de un día, en minutos locales */
export interface Bloque {
  doctor: string;
  abre: number;
  cierra: number;
}

/** Un renglón de dias_cerrados (F2.1): toda la sucursal (sin doctor: un festivo) o un doctor; fechas locales, incluidas */
export interface DiaCerrado {
  sucursal: string;
  doctor: string | null;
  desde: string;
  hasta: string;
  /** lo que dice la pantalla («Día festivo»); la regla no lo usa */
  motivo?: string | null;
}

/** Un renglón de dias_abiertos (F2.1): un horario de una sola fecha para un doctor, en horas locales de la sucursal */
export interface DiaAbierto {
  sucursal: string;
  doctor: string;
  fecha: string;
  abre: string;
  cierra: string;
  motivo?: string | null;
}

/** Lo de por fecha de las sucursales que se ven */
export interface PorFecha {
  cerrados: readonly DiaCerrado[];
  abiertos: readonly DiaAbierto[];
}

/** Sin nada por fecha: solo el horario de la semana */
export const SIN_FECHAS: PorFecha = { cerrados: [], abiertos: [] };

/** El cierre que le toca a un doctor (o a toda la sucursal) esa fecha local, si hay: el de toda la sucursal primero */
export function cierreDe(porFecha: PorFecha, sucursal: string, fecha: string, doctor?: string): DiaCerrado | null {
  const delDia = porFecha.cerrados.filter((c) => c.sucursal === sucursal && c.desde <= fecha && fecha <= c.hasta);
  return delDia.find((c) => c.doctor === null) ?? (doctor === undefined ? null : (delDia.find((c) => c.doctor === doctor) ?? null));
}

/**
 * Los horarios que valen en una sucursal una fecha local (F2.1), con la regla de privado.en_horario: los de la semana de
 * ese día, menos los de quien cerró esa fecha (o todos, si cerró la sucursal), más las aperturas de esa fecha, que le ganan
 * al cierre. Salen como renglones de horarios_doctor con el día de la semana de la fecha, así que lo demás no cambia.
 */
export function horariosDeLaFecha(horarios: readonly Horario[], porFecha: PorFecha, sucursal: string, fecha: string): Horario[] {
  const dia = diaIsoDe(fecha);
  return [
    ...horarios.filter((h) => h.sucursal === sucursal && h.dia === dia && !cierreDe(porFecha, sucursal, fecha, h.doctor)),
    ...porFecha.abiertos
      .filter((a) => a.sucursal === sucursal && a.fecha === fecha)
      .map((a) => ({ doctor: a.doctor, sucursal, dia, abre: a.abre, cierra: a.cierra })),
  ];
}

/** Los bloques abiertos de una sucursal un día de la semana, por hora de apertura (sin lo de por fecha) */
export function bloquesDelDia(horarios: readonly Horario[], sucursal: string, diaIso: number): Bloque[] {
  return horarios
    .filter((h) => h.sucursal === sucursal && h.dia === diaIso)
    .map((h) => ({ doctor: h.doctor, abre: minutosDe(h.abre), cierra: minutosDe(h.cierra) }))
    .sort((a, b) => a.abre - b.abre || (a.doctor < b.doctor ? -1 : 1));
}

/** Los bloques abiertos de una sucursal una fecha local, con lo de por fecha (F2.1): lo que ofrece la agenda ese día */
export const bloquesDeLaFecha = (horarios: readonly Horario[], porFecha: PorFecha, sucursal: string, fecha: string): Bloque[] =>
  bloquesDelDia(horariosDeLaFecha(horarios, porFecha, sucursal, fecha), sucursal, diaIsoDe(fecha));

/**
 * La misma regla que privado.en_horario: la cita cae entera dentro de un horario del doctor en esa sucursal, el día en que
 * empieza, todo en la hora de la sucursal; desde F2.1, con los días cerrados y abiertos de esa fecha (horariosDeLaFecha).
 * Puede terminar justo al cerrar; si pasa de medianoche, no cabe (cuenta como el día siguiente).
 */
export function enHorario(
  horarios: readonly Horario[],
  doctor: string,
  sucursal: string,
  inicio: Date,
  fin: Date,
  zona: string,
  porFecha: PorFecha,
): boolean {
  const desde = enLaSucursal(inicio, zona);
  const hasta = enLaSucursal(fin, zona);
  const desdeMin = desde.ms / 60_000;
  const hastaMin = hasta.ms / 60_000 + diasEntre(desde.fecha, hasta.fecha) * 1440;
  return horariosDeLaFecha(horarios, porFecha, sucursal, desde.fecha).some(
    (h) => h.doctor === doctor && desdeMin >= minutosDe(h.abre) && hastaMin <= minutosDe(h.cierra),
  );
}

/** Los doctores que atienden en una sucursal todo el tramo [desde, hasta) de ese día (minutos locales) */
export function abiertosEn(bloques: readonly Bloque[], desde: number, hasta: number): string[] {
  return [...new Set(bloques.filter((b) => desde >= b.abre && hasta <= b.cierra).map((b) => b.doctor))];
}

/** ¿Alguien atiende a ese minuto? (para pintar lo abierto del carril) */
export const abiertoA = (bloques: readonly Bloque[], minuto: number) => bloques.some((b) => minuto >= b.abre && minuto < b.cierra);

/**
 * El tramo del día que se dibuja, en horas enteras: del primer horario que abre al último que cierra, ampliado para
 * que quepan las citas que haya fuera de horario. Sin horarios ni citas, de 8 a 20.
 */
export function tramoDelDia(bloques: readonly Bloque[], citas: readonly { desde: number; hasta: number }[]): { desde: number; hasta: number } {
  const desdes = [...bloques.map((b) => b.abre), ...citas.map((c) => c.desde)];
  const hastas = [...bloques.map((b) => b.cierra), ...citas.map((c) => c.hasta)];
  if (desdes.length === 0) return { desde: 8 * 60, hasta: 20 * 60 };
  const desde = Math.floor(Math.min(...desdes) / 60) * 60;
  const hasta = Math.min(24 * 60, Math.ceil(Math.max(...hastas) / 60) * 60);
  return { desde, hasta: Math.max(hasta, desde + 60) };
}

// ── Qué pedirle a la base ──────────────────────────────────────────────────────────────────────────

/** Ninguna cita dura más de 12 h (lo dice su restricción en la base) */
export const DURACION_MAXIMA_MS = 12 * 3600_000;

/**
 * Para pedir las citas de varios días por «inicio» (la columna con índice): las que empiezan desde 12 h antes de la
 * medianoche del primer día hasta la medianoche que sigue al último. `instanteLocal` convierte una hora local a instante.
 */
export function ventanaDeDias(
  desdeYmd: string,
  dias: number,
  instanteLocal: (fechaHora: string, zona: string) => Date,
  zona: string,
): { desde: Date; hasta: Date; primerDia: Date; finDelUltimo: Date } {
  const primerDia = instanteLocal(`${desdeYmd}T00:00:00`, zona);
  const finDelUltimo = instanteLocal(`${masDias(desdeYmd, dias)}T00:00:00`, zona);
  return { desde: new Date(primerDia.getTime() - DURACION_MAXIMA_MS), hasta: finDelUltimo, primerDia, finDelUltimo };
}

// ── Qué se puede hacer con una cita ────────────────────────────────────────────────────────────────

export type Cuando = "pasado" | "hoy" | "futuro";

/** El día de la cita contra el de hoy, los dos en la hora de la sucursal */
export const cuandoEs = (diaDeLaCita: string, hoy: string): Cuando => (diaDeLaCita === hoy ? "hoy" : diaDeLaCita < hoy ? "pasado" : "futuro");

/**
 * Los cambios de estado que se ofrecen. La base deja al personal cualquiera (así se corrige y se deshace); la pantalla
 * ofrece solo los que tienen sentido: lo de la consulta, el día de la cita o después; cancelar, solo lo que no ha pasado.
 */
export function cambiosDeEstado(estado: EstadoCita, cuando: Cuando): EstadoCita[] {
  const yaToca = cuando !== "futuro";
  switch (estado) {
    case "agendada":
      return yaToca ? ["en_sillon", "atendida", "no_llego", "cancelada"] : ["cancelada"];
    case "en_sillon":
      return ["atendida", "agendada"];
    case "atendida":
      return ["en_sillon"];
    case "no_llego":
    case "cancelada":
      return ["agendada"];
  }
}

// ── El mes ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Qué tanto se llena un día: por sillón, los minutos de citas vivas sobre los minutos que atiende la sucursal ese día
 * (la unión de sus horarios). Las citas sin sillón no cuentan en ningún sillón. De 0 a 1.
 */
export function ocupacion(
  citas: readonly { sillon: string | null; desde: number; hasta: number; estado: EstadoCita }[],
  sillones: readonly string[],
  bloques: readonly Bloque[],
): number[] {
  const abierto = minutosAbiertos(bloques);
  return sillones.map((s) => {
    if (abierto === 0) return 0;
    const usados = citas.filter((c) => c.sillon === s && esViva(c.estado)).reduce((n, c) => n + (c.hasta - c.desde), 0);
    return Math.min(1, usados / abierto);
  });
}

/** Los minutos que atiende alguien, sin contar dos veces lo que se enciman los horarios de dos doctores */
export function minutosAbiertos(bloques: readonly Bloque[]): number {
  const orden = [...bloques].sort((a, b) => a.abre - b.abre);
  let total = 0;
  let hasta = -Infinity;
  for (const b of orden) {
    if (b.cierra <= hasta) continue;
    total += b.cierra - Math.max(b.abre, hasta);
    hasta = b.cierra;
  }
  return total;
}
