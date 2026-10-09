/**
 * La historia clínica odontológica (subfase 1.6; docs/decisiones/0010), por secciones. Los apartados salen del texto
 * oficial, abierto en dof.gob.mx el 8-oct-2026: la NOM-004-SSA3-2012 (DOF 15-oct-2012), en su 5.15, manda el expediente
 * odontológico de un consultorio independiente a la NOM-013-SSA2-2015 (DOF 23-nov-2016), y su 9.2 dice qué lleva la
 * historia. El odontograma (9.2.2.8 y 9.2.2.9) es su propia pantalla; las fechas de las citas (9.2.2.13) salen de la
 * agenda; el periodontograma (9.2.2.8) llega después (decisión de Diego, 8-oct): mientras, la exploración lo anota en
 * texto. La base guarda cada sección como una versión nueva y solo acepta estas claves (su restricción
 * historia_clinica_seccion_de_la_nom; packages/db/pruebas/historia.test.ts las compara).
 */

export const CLAVES_HISTORIA = [
  "identificacion",
  "motivo",
  "factores_riesgo",
  "heredofamiliares",
  "patologicos",
  "no_patologicos",
  "aparatos_sistemas",
  "exploracion",
  "estudios",
  "diagnostico",
  "plan",
] as const;
export type ClaveHistoria = (typeof CLAVES_HISTORIA)[number];

export interface Campo {
  clave: string;
  etiqueta: string;
  /** una línea (hasta 200 caracteres), un párrafo (hasta 4,000) u opciones */
  tipo: "linea" | "parrafo" | "opciones";
  opciones?: readonly string[];
  ayuda?: string;
}

export interface Seccion {
  clave: ClaveHistoria;
  titulo: string;
  /** de qué numeral de la NOM-013-SSA2-2015 sale */
  numeral: string;
  campos: readonly Campo[];
}

const linea = (clave: string, etiqueta: string, ayuda?: string): Campo => ({ clave, etiqueta, tipo: "linea", ...(ayuda && { ayuda }) });
const parrafo = (clave: string, etiqueta: string, ayuda?: string): Campo => ({ clave, etiqueta, tipo: "parrafo", ...(ayuda && { ayuda }) });

export const SECCIONES: readonly Seccion[] = [
  {
    clave: "identificacion",
    titulo: "Ficha de identificación",
    numeral: "9.1.3",
    campos: [
      { clave: "sexo", etiqueta: "Sexo", tipo: "opciones", opciones: ["Mujer", "Hombre", "Otro"] },
      linea("domicilio", "Domicilio"),
      linea("residencia", "Lugar de residencia"),
      linea("grupo_etnico", "Grupo étnico, en su caso", "La NOM-004-SSA3-2012 (6.1.1) lo pide en su caso."),
    ],
  },
  {
    clave: "motivo",
    titulo: "Motivo de la consulta y padecimiento actual",
    numeral: "9.2.2",
    campos: [
      parrafo("motivo", "Motivo de la consulta", "En las palabras del paciente, sin cambiarlas ni abreviarlas."),
      parrafo("padecimiento", "Padecimiento actual", "Incluye los tratamientos previos, convencionales, alternativos o tradicionales."),
    ],
  },
  {
    clave: "factores_riesgo",
    titulo: "Factores de riesgo",
    numeral: "9.2.2.1",
    campos: [
      linea("zona", "Zona donde habita y donde trabaja"),
      linea("vivienda", "Tipo de vivienda"),
      linea("nivel_socioeconomico", "Nivel socioeconómico"),
      linea("zona_geografica", "Zona geográfica"),
      linea("servicios_vivienda", "Servicios en la vivienda"),
      linea("servicios_salud", "Servicios de salud"),
      linea("higiene", "Hábitos de higiene"),
      linea("alimentacion", "Hábitos de alimentación"),
      linea("ocupacion", "Ocupación"),
    ],
  },
  {
    clave: "heredofamiliares",
    titulo: "Antecedentes heredofamiliares",
    numeral: "9.2.2.2",
    campos: [parrafo("antecedentes", "Antecedentes heredofamiliares")],
  },
  {
    clave: "patologicos",
    titulo: "Antecedentes personales patológicos",
    numeral: "9.2.2.3 y 9.2.2.4",
    campos: [
      linea("alergias", "Alergias"),
      parrafo("enfermedades", "Enfermedades sistémicas"),
      linea("medicamentos", "Medicamentos que toma"),
      parrafo("padecimientos_previos", "Padecimientos sistémicos y bucales previos", "Con la institución, el médico o el estomatólogo que lo trató."),
      linea("tabaco", "Tabaco"),
      linea("alcohol", "Alcohol"),
      linea("otras_sustancias", "Otras sustancias psicoactivas o fármacos"),
    ],
  },
  {
    clave: "no_patologicos",
    titulo: "Antecedentes personales no patológicos",
    numeral: "9.2.2.5",
    campos: [parrafo("antecedentes", "Antecedentes personales no patológicos")],
  },
  {
    clave: "aparatos_sistemas",
    titulo: "Interrogatorio por aparatos y sistemas",
    numeral: "9.2.2.6",
    campos: [parrafo("interrogatorio", "Aparatos y sistemas")],
  },
  {
    clave: "exploracion",
    titulo: "Exploración física",
    numeral: "9.2.2.7",
    campos: [
      parrafo("cavidad_bucal", "Cavidad bucal"),
      parrafo("cabeza_cuello", "Cabeza y cuello"),
      linea("tension_arterial", "Tensión arterial", "Por ejemplo, 120/80 mmHg."),
      linea("frecuencia_cardiaca", "Frecuencia cardiaca", "Latidos por minuto."),
      linea("frecuencia_respiratoria", "Frecuencia respiratoria", "Respiraciones por minuto."),
      linea("temperatura", "Temperatura", "°C."),
      linea("peso", "Peso", "kg."),
      linea("talla", "Talla", "cm."),
      parrafo("periodonto", "Estado periodontal", "El periodontograma (9.2.2.8) llega después; mientras, en texto."),
    ],
  },
  {
    clave: "estudios",
    titulo: "Estudios auxiliares de diagnóstico",
    numeral: "9.2.2.10",
    campos: [parrafo("estudios", "Estudios", "Cuáles, su interpretación y el nombre de quien la hizo.")],
  },
  {
    clave: "diagnostico",
    titulo: "Diagnóstico y pronóstico",
    numeral: "9.2.2.11",
    campos: [
      parrafo("diagnostico", "Diagnóstico"),
      linea("cie", "Clave de la Clasificación Internacional de Enfermedades", "Opcional; el catálogo llega después."),
      parrafo("pronostico", "Pronóstico", "La NOM-004-SSA3-2012 (6.1.5) lo pide en la historia."),
    ],
  },
  {
    clave: "plan",
    titulo: "Plan de tratamiento",
    numeral: "9.2.2.12",
    campos: [parrafo("plan", "Plan de tratamiento", "Las acciones o procedimientos de cada fase.")],
  },
];

export function seccionDe(clave: ClaveHistoria): Seccion {
  const s = SECCIONES.find((x) => x.clave === clave);
  if (!s) throw new Error(`La historia clínica no tiene la sección «${clave}».`);
  return s;
}

export const LARGO_MAXIMO = { linea: 200, parrafo: 4000, opciones: 40 } as const;

export type DatosSeccion = Record<string, string>;

/**
 * Los datos de una sección, listos para guardarse: sin espacios de más y sin campos vacíos. Si algo no cabe o no es de
 * la sección, dice qué y por qué (los errores van por campo, para la pantalla).
 */
export function limpiarSeccion(
  clave: ClaveHistoria,
  datos: Readonly<Record<string, unknown>>,
): { ok: true; datos: DatosSeccion } | { ok: false; errores: Record<string, string> } {
  const seccion = seccionDe(clave);
  const limpio: DatosSeccion = {};
  const errores: Record<string, string> = {};
  for (const [k, v] of Object.entries(datos)) {
    const campo = seccion.campos.find((c) => c.clave === k);
    if (!campo) {
      errores[k] = `«${k}» no es de la sección ${seccion.titulo}.`;
      continue;
    }
    const texto = typeof v === "string" ? v.replace(/[ \t]+/g, " ").trim() : "";
    if (!texto) continue;
    if (texto.length > LARGO_MAXIMO[campo.tipo]) errores[k] = `Hasta ${LARGO_MAXIMO[campo.tipo]} caracteres.`;
    else if (campo.tipo === "opciones" && !campo.opciones?.includes(texto)) errores[k] = `Elige una de: ${campo.opciones?.join(", ")}.`;
    else limpio[k] = texto;
  }
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, datos: limpio };
}

/** Sus primeros campos llenos (hasta tres), para verla cerrada */
export function resumenDeSeccion(clave: ClaveHistoria, datos: Readonly<Record<string, unknown>>): string {
  const partes = seccionDe(clave)
    .campos.filter((c) => typeof datos[c.clave] === "string" && (datos[c.clave] as string).trim())
    .slice(0, 3)
    .map((c) => `${c.etiqueta}: ${(datos[c.clave] as string).trim()}`);
  return partes.length ? partes.join(" · ") : "Sin datos";
}

/** Las secciones que nunca se han guardado, en el orden de la norma */
export function faltantes(guardadas: readonly string[]): Seccion[] {
  return SECCIONES.filter((s) => !guardadas.includes(s.clave));
}
