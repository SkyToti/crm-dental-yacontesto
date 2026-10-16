/**
 * Lo que el dueño cambia de su clínica en «Clínica» (F2.1; docs/decisiones/0014): las sucursales, los turnos de cada doctor,
 * los días cerrados y abiertos por fecha, los servicios, los sillones y el enlace del aviso de privacidad. Cada formulario se
 * revisa aquí con las mismas reglas que la plantilla de Excel (@crm/dominio/plantilla) y que la base, y dice todo lo que
 * falta de un jalón, por campo. Decide la base: esto avisa antes.
 */
import { z } from "zod";
import { avisoDePrivacidadValido, duracionDe, horaDe, precioDe } from "./plantilla";

/** Las zonas horarias de México, con su nombre de todos los días (las mismas que entiende la plantilla) */
export const ZONAS: readonly { zona: string; nombre: string }[] = [
  { zona: "America/Mexico_City", nombre: "Centro (la de Ciudad de México)" },
  { zona: "America/Cancun", nombre: "Sureste (Quintana Roo)" },
  { zona: "America/Mazatlan", nombre: "Pacífico (Sinaloa, Nayarit y BCS)" },
  { zona: "America/Hermosillo", nombre: "Sonora" },
  { zona: "America/Tijuana", nombre: "Noroeste (Baja California)" },
];
export const nombreDeLaZona = (zona: string) => ZONAS.find((z) => z.zona === zona)?.nombre ?? zona;

export const DIAS_DE_LA_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

/** Lo que dice la revisión de un formulario: lo que va a la base, o el error de cada campo */
export type Revision<T> = { ok: true; datos: T } | { ok: false; errores: Record<string, string> };

function revisar<T>(esquema: z.ZodType<T>, entrada: unknown): Revision<T> {
  const r = esquema.safeParse(entrada);
  if (r.success) return { ok: true, datos: r.data };
  const errores: Record<string, string> = {};
  for (const i of r.error.issues) {
    const campo = String(i.path[0] ?? "general");
    errores[campo] ??= i.message;
  }
  return { ok: false, errores };
}

/** Sin espacios de más; vacío = "" */
const limpio = (t: string) => t.replace(/\s+/g, " ").trim();
const texto = (falta: string, max: number) =>
  z
    .string()
    .transform(limpio)
    .refine((t) => t.length > 0, falta)
    .refine((t) => t.length <= max, `va en ${max} caracteres o menos`);
const opcional = (max: number) =>
  z
    .string()
    .transform(limpio)
    .refine((t) => t.length <= max, `va en ${max} caracteres o menos`)
    .transform((t) => t || null);

const fechaValida = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && new Date(`${t}T00:00:00Z`).toISOString().startsWith(t);
const fecha = z.string().refine(fechaValida, "falta la fecha, o no existe");
const id = (falta: string) => z.string().refine((t) => t.length > 0, falta);
/** «09:00»; «24:00» solo para cerrar (como en la base: un turno puede terminar a medianoche) */
const hora = (puede24: boolean) =>
  z.string().refine((t) => (puede24 && t === "24:00") || horaDe(t) === t, "falta la hora, o no se entiende (como 09:00)");
const minutos = (t: string) => (t === "24:00" ? 1440 : Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)));

const SUCURSAL = z.object({
  nombre: texto("falta el nombre de la sucursal", 80),
  domicilio: opcional(200),
  zona: z.string().refine((t) => ZONAS.some((z) => z.zona === t), "elige la zona horaria de la sucursal"),
});
/** Una sucursal: su nombre, su domicilio (opcional: es el lugar del consentimiento) y su zona horaria */
export function revisarSucursal(e: { nombre: string; domicilio: string; zona: string }): Revision<{ nombre: string; domicilio: string | null; zona_horaria: string }> {
  const r = revisar(SUCURSAL, e);
  return r.ok ? { ok: true, datos: { nombre: r.datos.nombre, domicilio: r.datos.domicilio, zona_horaria: r.datos.zona } } : r;
}

const SERVICIO = z.object({
  nombre: texto("falta el nombre del servicio", 80),
  duracion: z
    .string()
    .transform((t) => duracionDe(limpio(t)))
    .refine((d) => d !== null, "escribe la duración en minutos, como 30")
    .refine((d) => d !== null && d >= 5 && d <= 720, "va de 5 a 720 minutos"),
  precio: z
    .string()
    .transform((t) => (limpio(t) ? precioDe(limpio(t)) : null))
    .refine((p) => p !== null, "escribe el precio en pesos, como 1200.50")
    .refine((p) => p === null || p >= 0, "no puede ser negativo")
    .refine((p) => p === null || p < 1e10, "es demasiado grande"),
});
/** Un servicio: la duración en minutos y el precio en pesos, como texto con dos decimales (el numeric de la base no redondea) */
export function revisarServicio(e: { nombre: string; duracion: string; precio: string }): Revision<{ nombre: string; duracion_min: number; precio: string }> {
  const r = revisar(SERVICIO, e);
  return r.ok ? { ok: true, datos: { nombre: r.datos.nombre, duracion_min: r.datos.duracion!, precio: r.datos.precio!.toFixed(2) } } : r;
}

/** Un sillón: su nombre (no se repite en su sucursal: lo dice la base) */
export function revisarSillon(e: { nombre: string }): Revision<{ nombre: string }> {
  return revisar(z.object({ nombre: texto("falta el nombre del sillón", 60) }), e);
}

const TURNO = z
  .object({
    sucursal: id("elige la sucursal"),
    dias: z
      .array(z.number())
      .refine((d) => d.length > 0, "elige al menos un día")
      .refine((d) => d.every((x) => Number.isInteger(x) && x >= 1 && x <= 7), "los días van de lunes a domingo")
      .transform((d) => [...new Set(d)].sort((a, b) => a - b)),
    abre: hora(false),
    cierra: hora(true),
  })
  .superRefine((t, ctx) => {
    if (horaDe(t.abre) === t.abre && (t.cierra === "24:00" || horaDe(t.cierra) === t.cierra) && minutos(t.cierra) <= minutos(t.abre)) {
      ctx.addIssue({ code: "custom", path: ["cierra"], message: "cierra antes de abrir" });
    }
  });
/** El turno de un doctor en una sucursal, uno o más días de la semana: un renglón de horarios_doctor por día */
export function revisarTurno(e: { sucursal: string; dias: number[]; abre: string; cierra: string }): Revision<{ sucursal: string; dias: number[]; abre: string; cierra: string }> {
  return revisar(TURNO, e);
}

const UN_ANIO = 366;
const CIERRE = z
  .object({
    sucursales: z.array(z.string()).refine((s) => s.length > 0, "elige la sucursal"),
    doctor: z.string().nullable(),
    desde: fecha,
    hasta: fecha,
    motivo: opcional(120),
  })
  .superRefine((c, ctx) => {
    if (!fechaValida(c.desde) || !fechaValida(c.hasta)) return;
    const dias = (Date.parse(`${c.hasta}T00:00:00Z`) - Date.parse(`${c.desde}T00:00:00Z`)) / 864e5;
    if (dias < 0) ctx.addIssue({ code: "custom", path: ["hasta"], message: "termina antes de empezar" });
    else if (dias > UN_ANIO) ctx.addIssue({ code: "custom", path: ["hasta"], message: "es de más de un año: revisa las fechas" });
  });
/**
 * Un cierre por fecha: de una o varias sucursales (un renglón de dias_cerrados por cada una), de toda la sucursal (sin
 * doctor) o de un doctor, de un día o varios (las dos fechas incluidas), con su motivo opcional
 */
export function revisarCierre(e: { sucursales: string[]; doctor: string | null; desde: string; hasta: string; motivo: string }): Revision<{
  sucursales: string[];
  doctor: string | null;
  desde: string;
  hasta: string;
  motivo: string | null;
}> {
  return revisar(CIERRE, e);
}

const APERTURA = z
  .object({
    sucursal: id("elige la sucursal"),
    doctor: id("elige al doctor"),
    fecha,
    abre: hora(false),
    cierra: hora(true),
    motivo: opcional(120),
  })
  .superRefine((a, ctx) => {
    if (horaDe(a.abre) === a.abre && (a.cierra === "24:00" || horaDe(a.cierra) === a.cierra) && minutos(a.cierra) <= minutos(a.abre)) {
      ctx.addIssue({ code: "custom", path: ["cierra"], message: "cierra antes de abrir" });
    }
  });
/** Una apertura por fecha: un doctor, una sucursal y una fecha, de qué hora a qué hora (le gana a lo cerrado) */
export function revisarApertura(e: { sucursal: string; doctor: string; fecha: string; abre: string; cierra: string; motivo: string }): Revision<{
  sucursal: string;
  doctor: string;
  fecha: string;
  abre: string;
  cierra: string;
  motivo: string | null;
}> {
  return revisar(APERTURA, e);
}

/** El enlace del aviso de privacidad: la misma regla que la plantilla y la base (https, completo, sin espacios) */
export function revisarAviso(enlace: string): Revision<string> {
  const t = enlace.trim();
  if (!t) return { ok: false, errores: { aviso: "falta el enlace al aviso de privacidad" } };
  if (!avisoDePrivacidadValido(t)) return { ok: false, errores: { aviso: "el enlace debe empezar con https:// y estar completo, sin espacios" } };
  return { ok: true, datos: t };
}
