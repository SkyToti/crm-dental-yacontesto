/**
 * El odontograma (subfase 1.6; docs/decisiones/0010). La NOM-013-SSA2-2015 (9.2.2.8) pide el odontograma inicial con la
 * nomenclatura de la Federación Dental Internacional, y el de seguimiento (9.2.2.9), donde se va registrando el
 * tratamiento de cada cita. Aquí cada cambio es un evento que la base guarda y nunca cambia (clinico.odontograma): pone o
 * quita una marca en una zona (una cara de la pieza, o la pieza completa). El odontograma de una fecha es, de cada zona,
 * su último evento hasta ese día; «deshacer» agrega el evento contrario. Puro: lo usa la pantalla, y
 * packages/db/pruebas/odontograma.test.ts lo compara contra la misma reconstrucción hecha en SQL.
 */
import { z } from "zod";
import { fechaLocalYMD } from "./tiempo.ts";

/** Las zonas de una pieza (las del prototipo, clinica.ts). Vacía = la pieza completa. */
export const CARAS = ["oclusal", "mesial", "distal", "vestibular", "palatina", "cervical", "raiz", "periapical", "conducto"] as const;
export type Cara = (typeof CARAS)[number];

export const NOMBRE_CARA: Record<Cara, string> = {
  oclusal: "oclusal",
  mesial: "mesial",
  distal: "distal",
  vestibular: "vestibular",
  palatina: "palatina o lingual",
  cervical: "cervical",
  raiz: "radicular",
  periapical: "periapical",
  conducto: "conducto",
};

export const HALLAZGOS = [
  "caries", "restauracion", "restauracion_desadaptada", "endodoncia", "corona", "implante", "extraccion", "ausente",
  "fractura", "sellante", "calculo", "perdida_osea", "lesion_periapical", "apinamiento",
] as const;
export type Hallazgo = (typeof HALLAZGOS)[number];

export const NOMBRE_HALLAZGO: Record<Hallazgo, string> = {
  caries: "caries",
  restauracion: "restauración",
  restauracion_desadaptada: "restauración desadaptada",
  endodoncia: "endodoncia",
  corona: "corona",
  implante: "implante",
  extraccion: "extracción",
  ausente: "pieza ausente",
  fractura: "fractura",
  sellante: "sellante",
  calculo: "cálculo",
  perdida_osea: "pérdida ósea",
  lesion_periapical: "lesión periapical",
  apinamiento: "apiñamiento",
};

/** Dónde se anota cada hallazgo si no se elige otra zona (null = la pieza completa) */
export const ZONA_SUGERIDA: Record<Hallazgo, Cara | null> = {
  caries: "oclusal",
  restauracion: "oclusal",
  restauracion_desadaptada: "oclusal",
  endodoncia: "conducto",
  corona: null,
  implante: null,
  extraccion: null,
  ausente: null,
  fractura: null,
  sellante: "oclusal",
  calculo: "cervical",
  perdida_osea: "raiz",
  lesion_periapical: "periapical",
  apinamiento: null,
};

/** En el dibujo: rojo = por tratar, azul = realizado (clinica.ts del prototipo) */
export const ESTADOS = ["por_tratar", "realizado"] as const;
export type EstadoMarca = (typeof ESTADOS)[number];
export const NOMBRE_ESTADO: Record<EstadoMarca, string> = { por_tratar: "por tratar", realizado: "realizado" };

export type Accion = "marca" | "quita";

// ── La notación FDI ──────────────────────────────────────────────────────────────────────────────────

/** Cuadrantes 1 a 4: permanentes, piezas 1 a 8. Cuadrantes 5 a 8: temporales, piezas 1 a 5. */
export function esPiezaFDI(n: number): boolean {
  if (!Number.isInteger(n)) return false;
  const cuadrante = Math.floor(n / 10);
  const pieza = n % 10;
  return (cuadrante >= 1 && cuadrante <= 4 && pieza >= 1 && pieza <= 8) || (cuadrante >= 5 && cuadrante <= 8 && pieza >= 1 && pieza <= 5);
}

const fila = (izquierdo: number, derecho: number, piezas: number) => [
  ...Array.from({ length: piezas }, (_, i) => izquierdo * 10 + piezas - i),
  ...Array.from({ length: piezas }, (_, i) => derecho * 10 + i + 1),
];

/** Como en la boca, vista de frente: la derecha del paciente (cuadrantes 1, 4, 5 y 8) queda a la izquierda de quien mira */
export const ARRIBA = { permanente: fila(1, 2, 8), temporal: fila(5, 6, 5) } as const;
export const ABAJO = { permanente: fila(4, 3, 8), temporal: fila(8, 7, 5) } as const;

export type Denticion = "permanente" | "temporal" | "mixta";

/**
 * La dentición que se enseña primero, por la edad del paciente: un punto de partida de la pantalla (se cambia con un
 * toque), no una regla clínica. Sin fecha de nacimiento, la permanente.
 */
export function denticionPorEdad(edad: number | null): Denticion {
  if (edad === null) return "permanente";
  if (edad < 6) return "temporal";
  if (edad <= 12) return "mixta";
  return "permanente";
}

export function piezasDe(denticion: Denticion): number[] {
  const permanentes = [...ARRIBA.permanente, ...ABAJO.permanente];
  const temporales = [...ARRIBA.temporal, ...ABAJO.temporal];
  if (denticion === "permanente") return permanentes;
  if (denticion === "temporal") return temporales;
  return [...permanentes, ...temporales];
}

const TIPO_PERMANENTE = ["", "incisivo central", "incisivo lateral", "canino", "primer premolar", "segundo premolar", "primer molar", "segundo molar", "tercer molar"];
const TIPO_TEMPORAL = ["", "incisivo central", "incisivo lateral", "canino", "primer molar", "segundo molar"];
const LADO = ["", "superior derecho", "superior izquierdo", "inferior izquierdo", "inferior derecho"];

/** «16» → «primer molar superior derecho»; «54» → «primer molar temporal superior derecho» */
export function nombrePieza(n: number): string {
  const cuadrante = Math.floor(n / 10);
  const temporal = cuadrante >= 5;
  const tipo = (temporal ? TIPO_TEMPORAL : TIPO_PERMANENTE)[n % 10] ?? "";
  const lado = LADO[temporal ? cuadrante - 4 : cuadrante] ?? "";
  return [tipo, temporal ? "temporal" : "", lado].filter(Boolean).join(" ");
}

// ── Los eventos ──────────────────────────────────────────────────────────────────────────────────────

/** Lo que se manda a public.anotar_odontograma: una marca, o quitar la de una zona */
export const marcaNueva = z.object({
  pieza: z.number().int().refine(esPiezaFDI, "Esa pieza no existe en la notación FDI."),
  cara: z.enum(CARAS).nullable(),
  hallazgo: z.enum(HALLAZGOS),
  estado: z.enum(ESTADOS),
  accion: z.enum(["marca", "quita"]).default("marca"),
});
export type MarcaNueva = z.input<typeof marcaNueva>;

/** Un evento como lo devuelve public.leer_odontograma */
export interface EventoOdontograma {
  id: string;
  orden: number;
  pieza: number;
  cara: Cara | null;
  hallazgo: Hallazgo;
  estado: EstadoMarca;
  accion: Accion;
  registrado_en: string;
  doctor_id: string;
  autor_id: string;
}

/** Lo que tiene una zona en una fecha: su último evento, si fue «marca» */
export interface Marca {
  pieza: number;
  cara: Cara | null;
  hallazgo: Hallazgo;
  estado: EstadoMarca;
  /** desde cuándo (el instante del evento) */
  desde: string;
  /** el id del evento que la puso */
  evento: string;
  doctor_id: string;
}

const zona = (pieza: number, cara: Cara | null) => `${pieza}:${cara ?? "*"}`;
const ordenDeCara = (cara: Cara | null) => (cara === null ? -1 : CARAS.indexOf(cara));

/** El último evento de cada zona entre los dados (en su orden, no en el del arreglo) */
function ultimos(eventos: readonly EventoOdontograma[]): Map<string, EventoOdontograma> {
  const ultimo = new Map<string, EventoOdontograma>();
  for (const e of [...eventos].sort((a, b) => a.orden - b.orden)) ultimo.set(zona(e.pieza, e.cara), e);
  return ultimo;
}

/**
 * El odontograma de una fecha (por omisión, el de ahora): de cada zona, su último evento hasta ese instante; si fue
 * «quita», la zona queda limpia. Ordenado por pieza y, dentro de la pieza, la pieza completa primero.
 */
export function estadoEn(eventos: readonly EventoOdontograma[], hasta?: Date): Marca[] {
  const limite = hasta?.getTime() ?? Infinity;
  const marcas: Marca[] = [];
  for (const e of ultimos(eventos.filter((x) => new Date(x.registrado_en).getTime() <= limite)).values()) {
    if (e.accion !== "marca") continue;
    marcas.push({ pieza: e.pieza, cara: e.cara, hallazgo: e.hallazgo, estado: e.estado, desde: e.registrado_en, evento: e.id, doctor_id: e.doctor_id });
  }
  return marcas.sort((a, b) => a.pieza - b.pieza || ordenDeCara(a.cara) - ordenDeCara(b.cara));
}

/** Los días con algún cambio, en la zona de la sucursal, del más reciente al primero (el último es el odontograma inicial) */
export function diasConCambios(eventos: readonly EventoOdontograma[], zonaHoraria: string): string[] {
  return [...new Set(eventos.map((e) => fechaLocalYMD(new Date(e.registrado_en), zonaHoraria)))].sort().reverse();
}

/**
 * Lo que hay que anotar para deshacer un evento: lo que tenía su zona justo antes (si tenía algo) o quitarla (si estaba
 * limpia). Vacío si no hay nada que deshacer (un «quita» sobre una zona que ya estaba limpia).
 */
export function eventoContrario(eventos: readonly EventoOdontograma[], evento: EventoOdontograma): MarcaNueva | null {
  const antes = ultimos(eventos.filter((e) => e.orden < evento.orden && e.pieza === evento.pieza && e.cara === evento.cara))
    .get(zona(evento.pieza, evento.cara));
  if (antes && antes.accion === "marca") {
    return { pieza: antes.pieza, cara: antes.cara, hallazgo: antes.hallazgo, estado: antes.estado, accion: "marca" };
  }
  if (evento.accion === "marca") {
    return { pieza: evento.pieza, cara: evento.cara, hallazgo: evento.hallazgo, estado: evento.estado, accion: "quita" };
  }
  return null;
}
