/**
 * El resto del expediente (subfase 1.6; docs/decisiones/0010): la nota de evolución, el consentimiento, las firmas y la
 * lista de quién abrió cada expediente. Lo que pide cada uno sale de la NOM-013-SSA2-2015 (DOF 23-nov-2016), abierta en
 * dof.gob.mx el 8-oct-2026: la nota en 9.3 y el consentimiento en 9.6. La base revisa lo suyo (el consentimiento sin
 * lo de 9.6.9 o sin testigo no se guarda); esto lo dice antes, en la pantalla, campo por campo.
 */

// ── La nota de evolución (9.3) ───────────────────────────────────────────────────────────────────────

export interface CampoNota {
  clave: string;
  etiqueta: string;
  numeral: string;
  tipo: "linea" | "parrafo";
  ayuda?: string;
}

/** Lo que va en `datos`; la evolución (9.3.2) es el texto de la nota */
export const CAMPOS_NOTA: readonly CampoNota[] = [
  { clave: "actividad", etiqueta: "Actividad realizada", numeral: "9.3.1", tipo: "linea" },
  { clave: "tension_arterial", etiqueta: "Tensión arterial", numeral: "9.3.3", tipo: "linea", ayuda: "mmHg" },
  { clave: "frecuencia_cardiaca", etiqueta: "Frecuencia cardiaca", numeral: "9.3.3", tipo: "linea", ayuda: "por minuto" },
  { clave: "frecuencia_respiratoria", etiqueta: "Frecuencia respiratoria", numeral: "9.3.3", tipo: "linea", ayuda: "por minuto" },
  { clave: "temperatura", etiqueta: "Temperatura", numeral: "9.3.3", tipo: "linea", ayuda: "°C" },
  { clave: "diagnostico", etiqueta: "Diagnóstico, pronóstico y plan de tratamiento", numeral: "9.3.4", tipo: "parrafo" },
  { clave: "estudios", etiqueta: "Estudios y su interpretación", numeral: "9.3.5", tipo: "parrafo" },
  {
    clave: "tratamiento",
    etiqueta: "Tratamiento e indicaciones",
    numeral: "9.3.6",
    tipo: "parrafo",
    ayuda: "En medicamentos: principio activo, presentación, dosis, vía, periodicidad, duración y posibles efectos adversos.",
  },
];

export const LARGO_EVOLUCION = 20000;
const LARGO_CAMPO = { linea: 200, parrafo: 4000 } as const;

const limpiar = (v: unknown) => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").trim() : "");

export interface Nota {
  texto: string;
  datos: Readonly<Record<string, unknown>>;
}

/** Una nota lista para guardarse en borrador: la evolución obligatoria y los campos sin vacíos */
export function limpiarNota(
  nota: Nota,
): { ok: true; texto: string; datos: Record<string, string> } | { ok: false; errores: Record<string, string> } {
  const errores: Record<string, string> = {};
  const texto = limpiar(nota.texto);
  if (!texto) errores.texto = "Escribe la evolución (9.3.2).";
  else if (texto.length > LARGO_EVOLUCION) errores.texto = `Hasta ${LARGO_EVOLUCION.toLocaleString("es-MX")} caracteres.`;
  const datos: Record<string, string> = {};
  for (const [k, v] of Object.entries(nota.datos)) {
    const campo = CAMPOS_NOTA.find((c) => c.clave === k);
    if (!campo) {
      errores[k] = `«${k}» no es un campo de la nota.`;
      continue;
    }
    const t = limpiar(v);
    if (!t) continue;
    if (t.length > LARGO_CAMPO[campo.tipo]) errores[k] = `Hasta ${LARGO_CAMPO[campo.tipo]} caracteres.`;
    else datos[k] = t;
  }
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, texto, datos };
}

/** Lo que le falta para cerrarse: la actividad realizada y la evolución. Lo demás es a criterio del estomatólogo. */
export function faltaParaCerrar(nota: Nota): string[] {
  const falta: string[] = [];
  if (!limpiar(nota.datos.actividad)) falta.push("la actividad realizada (9.3.1)");
  if (!limpiar(nota.texto)) falta.push("la evolución (9.3.2)");
  return falta;
}

// ── El consentimiento (9.6) ──────────────────────────────────────────────────────────────────────────

export interface CampoConsentimiento {
  clave: "descripcion" | "riesgos" | "beneficios" | "alternativas" | "sin_tratamiento" | "recomendaciones" | "lugar";
  etiqueta: string;
  numeral: string;
  ayuda?: string;
  opcional?: true;
}

export const CAMPOS_CONSENTIMIENTO: readonly CampoConsentimiento[] = [
  { clave: "descripcion", etiqueta: "En qué consiste y para qué", numeral: "9.6.9.4", ayuda: "La intervención y los objetivos que se persiguen." },
  { clave: "riesgos", etiqueta: "Molestias y riesgos más importantes", numeral: "9.6.9.5", ayuda: "Por su frecuencia o por su gravedad." },
  { clave: "beneficios", etiqueta: "Beneficios esperados", numeral: "9.6.9.6", ayuda: "Con su grado aproximado de probabilidad." },
  { clave: "alternativas", etiqueta: "Otras alternativas", numeral: "9.6.9.7", ayuda: "Las factibles; sin los tratamientos inútiles." },
  { clave: "sin_tratamiento", etiqueta: "Qué pasa sin tratamiento", numeral: "9.6.9.8", ayuda: "El curso del padecimiento sin tratamiento y sus consecuencias." },
  { clave: "recomendaciones", etiqueta: "Opiniones y recomendaciones del estomatólogo", numeral: "9.6.9.8", opcional: true },
  { clave: "lugar", etiqueta: "Lugar", numeral: "9.6.9.9" },
];

/**
 * Lo que el paciente acepta, en lenguaje sencillo (9.6.1): cada cláusula cubre un numeral de la norma, redactada aquí,
 * no copiada. Se guarda con cada consentimiento tal como se leyó. Que su redacción la revise un abogado está por confirmar.
 */
export const CLAUSULAS: readonly string[] = [
  // 9.6.1 y 9.6.9.4 a 9.6.9.8
  "Me explicaron, con palabras que entendí, en qué consiste este tratamiento, para qué es, sus molestias y riesgos, sus beneficios y qué pasa si no me lo hago.",
  // 9.6.3 y 9.6.5
  "Me explicaron otras alternativas de tratamiento y, después de conocerlas, elegí la que se describe en esta carta.",
  // 9.6.6
  "Sé que pueden presentarse riesgos imprevistos que alteren el buen resultado del tratamiento.",
  // 9.6.7
  "El estomatólogo buscará siempre mi bienestar, mi seguridad y la calidad del tratamiento.",
  // 9.6.9.10
  "Autorizo al estomatólogo a atender las contingencias y urgencias que se deriven de este tratamiento, según su criterio profesional.",
  // 9.6.1 y 9.6.4
  "Puedo revocar este consentimiento mientras no haya empezado el procedimiento.",
  // 9.6.1 y 9.6.8
  "Este consentimiento no obliga al estomatólogo a hacer un procedimiento que implique más riesgo que beneficio para mí.",
];

export const LARGO_CAMPO_CONSENTIMIENTO = 4000;
export const LARGO_TRATAMIENTO = 200;

export type ContenidoConsentimiento = Partial<Record<CampoConsentimiento["clave"], string>> & { clausulas: string[] };

/** El consentimiento listo para guardarse, con las cláusulas tal como las lee el paciente */
export function limpiarConsentimiento(entrada: {
  tratamiento: string;
  contenido: Readonly<Record<string, unknown>>;
}): { ok: true; tratamiento: string; contenido: ContenidoConsentimiento } | { ok: false; errores: Record<string, string> } {
  const errores: Record<string, string> = {};
  const tratamiento = limpiar(entrada.tratamiento);
  if (!tratamiento) errores.tratamiento = "Escribe el tratamiento que se autoriza.";
  else if (tratamiento.length > LARGO_TRATAMIENTO) errores.tratamiento = `Hasta ${LARGO_TRATAMIENTO} caracteres.`;
  const contenido: ContenidoConsentimiento = { clausulas: [...CLAUSULAS] };
  for (const campo of CAMPOS_CONSENTIMIENTO) {
    const t = limpiar(entrada.contenido[campo.clave]);
    if (!t) {
      if (!campo.opcional) errores[campo.clave] = `Falta «${campo.etiqueta}» (NOM-013-SSA2-2015, ${campo.numeral}).`;
      continue;
    }
    if (t.length > LARGO_CAMPO_CONSENTIMIENTO) errores[campo.clave] = `Hasta ${LARGO_CAMPO_CONSENTIMIENTO} caracteres.`;
    else contenido[campo.clave] = t;
  }
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, tratamiento, contenido };
}

export type Quien = "paciente" | "representante" | "testigo";
export const NOMBRE_QUIEN: Record<Quien, string> = { paciente: "Paciente", representante: "Representante", testigo: "Testigo" };

export interface Firmante {
  quien: Quien;
  nombre: string;
  parentesco?: string;
}

/** Lo que falta en las firmas de un consentimiento: el paciente o su representante y uno o dos testigos (9.6.9.11) */
export function revisarFirmantes(firmantes: readonly Firmante[]): string[] {
  const falta: string[] = [];
  const porElPaciente = firmantes.filter((f) => f.quien === "paciente" || f.quien === "representante");
  const testigos = firmantes.filter((f) => f.quien === "testigo");
  if (porElPaciente.length !== 1) falta.push("Falta la firma del paciente o de su representante.");
  if (testigos.length === 0) falta.push("Falta la firma de un testigo.");
  if (testigos.length > 2) falta.push("Son uno o dos testigos.");
  if (firmantes.some((f) => !limpiar(f.nombre))) falta.push("Falta el nombre de quien firma.");
  if (firmantes.some((f) => f.quien === "representante" && !limpiar(f.parentesco))) {
    falta.push("Falta el parentesco de quien firma por el paciente.");
  }
  return falta;
}

/** Por un menor de edad firma su representante (madre, padre o tutor) */
export function firmanteSugerido(edad: number | null): "paciente" | "representante" {
  return edad !== null && edad < 18 ? "representante" : "paciente";
}

// ── Las firmas ───────────────────────────────────────────────────────────────────────────────────────

/** Dónde vive la imagen de una firma en la cubeta «expediente» de Storage */
export const rutaDeFirma = (empresa: string, paciente: string, firma: string) => `${empresa}/${paciente}/${firma}.png`;

/** El SHA-256 de la imagen, en hexadecimal: se guarda con la firma y con él se comprueba el archivo al verlo */
export async function huellaDe(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ── Quién abrió el expediente ────────────────────────────────────────────────────────────────────────

export type ParteDelExpediente = "historia" | "notas" | "odontograma" | "consentimientos";
export const NOMBRE_PARTE: Record<ParteDelExpediente, string> = {
  historia: "historia clínica",
  notas: "notas",
  odontograma: "odontograma",
  consentimientos: "consentimientos",
};

/** Un renglón de public.consultas */
export interface Consulta {
  usuario_id: string;
  puesto: string;
  que: ParteDelExpediente;
  en: string;
}

/** Varias lecturas seguidas de una persona: lo que abrió y cuándo */
export interface Visita {
  usuario_id: string;
  puesto: string;
  partes: ParteDelExpediente[];
  desde: string;
  hasta: string;
  lecturas: number;
}

/**
 * Las consultas (de la más reciente a la más vieja) juntadas en visitas: las lecturas seguidas de la misma persona a
 * menos de `minutos` entre sí son una sola, con las partes que abrió. Así el dueño lee «la Dra. Ruiz abrió notas e
 * historia a las 20:41» y no cuatro renglones.
 */
export function agruparConsultas(consultas: readonly Consulta[], minutos = 10): Visita[] {
  const visitas: Visita[] = [];
  for (const c of consultas) {
    const ultima = visitas[visitas.length - 1];
    if (ultima && ultima.usuario_id === c.usuario_id && new Date(ultima.desde).getTime() - new Date(c.en).getTime() <= minutos * 60_000) {
      ultima.desde = c.en;
      ultima.lecturas += 1;
      if (!ultima.partes.includes(c.que)) ultima.partes.push(c.que);
    } else {
      visitas.push({ usuario_id: c.usuario_id, puesto: c.puesto, partes: [c.que], desde: c.en, hasta: c.en, lecturas: 1 });
    }
  }
  return visitas;
}
