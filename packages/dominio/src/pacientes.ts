/**
 * Los pacientes (subfase 1.3; docs/decisiones/0007): lo que comparten la pantalla, la importación y las pruebas.
 *
 * Decide la base: la CURP con privado.curp_valida, el teléfono con su regla de E.164 y los duplicados con
 * public.posibles_duplicados. Esto valida antes y con las mismas reglas, para que el error salga junto a su campo
 * y no como un 400. packages/db/pruebas/pacientes.test.ts compara la CURP y el nombre para buscar contra la base.
 */
import { z } from "zod";

// ── La CURP ──────────────────────────────────────────────────────────────────────────────────────────

// La estructura que publica RENAPO, igual que privado.curp_valida: acepta H, M o X en el sexo
const ENTIDADES = "AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE";
const ESTRUCTURA_CURP = new RegExp(
  `^[A-Z][AEIOUX][A-Z]{2}[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[HMX](${ENTIDADES})[B-DF-HJ-NP-TV-Z]{3}[0-9A-Z][0-9]$`,
);
// El carácter 18 sale de los 17 anteriores: el valor de cada uno en este diccionario, por su peso (18 a 2)
const DICCIONARIO_CURP = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";

/** Qué le falta a una CURP (ya en mayúsculas), o null si está bien */
export function problemaDeCurp(curp: string): "largo" | "estructura" | "verificador" | null {
  if (curp.length !== 18) return "largo";
  if (!ESTRUCTURA_CURP.test(curp)) return "estructura";
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += DICCIONARIO_CURP.indexOf(curp[i]!) * (18 - i);
  return (10 - (suma % 10)) % 10 === Number(curp[17]) ? null : "verificador";
}

export const curpValida = (curp: string) => problemaDeCurp(curp) === null;

const MENSAJE_CURP = {
  largo: "La CURP lleva 18 letras y números.",
  estructura: "Esa CURP no es válida: revisa letras, fecha y entidad.",
  verificador: "El último dígito de la CURP no cuadra: revisa que esté bien escrita.",
} as const;

// ── El teléfono ──────────────────────────────────────────────────────────────────────────────────────

/**
 * Un teléfono de México, como lo escriba la persona, en E.164: +52 y sus 10 dígitos; null si no lo es. Acepta
 * espacios, guiones, paréntesis y puntos; el +52 o el 52 de adelante; el 1 que se les ponía a los celulares
 * (+52 1, 521) y los prefijos de antes de la marcación a 10 dígitos (044, 045 y 01). Otro país, no.
 */
export function telefonoMx(texto: string): string | null {
  const t = texto.trim();
  if (!/^\+?[\d\s().-]+$/.test(t)) return null;
  let d = t.replace(/\D/g, "");
  if (t.startsWith("+")) {
    if (!d.startsWith("52")) return null;
    d = d.slice(2);
    if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  } else if (d.length === 12 && (d.startsWith("52") || d.startsWith("01"))) {
    d = d.slice(2);
  } else if (d.length === 13 && (d.startsWith("521") || d.startsWith("044") || d.startsWith("045"))) {
    d = d.slice(3);
  }
  return /^\d{10}$/.test(d) ? `+52${d}` : null;
}

// Las ladas de dos dígitos: Ciudad de México (55 y 56), Guadalajara (33) y Monterrey (81)
const LADAS_DE_DOS = ["55", "56", "33", "81"];

/** Como se dicta: «777 123 4567», o «55 1234 5678» con las ladas de dos dígitos. Otro país, tal cual. */
export function telefonoLegible(e164: string): string {
  const d = e164.match(/^\+52(\d{10})$/)?.[1];
  if (!d) return e164;
  return LADAS_DE_DOS.includes(d.slice(0, 2)) ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

// ── El nombre ────────────────────────────────────────────────────────────────────────────────────────

/** Un solo espacio entre palabras y ninguno en las orillas; también el espacio duro que traen las hojas de Excel */
export const limpiarNombre = (texto: string) => texto.replace(/\s+/gu, " ").trim();

/** El nombre para buscar, como privado.normalizar: limpio, sin acentos y en minúsculas */
export const normalizarNombre = (texto: string) =>
  limpiarNombre(texto).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// ── La fecha de nacimiento y la edad ─────────────────────────────────────────────────────────────────

/** ¿«AAAA-MM-DD» de un día que existe? */
export function fechaValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

/** Los años cumplidos a una fecha (la de hoy en la sucursal, «AAAA-MM-DD») */
export function edad(nacimiento: string, hoy: string): number {
  const [a, m, d] = nacimiento.split("-").map(Number) as [number, number, number];
  const [ha, hm, hd] = hoy.split("-").map(Number) as [number, number, number];
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

// ── El alta y la edición ─────────────────────────────────────────────────────────────────────────────

/**
 * Un dato que puede no venir («», espacios, null o ausente → null). Si viene, `revisar` lo limpia o dice qué le
 * falta: devuelve el valor, o un mensaje con { error }.
 */
const opcional = (revisar: (texto: string) => string | { error: string }) =>
  z
    .string()
    .nullish()
    .transform((v, ctx) => {
      const texto = (v ?? "").trim();
      if (texto === "") return null;
      const r = revisar(texto);
      if (typeof r === "string") return r;
      ctx.addIssue({ code: "custom", message: r.error });
      return z.NEVER;
    });

// La misma regla que el check de la base, después de la de Zod (que es más estricta)
const CORREO_DE_LA_BASE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Los datos de un paciente al darlo de alta o cambiarlo, ya limpios: el teléfono en E.164, la CURP en mayúsculas
 * y lo que no viene en null. `hoy` es la fecha de hoy en la sucursal («AAAA-MM-DD»): nadie nace mañana.
 */
export function esquemaPaciente(hoy: string) {
  return z.object({
    nombre: z
      .string()
      .transform(limpiarNombre)
      .pipe(z.string().min(1, { error: "Escribe su nombre." }).max(160, { error: "El nombre va en 160 letras o menos." })),
    telefono: opcional((t) => telefonoMx(t) ?? { error: "Escribe el teléfono a 10 dígitos: lada y número." }),
    correo: opcional((t) => {
      const correo = t.toLowerCase();
      return z.email().safeParse(correo).success && CORREO_DE_LA_BASE.test(correo) ? correo : { error: "Escribe un correo válido." };
    }),
    fecha_nacimiento: opcional((t) => {
      if (!fechaValida(t)) return { error: "Escribe una fecha que exista." };
      if (t < "1900-01-01") return { error: "La fecha va de 1900 en adelante." };
      return t <= hoy ? t : { error: "La fecha de nacimiento no puede ser futura." };
    }),
    curp: opcional((t) => {
      const curp = t.toUpperCase();
      const problema = problemaDeCurp(curp);
      return problema ? { error: MENSAJE_CURP[problema] } : curp;
    }),
  });
}

export type DatosPaciente = z.output<ReturnType<typeof esquemaPaciente>>;
