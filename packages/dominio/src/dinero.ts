/**
 * El dinero (F2.4; docs/decisiones/0017): los presupuestos, los cobros y el corte de caja. En la base es numeric(12, 2) y
 * por la API viaja como texto («1234.50»), porque un número de JavaScript no guarda los centavos exactos
 * (0.1 + 0.2 = 0.30000000000000004). Aquí todo se cuenta en centavos enteros: se lee lo que alguien escribe, se suma para
 * mostrar y se avisa antes. Decide la base (el precio de cada partida, los totales, el saldo).
 * Importa a sus hermanos con `.ts`: la prueba de punta a punta lo carga en Node sin empaquetar.
 */
import { z } from "zod";
import { esPiezaFDI } from "./odontograma.ts";

/** El monto más grande que cabe en numeric(12, 2), 9,999,999,999.99, en centavos */
export const CENTAVOS_MAXIMOS = 999_999_999_999;

/** Los métodos de pago, como en la base (public.metodo_pago), con su nombre */
export const METODOS = [
  { metodo: "efectivo", nombre: "Efectivo" },
  { metodo: "tarjeta", nombre: "Tarjeta" },
  { metodo: "transferencia", nombre: "Transferencia" },
] as const;
export type Metodo = (typeof METODOS)[number]["metodo"];
export const nombreDelMetodo = (m: string) => METODOS.find((x) => x.metodo === m)?.nombre ?? m;

/** El texto que acepta la base (privado.dinero): pesos con hasta dos decimales, sin comas ni signo */
const TEXTO_DE_LA_BASE = /^[0-9]{1,10}(\.[0-9]{1,2})?$/;
export const esTextoDeLaBase = (t: string) => TEXTO_DE_LA_BASE.test(t);

/** Lo que alguien escribe («1,234.50», «$1234.5», «80», «2,500 MXN») en centavos; null si no se entiende o es negativo */
export function centavosDe(texto: string): number | null {
  const t = texto.replace(/[\s$]/g, "").replace(/mxn$/i, "");
  if (!/^\d{1,3}(,\d{3})+(\.\d{0,2})?$|^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return null;
  const [entero = "", decimales = ""] = t.replace(/,/g, "").split(".");
  const c = Number(entero || "0") * 100 + Number(`${decimales}00`.slice(0, 2));
  return Number.isSafeInteger(c) && c <= CENTAVOS_MAXIMOS ? c : null;
}

/**
 * Lo que manda la base, en centavos. PostgREST da un numeric como número de JSON (1234.5): sus centavos se recuperan
 * exactos con redondear, porque cualquier monto de numeric(12, 2) tiene menos de 15 cifras. También acepta el texto
 * («1400.00», «-231.60»). Negativo es saldo a favor.
 */
export function centavosDeLaBase(v: number | string | null | undefined): number {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return Math.round(v * 100);
  const negativo = v.startsWith("-");
  const c = centavosDe(negativo ? v.slice(1) : v);
  if (c === null) throw new Error(`la base mandó un monto que no se entiende: «${v}»`);
  return negativo ? -c : c;
}

/** Centavos al texto que pide la base: «1234.50» */
export function aTexto(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0 || centavos > CENTAVOS_MAXIMOS) {
    throw new Error(`no es un monto de pesos: ${centavos} centavos`);
  }
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
}

const FORMATO = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
/** Centavos como se leen en México: «$1,234.50»; negativos, «-$150.00» */
export const pesos = (centavos: number) => FORMATO.format(centavos / 100);

export const sumar = (centavos: readonly number[]) => centavos.reduce((a, b) => a + b, 0);

/** El descuento de un porcentaje (de 0 a 100) de un precio, en centavos redondeados al centavo; null si no es porcentaje */
export function descuentoPorPorcentaje(precio: number, porcentaje: number): number | null {
  if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) return null;
  return Math.round((precio * porcentaje) / 100);
}

/** Como la base (pagos_sin_numero_de_tarjeta): con 13 dígitos o más, la referencia ya parece el número de una tarjeta */
export const pareceNumeroDeTarjeta = (referencia: string) => /[0-9]{13,}/.test(referencia.replace(/[^0-9]/g, ""));

// ── Los formularios ─────────────────────────────────────────────────────────────────────────────────

/** Lo que dice la revisión de un formulario: lo que va a la base, o el error de cada campo */
export type Revision<T> = { ok: true; datos: T } | { ok: false; errores: Record<string, string> };

function revisar<T>(esquema: z.ZodType<T>, entrada: unknown): Revision<T> {
  const r = esquema.safeParse(entrada);
  if (r.success) return { ok: true, datos: r.data };
  const errores: Record<string, string> = {};
  for (const i of r.error.issues) errores[String(i.path[0] ?? "general")] ??= i.message;
  return { ok: false, errores };
}

const limpio = (t: string) => t.replace(/\s+/g, " ").trim();
/** Un monto escrito por alguien, como el texto de la base; con `masDeCero`, el cero no vale */
const monto = (masDeCero: boolean) =>
  z
    .string()
    .transform((t) => centavosDe(t))
    .refine((c) => c !== null, "escribe el monto en pesos, como 1500 o 1,250.50")
    .refine((c) => !masDeCero || (c ?? 0) > 0, "un cobro es de más de cero pesos")
    .transform((c) => aTexto(c!));

const COBRO = z
  .object({
    monto: monto(true),
    metodo: z.enum(["efectivo", "tarjeta", "transferencia"], "elige cómo pagó: efectivo, tarjeta o transferencia"),
    referencia: z
      .string()
      .transform(limpio)
      .refine((t) => t.length <= 60, "la referencia va en 60 caracteres o menos")
      .transform((t) => t || null),
    presupuesto: z.string().nullable(),
  })
  .superRefine((c, ctx) => {
    if (c.metodo === "tarjeta" && c.referencia && pareceNumeroDeTarjeta(c.referencia)) {
      ctx.addIssue({
        code: "custom",
        path: ["referencia"],
        message: "nunca el número de la tarjeta: basta la autorización o los últimos 4 dígitos",
      });
    }
  });
/** Un cobro: el monto (texto de la base), cómo pagó, su referencia y a qué presupuesto abona (o a cuenta) */
export const revisarCobro = (e: { monto: string; metodo: string; referencia: string; presupuesto: string | null }) => revisar(COBRO, e);

/** Una partida del presupuesto, con el precio del catálogo en centavos (lo que copiará la base) para revisar el descuento */
export function revisarPartida(e: { servicio: string; pieza: string; descuento: string }, precio: number) {
  const PARTIDA = z.object({
    servicio: z.string().refine((t) => t.length > 0, "elige el servicio"),
    pieza: z
      .string()
      .transform(limpio)
      .refine((t) => t === "" || (/^\d{2}$/.test(t) && esPiezaFDI(Number(t))), "la pieza va en notación FDI (como 16 o 55), o vacía")
      .transform((t) => (t === "" ? null : Number(t))),
    descuento: z
      .string()
      .transform((t) => (limpio(t) === "" ? 0 : centavosDe(t)))
      .refine((c) => c !== null, "escribe el descuento en pesos, como 150")
      .refine((c) => (c ?? 0) <= precio, `el descuento no pasa del precio (${pesos(precio)})`)
      .transform((c) => aTexto(c!)),
  });
  return revisar(PARTIDA, e);
}

const CORTE = z.object({
  contado: monto(false),
  nota: z
    .string()
    .transform(limpio)
    .refine((t) => t.length <= 500, "la nota va en 500 caracteres o menos")
    .transform((t) => t || null),
});
/** El cierre del corte: lo contado en efectivo (puede ser cero) y una nota opcional */
export const revisarCorte = (e: { contado: string; nota: string }) => revisar(CORTE, e);

const FIRMA = z
  .object({
    quien: z.enum(["paciente", "representante"], "lo firma el paciente o su representante"),
    nombre: z
      .string()
      .transform(limpio)
      .refine((t) => t.length > 0, "falta el nombre de quien firma")
      .refine((t) => t.length <= 120, "el nombre va en 120 caracteres o menos"),
    parentesco: z
      .string()
      .transform(limpio)
      .refine((t) => t.length <= 60, "el parentesco va en 60 caracteres o menos"),
  })
  .transform((f) => ({ ...f, parentesco: f.quien === "representante" && f.parentesco ? f.parentesco : null }));
/** Quién acepta el presupuesto: el paciente o su representante (con su parentesco) */
export const revisarFirma = (e: { quien: string; nombre: string; parentesco: string }) => revisar(FIRMA, e);
