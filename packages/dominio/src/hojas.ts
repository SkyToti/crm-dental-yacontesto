/**
 * Leer la hoja que trae la clínica para importar a sus pacientes (subfase 1.3): CSV o Excel (.xlsx), sin
 * dependencias (decisión de Diego, 7-oct-2026; docs/decisiones/0007).
 *
 * - El CSV puede venir separado por comas, por punto y coma (Excel en español) o por tabuladores, y en UTF-8 o en el
 *   ANSI (Windows-1252) con el que Excel guarda «CSV» por omisión: si no es UTF-8 válido, se lee como ANSI.
 * - El .xlsx es un ZIP con XML adentro: se descomprime con el DecompressionStream que ya traen el navegador y Node,
 *   y se lee la primera hoja. Las fechas de Excel llegan como número (días desde 1900, o desde 1904 en las Mac
 *   viejas): las convierte la importación, cuando sabe que esa columna es una fecha.
 * - leerLibro lee todas las hojas, cada una con su nombre (F2.0: la plantilla de una clínica nueva, una hoja por tema).
 *
 * escribirLibro, escribirXlsx y zipear son para las pruebas, los archivos de ejemplo y la plantilla: la app no los usa.
 */

export type Celda = string | number | null;

export interface Hoja {
  /** el primer renglón, como texto */
  encabezados: string[];
  /** los demás renglones; una celda vacía es null (en el CSV, "") */
  filas: Celda[][];
  /** el libro cuenta los días desde 1904 (las Mac viejas), no desde 1900 */
  fechas1904: boolean;
}

/** Un libro de Excel completo: cada hoja con su nombre y todos sus renglones, el encabezado incluido (F2.0) */
export interface Libro {
  /** en el orden del libro; renglones densos, todos del mismo ancho, y el renglón i es el i + 1 de Excel */
  hojas: { nombre: string; filas: Celda[][] }[];
  fechas1904: boolean;
}

/** Un .xlsx empieza como ZIP: «PK» */
export const esZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

/** Lee un CSV o un .xlsx, según lo que traiga adentro */
export async function leerHoja(bytes: Uint8Array, nombre: string): Promise<Hoja> {
  if (esZip(bytes)) {
    let libro: Awaited<ReturnType<typeof leerXlsx>>;
    try {
      libro = await leerXlsx(bytes);
    } catch (e) {
      throw new Error(`No se pudo leer el archivo de Excel (${(e as Error).message}). Ábrelo y guárdalo otra vez como .xlsx o .csv.`);
    }
    // La primera hoja: el encabezado tal cual y los datos del ancho de los datos
    const filas = libro.hojas[0]!.filas;
    let ancho = 0;
    for (let i = 1; i < filas.length; i++) ancho = Math.max(ancho, sinVaciasAlFinal(filas[i] ?? []).length);
    // Por índice, no con map: los renglones que la hoja no trae son huecos del arreglo, y map se los salta
    const datos = Array.from({ length: Math.max(filas.length - 1, 0) }, (_, i) => Array.from({ length: ancho }, (_, j) => filas[i + 1]?.[j] ?? null));
    return { encabezados: sinVaciasAlFinal(filas[0] ?? []).map(comoTexto), filas: datos, fechas1904: libro.fechas1904 };
  }
  if (/\.(xls|xlsb|ods|numbers)$/i.test(nombre)) {
    throw new Error("Ese formato no se lee aquí: ábrelo en Excel y guárdalo como .xlsx o .csv.");
  }
  const [primera = [], ...resto] = leerCsv(textoDeBytes(bytes));
  return { encabezados: primera.map((c) => c.trim()), filas: resto, fechas1904: false };
}

const comoTexto = (c: Celda) => (c === null ? "" : String(c).trim());

function sinVaciasAlFinal(fila: Celda[]): Celda[] {
  let fin = fila.length;
  while (fin > 0 && (fila[fin - 1] ?? null) === null) fin--;
  return Array.from({ length: fin }, (_, i) => fila[i] ?? null);
}

// ── CSV ──────────────────────────────────────────────────────────────────────────────────────────────

/** El texto de un archivo: UTF-8 (sin su BOM) o, si no lo es, el ANSI de Excel (Windows-1252) */
export function textoDeBytes(bytes: Uint8Array): string {
  const sinBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(sinBom);
  } catch {
    return new TextDecoder("windows-1252").decode(sinBom);
  }
}

/** El separador del primer renglón: el que más aparece fuera de comillas; si empatan, la coma */
function adivinarSeparador(texto: string): string {
  const cuenta: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let entreComillas = false;
  for (const c of texto) {
    if (c === '"') entreComillas = !entreComillas;
    else if (!entreComillas && (c === "\n" || c === "\r")) break;
    else if (!entreComillas && c in cuenta) cuenta[c]!++;
  }
  return [";", "\t"].reduce((mejor, s) => (cuenta[s]! > cuenta[mejor]! ? s : mejor), ",");
}

/** RFC 4180: comillas que encierran comas, saltos de renglón y comillas dobles (""); sin el renglón vacío del final */
export function leerCsv(texto: string): string[][] {
  const separador = adivinarSeparador(texto);
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let entreComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (entreComillas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else entreComillas = false;
    } else if (c === '"' && campo === "") entreComillas = true;
    else if (c === separador) {
      fila.push(campo);
      campo = "";
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else campo += c;
  }
  if (campo !== "" || fila.length > 0) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
}

// ── El ZIP de un .xlsx ───────────────────────────────────────────────────────────────────────────────

/** Comprime o descomprime con deflate («raw»: sin encabezado, como va dentro de un ZIP) */
async function porElTubo(bytes: Uint8Array, comprimir: boolean): Promise<Uint8Array> {
  const entrada = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream();
  const salida = comprimir ? entrada.pipeThrough(new CompressionStream("deflate-raw")) : entrada.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(salida).arrayBuffer());
}

/** Los archivos de un ZIP, por nombre; cada uno se descomprime solo cuando se pide */
function archivosDelZip(zip: Uint8Array): Map<string, () => Promise<Uint8Array>> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // El fin del directorio central (firma 0x06054b50), buscado desde atrás: puede traer un comentario
  let fin = -1;
  for (let i = zip.length - 22; i >= 0 && i >= zip.length - 22 - 65535; i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error("no es un ZIP completo");
  const archivos = new Map<string, () => Promise<Uint8Array>>();
  let p = v.getUint32(fin + 16, true);
  for (let k = v.getUint16(fin + 10, true); k > 0; k--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("su índice está dañado");
    const metodo = v.getUint16(p + 10, true);
    const comprimido = v.getUint32(p + 20, true);
    const largoNombre = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const nombre = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + largoNombre));
    archivos.set(nombre, async () => {
      if (v.getUint32(local, true) !== 0x04034b50) throw new Error(`${nombre} está dañado`);
      const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const datos = zip.subarray(inicio, inicio + comprimido);
      if (metodo === 0) return datos;
      if (metodo !== 8) throw new Error(`${nombre} usa una compresión que no se lee aquí`);
      return porElTubo(datos, false);
    });
    p += 46 + largoNombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return archivos;
}

// ── El XML de un .xlsx ───────────────────────────────────────────────────────────────────────────────

const ENTIDADES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** Las entidades de XML (&amp;, &#237;) y los escapes de Office (_x000D_ es un retorno; _x005F_ es «_») */
function desescapar(texto: string): string {
  return texto
    .replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e: string) =>
      e.startsWith("#") ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTIDADES[e]!,
    )
    .replace(/_x([0-9a-fA-F]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

/** El texto de un <si> o un <is>: todos sus <t>, también los de cada tramo con formato, sin la fonética (<rPh>) */
const textoDe = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").replace(/<t(\s[^>]*)?\/>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map((m) => desescapar(m[1]!))
    .join("");

const atributo = (atributos: string, nombre: string) => atributos.match(new RegExp(`\\s${nombre}="([^"]*)"`))?.[1];

/** «AB12» → 27: la columna, desde 0 */
const columna = (ref: string) => [...ref.replace(/\d/g, "")].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0) - 1;

/**
 * Todas las hojas de un .xlsx, en el orden del libro, cada una por su relación (no siempre se llaman sheetN.xml). Sus
 * renglones van como vienen: el renglón que la hoja no trae queda como hueco del arreglo.
 */
async function leerXlsx(bytes: Uint8Array): Promise<{ hojas: { nombre: string; filas: Celda[][] }[]; fechas1904: boolean }> {
  const zip = archivosDelZip(bytes);
  const leer = async (ruta: string) => {
    const archivo = zip.get(ruta);
    return archivo ? new TextDecoder().decode(await archivo()) : null;
  };

  const libro = (await leer("xl/workbook.xml")) ?? "";
  const relaciones = [...((await leer("xl/_rels/workbook.xml.rels")) ?? "").matchAll(/<Relationship\b([^>]*)\/?>/g)].map((r) => r[1]!);
  const compartidas = [...((await leer("xl/sharedStrings.xml")) ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoDe(m[1]!));
  const hojas: { nombre: string; filas: Celda[][] }[] = [];
  for (const s of libro.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const id = atributo(s[1]!, "r:id");
    const destino = relaciones.find((r) => atributo(r, "Id") === id);
    const ruta = destino ? atributo(destino, "Target") ?? "" : "";
    const xml = ruta ? await leer(ruta.startsWith("/") ? ruta.slice(1) : `xl/${ruta}`) : null;
    if (xml !== null) hojas.push({ nombre: desescapar(atributo(s[1]!, "name") ?? ""), filas: renglonesDe(xml, compartidas) });
  }
  if (hojas.length === 0) {
    const sola = await leer("xl/worksheets/sheet1.xml");
    if (sola === null) throw new Error("no trae ninguna hoja");
    hojas.push({ nombre: "Hoja1", filas: renglonesDe(sola, compartidas) });
  }
  return { hojas, fechas1904: /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(libro) };
}

/** Lee todas las hojas de un .xlsx, cada una con su nombre y sus renglones densos (F2.0: la plantilla de una clínica) */
export async function leerLibro(bytes: Uint8Array): Promise<Libro> {
  if (!esZip(bytes)) throw new Error("Ese archivo no es un archivo de Excel (.xlsx).");
  let libro: Awaited<ReturnType<typeof leerXlsx>>;
  try {
    libro = await leerXlsx(bytes);
  } catch (e) {
    throw new Error(`No se pudo leer el archivo de Excel (${(e as Error).message}). Ábrelo y guárdalo otra vez como .xlsx.`);
  }
  return {
    hojas: libro.hojas.map(({ nombre, filas }) => {
      let ancho = 0;
      for (let i = 0; i < filas.length; i++) ancho = Math.max(ancho, sinVaciasAlFinal(filas[i] ?? []).length);
      return { nombre, filas: Array.from({ length: filas.length }, (_, i) => Array.from({ length: ancho }, (_, j) => filas[i]?.[j] ?? null)) };
    }),
    fechas1904: libro.fechas1904,
  };
}

/** Los renglones de una hoja: cada celda con su valor, en su columna; el renglón que no viene queda como hueco */
function renglonesDe(hoja: string, compartidas: string[]): Celda[][] {
  const filas: Celda[][] = [];
  const datos = hoja.match(/<sheetData[^>]*>([\s\S]*?)<\/sheetData>/)?.[1] ?? "";
  for (const r of datos.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const numero = Number(atributo(r[1]!, "r")) || filas.length + 1;
    const fila: Celda[] = [];
    let col = -1;
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = atributo(c[1]!, "r");
      col = ref ? columna(ref) : col + 1;
      const tipo = atributo(c[1]!, "t");
      const interior = c[2] ?? "";
      const v = interior.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let valor: Celda = null;
      if (tipo === "s") valor = v === undefined ? null : (compartidas[Number(v)] ?? null);
      else if (tipo === "inlineStr") valor = textoDe(interior.match(/<is>([\s\S]*?)<\/is>/)?.[1] ?? "");
      else if (tipo === "b") valor = v === undefined ? null : v === "1" ? "VERDADERO" : "FALSO";
      else if (v !== undefined && (tipo === "str" || tipo === "e" || tipo === "d")) valor = desescapar(v);
      else if (v !== undefined) valor = Number.isFinite(Number(v)) ? Number(v) : desescapar(v);
      if (valor !== null && valor !== "") fila[col] = valor;
    }
    filas[numero - 1] = fila;
  }
  return filas;
}

// ── Para las pruebas y los archivos de ejemplo: escribir un .xlsx ─────────────────────────────────────

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLA_CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Un ZIP con estos archivos, comprimidos (deflate, como Excel) o tal cual */
export async function zipear(archivos: Record<string, string | Uint8Array>, comprimir = true): Promise<Uint8Array> {
  const locales: Uint8Array[] = [];
  const centrales: Uint8Array[] = [];
  let desplazamiento = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const datos = typeof contenido === "string" ? new TextEncoder().encode(contenido) : contenido;
    const guardado = comprimir ? await porElTubo(datos, true) : datos;
    const n = new TextEncoder().encode(nombre);
    const local = new Uint8Array(30 + n.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true); // nombres en UTF-8
    l.setUint16(8, comprimir ? 8 : 0, true);
    l.setUint32(14, crc32(datos), true);
    l.setUint32(18, guardado.length, true);
    l.setUint32(22, datos.length, true);
    l.setUint16(26, n.length, true);
    local.set(n, 30);
    const central = new Uint8Array(46 + n.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, comprimir ? 8 : 0, true);
    c.setUint32(16, crc32(datos), true);
    c.setUint32(20, guardado.length, true);
    c.setUint32(24, datos.length, true);
    c.setUint16(28, n.length, true);
    c.setUint32(42, desplazamiento, true);
    central.set(n, 46);
    locales.push(local, guardado);
    centrales.push(central);
    desplazamiento += local.length + guardado.length;
  }
  const largoCentral = centrales.reduce((s, x) => s + x.length, 0);
  const fin = new Uint8Array(22);
  const f = new DataView(fin.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, centrales.length, true);
  f.setUint16(10, centrales.length, true);
  f.setUint32(12, largoCentral, true);
  f.setUint32(16, desplazamiento, true);
  const partes = [...locales, ...centrales, fin];
  const zip = new Uint8Array(partes.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const parte of partes) {
    zip.set(parte, p);
    p += parte.length;
  }
  return zip;
}

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const letras = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letras(Math.floor(i / 26) - 1) + letras(i % 26));

/** Una hoja para escribir en un libro */
export interface HojaParaEscribir {
  nombre: string;
  filas: Celda[][];
  /** el primer renglón, en negritas y fijo al bajar (por omisión, sí) */
  encabezado?: boolean;
  /** el ancho de cada columna, en caracteres */
  anchos?: number[];
  /** las columnas (desde 0) cuyos números son horas: van con formato h:mm, como las guarda Excel */
  horas?: number[];
}

// Los estilos: 0 normal, 1 negritas (el encabezado) y 2 la hora (el formato 20 de Excel, «h:mm»)
const ESTILOS =
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="20" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>';

/**
 * Un .xlsx con estas hojas, como lo guarda Excel: los textos como cadenas compartidas, el encabezado en negritas y fijo,
 * y las horas como fracción del día con su formato. Es la plantilla de una clínica nueva (F2.0) y los archivos de prueba.
 */
export async function escribirLibro(hojas: HojaParaEscribir[], opciones: { fechas1904?: boolean; comprimir?: boolean } = {}): Promise<Uint8Array> {
  const vistas = new Set<string>();
  for (const h of hojas) {
    if (!/^[^[\]:*?/\\]{1,31}$/.test(h.nombre) || vistas.has(h.nombre.toLowerCase())) {
      throw new Error(`«${h.nombre}» no sirve como nombre de hoja: hasta 31 caracteres, sin [ ] : * ? / \\ y sin repetirse`);
    }
    vistas.add(h.nombre.toLowerCase());
  }
  const cadenas: string[] = [];
  const indice = new Map<string, number>();
  const hojaXml = (h: HojaParaEscribir) => {
    const encabezado = h.encabezado ?? true;
    const renglones = h.filas.map((fila, i) => {
      const celdas = fila.map((valor, j) => {
        const ref = `${letras(j)}${i + 1}`;
        const estilo = encabezado && i === 0 ? ' s="1"' : typeof valor === "number" && h.horas?.includes(j) ? ' s="2"' : "";
        if (valor === null) return "";
        if (typeof valor === "number") return `<c r="${ref}"${estilo}><v>${valor}</v></c>`;
        if (!indice.has(valor)) indice.set(valor, cadenas.push(valor) - 1);
        return `<c r="${ref}" t="s"${estilo}><v>${indice.get(valor)}</v></c>`;
      });
      return `<row r="${i + 1}">${celdas.join("")}</row>`;
    });
    const fijo = encabezado
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : "";
    const anchos = h.anchos?.length
      ? `<cols>${h.anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
      : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${ns}>${fijo}${anchos}<sheetData>${renglones.join("")}</sheetData></worksheet>`;
  };
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const relacion = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const n = hojas.length;
  const archivos: Record<string, string> = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      `<Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/>` +
      hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${tipo}.worksheet+xml"/>`).join("") +
      `<Override PartName="/xl/sharedStrings.xml" ContentType="${tipo}.sharedStrings+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/></Types>`,
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      `<Relationship Id="rId1" Type="${relacion}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml":
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${ns} xmlns:r="${relacion}">` +
      `<workbookPr${opciones.fechas1904 ? ' date1904="1"' : ""}/><sheets>` +
      hojas.map((h, i) => `<sheet name="${escapar(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
      "</sheets></workbook>",
    "xl/_rels/workbook.xml.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${relacion}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `<Relationship Id="rId${n + 1}" Type="${relacion}/sharedStrings" Target="sharedStrings.xml"/>` +
      `<Relationship Id="rId${n + 2}" Type="${relacion}/styles" Target="styles.xml"/></Relationships>`,
  };
  hojas.forEach((h, i) => (archivos[`xl/worksheets/sheet${i + 1}.xml`] = hojaXml(h)));
  archivos["xl/sharedStrings.xml"] =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst ${ns} count="${cadenas.length}" uniqueCount="${cadenas.length}">` +
    `${cadenas.map((t) => `<si><t xml:space="preserve">${escapar(t)}</t></si>`).join("")}</sst>`;
  archivos["xl/styles.xml"] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${ns}>${ESTILOS}</styleSheet>`;
  return zipear(archivos, opciones.comprimir ?? true);
}

/** Un .xlsx de una hoja («Pacientes») con estos renglones: el archivo de ejemplo de la importación (1.3) */
export const escribirXlsx = (filas: Celda[][], opciones: { fechas1904?: boolean; comprimir?: boolean } = {}) =>
  escribirLibro([{ nombre: "Pacientes", filas }], opciones);
