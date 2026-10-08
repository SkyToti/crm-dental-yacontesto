/**
 * Leer la hoja que trae la clínica para importar a sus pacientes (subfase 1.3): CSV o Excel (.xlsx), sin
 * dependencias (decisión de Diego, 7-oct-2026; docs/decisiones/0007).
 *
 * - El CSV puede venir separado por comas, por punto y coma (Excel en español) o por tabuladores, y en UTF-8 o en el
 *   ANSI (Windows-1252) con el que Excel guarda «CSV» por omisión: si no es UTF-8 válido, se lee como ANSI.
 * - El .xlsx es un ZIP con XML adentro: se descomprime con el DecompressionStream que ya traen el navegador y Node,
 *   y se lee la primera hoja. Las fechas de Excel llegan como número (días desde 1900, o desde 1904 en las Mac
 *   viejas): las convierte la importación, cuando sabe que esa columna es una fecha.
 *
 * escribirXlsx y zipear son para las pruebas y los archivos de ejemplo: la app no los usa.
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

/** Lee un CSV o un .xlsx, según lo que traiga adentro (un .xlsx empieza como ZIP: «PK») */
export async function leerHoja(bytes: Uint8Array, nombre: string): Promise<Hoja> {
  const esZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (esZip) {
    let libro: { filas: Celda[][]; fechas1904: boolean };
    try {
      libro = await leerXlsx(bytes);
    } catch (e) {
      throw new Error(`No se pudo leer el archivo de Excel (${(e as Error).message}). Ábrelo y guárdalo otra vez como .xlsx o .csv.`);
    }
    const [primera = [], ...resto] = libro.filas;
    return { encabezados: sinVaciasAlFinal(primera).map(comoTexto), filas: resto, fechas1904: libro.fechas1904 };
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

async function leerXlsx(bytes: Uint8Array): Promise<{ filas: Celda[][]; fechas1904: boolean }> {
  const zip = archivosDelZip(bytes);
  const leer = async (ruta: string) => {
    const archivo = zip.get(ruta);
    return archivo ? new TextDecoder().decode(await archivo()) : null;
  };

  // La primera hoja del libro, por su relación (no siempre se llama sheet1.xml)
  const libro = (await leer("xl/workbook.xml")) ?? "";
  const relaciones = (await leer("xl/_rels/workbook.xml.rels")) ?? "";
  const id = atributo(libro.match(/<sheet\b([^>]*)\/?>/)?.[1] ?? "", "r:id");
  const destino = [...relaciones.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((r) => r[1]!).find((r) => atributo(r, "Id") === id);
  const ruta = destino ? atributo(destino, "Target") ?? "" : "";
  const hoja = (await leer(ruta.startsWith("/") ? ruta.slice(1) : `xl/${ruta}`)) ?? (await leer("xl/worksheets/sheet1.xml"));
  if (hoja === null) throw new Error("no trae ninguna hoja");

  const compartidas = [...((await leer("xl/sharedStrings.xml")) ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoDe(m[1]!));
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

  // Denso: cada renglón del mismo ancho (el de los datos) y los huecos en null; el encabezado, tal cual. Por índice,
  // no con map: los renglones que la hoja no trae son huecos del arreglo, y map se los salta.
  let ancho = 0;
  for (let i = 1; i < filas.length; i++) ancho = Math.max(ancho, sinVaciasAlFinal(filas[i] ?? []).length);
  const denso = Array.from({ length: filas.length }, (_, i) =>
    i === 0 ? (filas[0] ?? []) : Array.from({ length: ancho }, (_, j) => filas[i]?.[j] ?? null),
  );
  return { filas: denso, fechas1904: /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(libro) };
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

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const letras = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letras(Math.floor(i / 26) - 1) + letras(i % 26));

/** Un .xlsx de una hoja con estos renglones: los textos como cadenas compartidas, como lo guarda Excel */
export async function escribirXlsx(filas: Celda[][], opciones: { fechas1904?: boolean; comprimir?: boolean } = {}): Promise<Uint8Array> {
  const cadenas: string[] = [];
  const indice = new Map<string, number>();
  const renglones = filas.map((fila, i) => {
    const celdas = fila.map((valor, j) => {
      const ref = `${letras(j)}${i + 1}`;
      if (valor === null) return "";
      if (typeof valor === "number") return `<c r="${ref}"><v>${valor}</v></c>`;
      if (!indice.has(valor)) indice.set(valor, cadenas.push(valor) - 1);
      return `<c r="${ref}" t="s"><v>${indice.get(valor)}</v></c>`;
    });
    return `<row r="${i + 1}">${celdas.join("")}</row>`;
  });
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  return zipear(
    {
      "[Content_Types].xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
      "_rels/.rels":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      "xl/workbook.xml":
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<workbookPr${opciones.fechas1904 ? ' date1904="1"' : ""}/><sheets><sheet name="Pacientes" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
      "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${ns}><sheetData>${renglones.join("")}</sheetData></worksheet>`,
      "xl/sharedStrings.xml":
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst ${ns} count="${cadenas.length}" uniqueCount="${cadenas.length}">` +
        `${cadenas.map((t) => `<si><t xml:space="preserve">${escapar(t)}</t></si>`).join("")}</sst>`,
    },
    opciones.comprimir ?? true,
  );
}
