/**
 * Importar los pacientes de una clínica desde su hoja (subfase 1.3; docs/decisiones/0007): lo «hecho por ti» de la
 * instalación. Cuatro pasos, y nada se guarda hasta el último:
 *   1. se mapean las columnas (se adivinan por su encabezado y se pueden cambiar);
 *   2. cada renglón se limpia con las reglas del alta (@crm/dominio/pacientes). Sin nombre no entra; un dato opcional
 *      que no sirve (un teléfono de 7 dígitos, una CURP mal) se descarta con aviso y el paciente sí entra;
 *   3. se deduplica: dentro del archivo y contra la base (public.posibles_duplicados). Es el mismo paciente si tiene
 *      la misma CURP, o el mismo teléfono y el mismo nombre. El mismo teléfono con otro nombre entra, con aviso: los
 *      hermanos comparten apellidos y el celular de la mamá;
 *   4. el plan cuadra: los renglones con datos son nuevos + ya existían + repetidos en el archivo + con errores.
 * Volver a importar el mismo archivo no duplica a quien trae teléfono o CURP: sale como «ya existían». Quien no trae
 * ninguno de los dos no se puede comparar con nada: el plan los cuenta (sinLlave) y el reporte lo dice.
 */
import type { Celda, Hoja } from "./hojas";
import { esquemaPaciente, fechaValida, limpiarNombre, normalizarNombre, telefonoMx, type DatosPaciente } from "./pacientes";

// ── 1. Las columnas ──────────────────────────────────────────────────────────────────────────────────

export const CAMPOS = {
  nombre_completo: "Nombre completo",
  nombres: "Nombre(s)",
  apellido_paterno: "Apellido paterno",
  apellido_materno: "Apellido materno",
  telefono: "Teléfono",
  correo: "Correo",
  fecha_nacimiento: "Fecha de nacimiento",
  curp: "CURP",
} as const;
export type Campo = keyof typeof CAMPOS;
/** De qué columna sale cada campo (su índice); el que no viene, no está */
export type Mapeo = Partial<Record<Campo, number>>;

// Cómo suelen llamarlos los sistemas de las clínicas y las hojas a mano, ya sin acentos ni signos
const SINONIMOS: Record<Campo, string[]> = {
  nombre_completo: ["nombre completo", "paciente", "nombre del paciente", "nombre y apellidos", "nombre completo del paciente"],
  nombres: ["nombre", "nombres", "nombre s"],
  apellido_paterno: ["apellido paterno", "paterno", "primer apellido", "apellido 1", "ap paterno", "apellido"],
  apellido_materno: ["apellido materno", "materno", "segundo apellido", "apellido 2", "ap materno"],
  telefono: ["telefono", "tel", "celular", "cel", "movil", "whatsapp", "telefono celular", "telefono movil", "numero de telefono"],
  correo: ["correo", "email", "e mail", "correo electronico", "mail"],
  fecha_nacimiento: ["fecha de nacimiento", "nacimiento", "fecha nacimiento", "fecha nac", "f nac", "cumpleanos"],
  curp: ["curp"],
};

const comoEncabezado = (texto: string) => normalizarNombre(texto).replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Las columnas, adivinadas por su encabezado: primero las que coinciden exacto y después las que empiezan igual
 * («Fecha de nacimiento (dd/mm/aaaa)»). Cada columna sirve a un solo campo. «Nombre» sin columnas de apellidos es
 * el nombre completo.
 */
export function adivinarMapeo(encabezados: string[]): Mapeo {
  const limpios = encabezados.map(comoEncabezado);
  const mapeo: Mapeo = {};
  const usadas = new Set<number>();
  for (const exacto of [true, false]) {
    for (const campo of Object.keys(CAMPOS) as Campo[]) {
      if (mapeo[campo] !== undefined) continue;
      const i = limpios.findIndex(
        (e, j) => !usadas.has(j) && SINONIMOS[campo].some((s) => (exacto ? e === s : e.startsWith(`${s} `))),
      );
      if (i >= 0) {
        mapeo[campo] = i;
        usadas.add(i);
      }
    }
  }
  if (mapeo.nombres !== undefined && mapeo.apellido_paterno === undefined && mapeo.apellido_materno === undefined && mapeo.nombre_completo === undefined) {
    mapeo.nombre_completo = mapeo.nombres;
    delete mapeo.nombres;
  }
  return mapeo;
}

/** Qué le falta a un mapeo para poder importar, o null */
export const faltaEnMapeo = (m: Mapeo) =>
  m.nombre_completo === undefined && m.nombres === undefined ? "Falta la columna del nombre (el completo, o el nombre y los apellidos)." : null;

// ── 2. Cada renglón ──────────────────────────────────────────────────────────────────────────────────

const textoDeCelda = (c: Celda | undefined) => (c === null || c === undefined ? "" : String(c).trim());

/**
 * En qué orden vienen las fechas escritas con diagonal, guion o punto: día/mes/año (México) o mes/día/año (un sistema
 * configurado a la gringa). «03/05/1985» es el 3 de mayo en uno y el 5 de marzo en el otro, y nada en la fecha lo
 * dice: lo dice la columna entera (ordenDeLasFechas) o lo elige quien importa.
 */
export type OrdenDeFechas = "dia-mes" | "mes-dia";
export const NOMBRE_DEL_ORDEN: Record<OrdenDeFechas, string> = { "dia-mes": "día/mes/año", "mes-dia": "mes/día/año" };

const ESCRITA = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/;

/** «AAAA-MM-DD» de una fecha escrita, leída en ese orden, si es un día que existe */
function leerEscrita(m: RegExpMatchArray, orden: OrdenDeFechas): string | null {
  const [dia, mes] = orden === "dia-mes" ? [m[1]!, m[2]!] : [m[2]!, m[1]!];
  let anio = Number(m[3]);
  // Dos dígitos: de este siglo si no pasan del año en curso; si no, del pasado (un «85» es 1985)
  if (m[3]!.length === 2) anio += anio <= new Date().getUTCFullYear() % 100 ? 2000 : 1900;
  const iso = `${anio}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
  return fechaValida(iso) ? iso : null;
}

/**
 * La fecha de una celda, «AAAA-MM-DD», o null: el número de días de Excel (desde 1900, con su 29 de febrero de 1900
 * que no existió, o desde 1904), año-mes-día, o la fecha escrita en el orden que se diga (con año de dos dígitos).
 */
export function fechaDeCelda(c: Celda | undefined, fechas1904: boolean, orden: OrdenDeFechas = "dia-mes"): string | null {
  if (typeof c === "number") {
    if (!Number.isFinite(c) || c < 1 || (!fechas1904 && Math.floor(c) === 60)) return null;
    const dias = Math.floor(c);
    const origen = fechas1904 ? Date.UTC(1904, 0, 1) : dias < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
    return new Date(origen + dias * 86_400_000).toISOString().slice(0, 10);
  }
  const t = textoDeCelda(c);
  const ymd = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/);
  if (ymd) {
    const iso = `${ymd[1]}-${ymd[2]!.padStart(2, "0")}-${ymd[3]!.padStart(2, "0")}`;
    return fechaValida(iso) ? iso : null;
  }
  const escrita = t.match(ESCRITA);
  return escrita ? leerEscrita(escrita, orden) : null;
}

export interface LecturaDeFechas {
  /** el orden que dicen los datos, o null si ninguna fecha lo dice */
  orden: OrdenDeFechas | null;
  /** hay fechas que solo cuadran día/mes y otras que solo cuadran mes/día: gana la mayoría */
  mezcladas: boolean;
  /** el primer renglón que dice el orden ganador, para enseñarlo */
  prueba: { n: number; texto: string } | null;
  /** si vienen mezcladas, el primero que solo cuadra en el otro orden (ese quedará vacío, con aviso) */
  contraria: { n: number; texto: string } | null;
  /** cuántas fechas vienen escritas con diagonal, guion o punto (las únicas en las que el orden importa) */
  escritas: number;
  /** cuántas de ellas cambian según el orden (cuadran de las dos formas y no son el mismo día): si hay y el orden no
   *  se sabe, hay que preguntar */
  ambiguas: number;
}

/**
 * El orden de las fechas de una columna, según sus propios datos: una fecha que solo cuadra de una forma («25/03/1980»
 * solo puede ser día/mes) lo dice. Si ninguna lo dice, no se adivina: orden null, y la pantalla le pregunta a quien
 * importa. Así un archivo de un sistema gringo no entra con las fechas volteadas sin que nadie lo note.
 */
export function ordenDeLasFechas(hoja: Hoja, columna: number | undefined): LecturaDeFechas {
  const lectura: LecturaDeFechas = { orden: null, mezcladas: false, prueba: null, contraria: null, escritas: 0, ambiguas: 0 };
  if (columna === undefined) return lectura;
  const votos: Record<OrdenDeFechas, number> = { "dia-mes": 0, "mes-dia": 0 };
  const primera: Partial<Record<OrdenDeFechas, { n: number; texto: string }>> = {};
  hoja.filas.forEach((renglon, i) => {
    const texto = textoDeCelda(renglon[columna]);
    const m = texto.match(ESCRITA);
    if (!m) return;
    lectura.escritas++;
    const comoDiaMes = leerEscrita(m, "dia-mes");
    const comoMesDia = leerEscrita(m, "mes-dia");
    if (comoDiaMes && comoMesDia) {
      if (comoDiaMes !== comoMesDia) lectura.ambiguas++;
      return;
    }
    if (!comoDiaMes && !comoMesDia) return; // no existe de ninguna forma: no dice nada
    const orden: OrdenDeFechas = comoDiaMes ? "dia-mes" : "mes-dia";
    votos[orden]++;
    primera[orden] ??= { n: i + 2, texto };
  });
  if (votos["dia-mes"] + votos["mes-dia"] === 0) return lectura;
  const orden: OrdenDeFechas = votos["mes-dia"] > votos["dia-mes"] ? "mes-dia" : "dia-mes";
  const otro: OrdenDeFechas = orden === "dia-mes" ? "mes-dia" : "dia-mes";
  return { ...lectura, orden, mezcladas: votos[otro] > 0, prueba: primera[orden]!, contraria: primera[otro] ?? null };
}

/** De varios teléfonos en una celda («777 111 2222 / 777 333 4444»), el primero que sirve; sin las letras («tel.») */
function primerTelefono(texto: string): string | null {
  for (const parte of texto.split(/[/,;]|\s+[yo]\s+/i)) {
    const tel = telefonoMx(parte.replace(/[^\d\s().+-]/g, ""));
    if (tel) return tel;
  }
  return null;
}

export interface FilaImportada {
  /** el renglón en la hoja, como lo numera Excel: el encabezado es el 1 */
  n: number;
  /** null si no se puede importar */
  datos: DatosPaciente | null;
  /** por qué no entra, si no entra */
  error: string | null;
  /** los datos que se descartaron */
  avisos: string[];
}

/**
 * Cada renglón con algo, ya limpio con las reglas del alta; los vacíos solo se cuentan. Las fechas escritas se leen en
 * el orden que se diga (por omisión, día/mes/año, el de México).
 */
export function prepararFilas(
  hoja: Hoja,
  mapeo: Mapeo,
  hoy: string,
  opciones: { ordenFechas?: OrdenDeFechas } = {},
): { filas: FilaImportada[]; vacias: number } {
  const orden = opciones.ordenFechas ?? "dia-mes";
  const esquema = esquemaPaciente(hoy);
  const campos = esquema.shape;
  const filas: FilaImportada[] = [];
  let vacias = 0;
  hoja.filas.forEach((renglon, i) => {
    const n = i + 2;
    if (renglon.every((c) => textoDeCelda(c) === "")) {
      vacias++;
      return;
    }
    const celda = (campo: Campo) => (mapeo[campo] === undefined ? undefined : renglon[mapeo[campo]!]);
    const texto = (campo: Campo) => textoDeCelda(celda(campo));
    const nombre = limpiarNombre(
      texto("nombre_completo") || [texto("nombres"), texto("apellido_paterno"), texto("apellido_materno")].filter(Boolean).join(" "),
    );
    if (!nombre) {
      filas.push({ n, datos: null, error: "Sin nombre", avisos: [] });
      return;
    }

    const avisos: string[] = [];
    const telefonoEscrito = texto("telefono");
    const telefono = telefonoEscrito ? primerTelefono(telefonoEscrito) : null;
    if (telefonoEscrito && !telefono) avisos.push(`Teléfono «${telefonoEscrito}»: no es de México a 10 dígitos; se dejó vacío.`);

    const correo = campos.correo.safeParse(texto("correo"));
    if (!correo.success) avisos.push(`Correo «${texto("correo")}»: no es un correo válido; se dejó vacío.`);

    const fechaEscrita = texto("fecha_nacimiento");
    const iso = fechaDeCelda(celda("fecha_nacimiento"), hoja.fechas1904, orden);
    const fecha = iso ? campos.fecha_nacimiento.safeParse(iso) : null;
    if (fechaEscrita && !iso) avisos.push(`Fecha «${fechaEscrita}»: no cuadra como ${NOMBRE_DEL_ORDEN[orden]}; se dejó vacía.`);
    else if (fecha && !fecha.success) avisos.push(`Fecha «${fechaEscrita}»: ${fecha.error.issues[0]?.message ?? "no sirve"} Se dejó vacía.`);

    const curp = campos.curp.safeParse(texto("curp"));
    if (!curp.success) avisos.push(`CURP «${texto("curp")}»: ${curp.error.issues[0]?.message ?? "no es válida."} Se dejó vacía.`);

    const r = esquema.safeParse({
      nombre,
      telefono,
      correo: correo.success ? correo.data : null,
      fecha_nacimiento: fecha?.success ? fecha.data : null,
      curp: curp.success ? curp.data : null,
    });
    if (r.success) filas.push({ n, datos: r.data, error: null, avisos });
    else filas.push({ n, datos: null, error: r.error.issues[0]?.message ?? "No se pudo leer", avisos });
  });
  return { filas, vacias };
}

// ── 3. Los repetidos y los que ya existían ───────────────────────────────────────────────────────────

/**
 * Los repetidos dentro del archivo: la misma CURP, o el mismo teléfono y el mismo nombre (sin acentos ni mayúsculas)
 * que un renglón de antes. El mismo teléfono con otro nombre no: es otra persona de la familia.
 */
export function repetidasEnArchivo(filas: FilaImportada[]) {
  const vistas = new Map<string, number>();
  const unicas: FilaImportada[] = [];
  const repetidas: { fila: FilaImportada; de: number }[] = [];
  for (const f of filas) {
    if (!f.datos) continue;
    const llaves = [
      f.datos.curp && `curp:${f.datos.curp}`,
      f.datos.telefono && `tel:${f.datos.telefono}|${normalizarNombre(f.datos.nombre)}`,
    ].filter((x): x is string => !!x);
    const de = llaves.map((l) => vistas.get(l)).find((x) => x !== undefined);
    if (de !== undefined) {
      repetidas.push({ fila: f, de });
      continue;
    }
    for (const l of llaves) vistas.set(l, f.n);
    unicas.push(f);
  }
  return { unicas, repetidas };
}

/** Lo que devuelve public.posibles_duplicados, por candidato */
export interface Coincidencia {
  n: number;
  paciente_id: string;
  nombre: string;
  por: string;
  mismo_nombre: boolean;
}
export interface Candidato {
  n: number;
  nombre: string;
  telefono: string | null;
  curp: string | null;
}

export interface Plan {
  /** los renglones con algo (sin los vacíos) */
  filas: number;
  vacias: number;
  nuevas: FilaImportada[];
  existentes: { fila: FilaImportada; nombre: string; por: "curp" | "telefono" }[];
  repetidas: { fila: FilaImportada; de: number }[];
  errores: FilaImportada[];
  /** de las que sí entran: los datos descartados y los teléfonos que ya tiene alguien con otro nombre */
  avisos: { n: number; texto: string }[];
  /** las nuevas sin teléfono ni CURP: no hay con qué saber si ya existían, y si se importa otra vez, entran otra vez */
  sinLlave: number;
}

/** El plan, con lo que dijo la base de cada candidato */
export function armarPlan(preparadas: { filas: FilaImportada[]; vacias: number }, coincidencias: Coincidencia[]): Plan {
  const { unicas, repetidas } = repetidasEnArchivo(preparadas.filas);
  const plan: Plan = {
    filas: preparadas.filas.length,
    vacias: preparadas.vacias,
    nuevas: [],
    existentes: [],
    repetidas,
    errores: preparadas.filas.filter((f) => !f.datos),
    avisos: [],
    sinLlave: 0,
  };
  for (const f of unicas) {
    const suyas = coincidencias.filter((c) => c.n === f.n);
    const misma = suyas.find((c) => c.por === "curp") ?? suyas.find((c) => c.por === "telefono" && c.mismo_nombre);
    if (misma) {
      plan.existentes.push({ fila: f, nombre: misma.nombre, por: misma.por === "curp" ? "curp" : "telefono" });
      continue;
    }
    plan.nuevas.push(f);
    if (!f.datos!.telefono && !f.datos!.curp) plan.sinLlave++;
    for (const a of f.avisos) plan.avisos.push({ n: f.n, texto: a });
    for (const c of suyas.filter((x) => x.por === "telefono")) {
      plan.avisos.push({ n: f.n, texto: `Comparte teléfono con ${c.nombre}: entra como paciente nuevo. Revisa que no sea la misma persona.` });
    }
  }
  return plan;
}

/** ¿Cuadra? Los renglones con algo son nuevos + ya existían + repetidos en el archivo + con errores */
export const cuadra = (p: Plan) => p.filas === p.nuevas.length + p.existentes.length + p.repetidas.length + p.errores.length;

/** Una lista en bloques de un tamaño (para la base: cada bloque es una llamada) */
export const bloques = <T>(lista: T[], tamano: number): T[][] =>
  Array.from({ length: Math.ceil(lista.length / tamano) }, (_, i) => lista.slice(i * tamano, (i + 1) * tamano));

// ── 4. El ensayo: todo, sin guardar nada ─────────────────────────────────────────────────────────────

/**
 * El ensayo completo: limpiar, quitar los repetidos del archivo, preguntarle a la base por los demás (en bloques) y
 * armar el plan. `buscarDuplicados` es public.posibles_duplicados con el token de quien importa (o PGlite, en las
 * pruebas). No guarda nada: guardar es insertar plan.nuevas.
 */
export async function ensayar(
  hoja: Hoja,
  mapeo: Mapeo,
  hoy: string,
  buscarDuplicados: (candidatos: Candidato[]) => Promise<Coincidencia[]>,
  opciones: { tamano?: number; ordenFechas?: OrdenDeFechas } = {},
): Promise<Plan> {
  const tamano = opciones.tamano ?? 500;
  const preparadas = prepararFilas(hoja, mapeo, hoy, { ...(opciones.ordenFechas && { ordenFechas: opciones.ordenFechas }) });
  const candidatos = repetidasEnArchivo(preparadas.filas)
    .unicas.filter((f) => f.datos!.telefono || f.datos!.curp)
    .map((f) => ({ n: f.n, nombre: f.datos!.nombre, telefono: f.datos!.telefono, curp: f.datos!.curp }));
  const coincidencias: Coincidencia[] = [];
  for (const bloque of bloques(candidatos, tamano)) coincidencias.push(...(await buscarDuplicados(bloque)));
  return armarPlan(preparadas, coincidencias);
}
