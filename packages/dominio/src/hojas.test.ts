import { describe, expect, it } from "vitest";
import { escribirLibro, escribirXlsx, leerCsv, leerHoja, leerLibro, zipear } from "./hojas";

const bytes = (texto: string) => new TextEncoder().encode(texto);

describe("el CSV", () => {
  it("con comillas, comas y saltos de renglón adentro, y comillas dobles", () => {
    const texto = 'Nombre,Notas\r\n"González, Ana","dijo ""hola""\r\nen dos renglones"\r\nLuis,\r\n';
    expect(leerCsv(texto)).toEqual([
      ["Nombre", "Notas"],
      ["González, Ana", 'dijo "hola"\r\nen dos renglones'],
      ["Luis", ""],
    ]);
  });

  it("adivina el separador: coma, punto y coma (Excel en español) o tabulador", () => {
    expect(leerCsv("a;b;c\n1;2;3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
    expect(leerCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(leerCsv('a,b\n"1;2",3')).toEqual([["a", "b"], ["1;2", "3"]]);
  });

  it("lee UTF-8 (con o sin BOM) y también el ANSI que guarda Excel por omisión (Windows-1252)", async () => {
    const conBom = new Uint8Array([0xef, 0xbb, 0xbf, ...bytes("Nombre\nGonzález")]);
    expect((await leerHoja(conBom, "pacientes.csv")).filas).toEqual([["González"]]);
    // «González» y «Peña» en Windows-1252: á = 0xE1, ñ = 0xF1
    const ansi = new Uint8Array([...bytes("Nombre\nGonz"), 0xe1, ...bytes("lez Pe"), 0xf1, ...bytes("a")]);
    const hoja = await leerHoja(ansi, "pacientes.csv");
    expect(hoja.encabezados).toEqual(["Nombre"]);
    expect(hoja.filas).toEqual([["González Peña"]]);
  });
});

describe("el Excel (.xlsx)", () => {
  it("lee la primera hoja: textos, números, celdas vacías en medio y fechas como número", async () => {
    const archivo = await escribirXlsx([
      ["Nombre", "Celular", "Nacimiento", "Notas"],
      ["Ana González", 7771234567, 31122, null],
      ["Luis & Pérez", null, null, "sin teléfono"],
    ]);
    const hoja = await leerHoja(archivo, "pacientes.xlsx");
    expect(hoja.encabezados).toEqual(["Nombre", "Celular", "Nacimiento", "Notas"]);
    expect(hoja.filas).toEqual([
      ["Ana González", 7771234567, 31122, null],
      ["Luis & Pérez", null, null, "sin teléfono"],
    ]);
    expect(hoja.fechas1904).toBe(false);
  });

  it("también sin comprimir, y con el calendario de 1904 de las Mac viejas", async () => {
    const hoja = await leerHoja(await escribirXlsx([["a"], [1]], { comprimir: false, fechas1904: true }), "x.xlsx");
    expect(hoja.filas).toEqual([[1]]);
    expect(hoja.fechas1904).toBe(true);
  });

  it("como lo escriben Excel y otros: texto con formato, en línea, escapes, sin «r» en las celdas y la hoja por su relación", async () => {
    const archivo = await zipear({
      "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
      "xl/workbook.xml":
        '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr/><sheets>' +
        '<sheet name="Pacientes" sheetId="7" r:id="rId3"/><sheet name="Otra" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId3" Target="/xl/worksheets/hoja7.xml"/></Relationships>',
      "xl/sharedStrings.xml":
        '<sst><si><t>Nombre</t></si><si><r><rPr><b/></rPr><t xml:space="preserve">Ana </t></r><r><t>Ruiz</t></r><rPh><t>ルイス</t></rPh></si>' +
        "<si><t>L&#237;nea_x000D_dos &lt;b&gt;</t></si></sst>",
      "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>NO ES ESTA</t></is></c></row></sheetData></worksheet>',
      "xl/worksheets/hoja7.xml":
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Teléfono</t></is></c></row>' +
        '<row r="3"><c t="s"><v>1</v></c><c s="2"><v>5.512345678E9</v></c></row>' +
        '<row r="4"><c r="B4" t="s"><v>2</v></c><c r="C4" t="b"><v>1</v></c><c r="D4" s="1"/></row></sheetData></worksheet>',
    });
    const hoja = await leerHoja(archivo, "x.xlsx");
    expect(hoja.encabezados).toEqual(["Nombre", "Teléfono"]);
    expect(hoja.filas).toEqual([
      [null, null, null],
      ["Ana Ruiz", 5512345678, null],
      [null, "Línea\rdos <b>", "VERDADERO"],
    ]);
  });

  it("un libro con varias hojas: cada una por su nombre, en su orden, con su encabezado (la plantilla de F2.0)", async () => {
    const archivo = await escribirLibro([
      { nombre: "Instrucciones", filas: [["Llene una hoja por tema."]], encabezado: false, anchos: [100] },
      { nombre: "Clínica", filas: [["Nombre de la clínica", "Aviso"], ["Clínica Uno (ficticia)", "https://uno.example/aviso"]] },
      // las horas, como las guarda Excel: la fracción del día, con formato de hora
      { nombre: "Horarios", filas: [["Doctor", "Abre", "Cierra"], ["Dra. Uno", 0.375, 0.5833333333333334], [], ["Dr. Dos", "16:00", null]], horas: [1, 2] },
    ]);
    const libro = await leerLibro(archivo);
    expect(libro.hojas.map((h) => h.nombre)).toEqual(["Instrucciones", "Clínica", "Horarios"]);
    expect(libro.hojas[1]!.filas).toEqual([
      ["Nombre de la clínica", "Aviso"],
      ["Clínica Uno (ficticia)", "https://uno.example/aviso"],
    ]);
    // denso: el renglón vacío sigue en su lugar (el 3 de Excel) y los huecos en null
    expect(libro.hojas[2]!.filas).toEqual([
      ["Doctor", "Abre", "Cierra"],
      ["Dra. Uno", 0.375, 0.5833333333333334],
      [null, null, null],
      ["Dr. Dos", "16:00", null],
    ]);
    expect(libro.fechas1904).toBe(false);
    // leerHoja sigue leyendo la primera
    expect((await leerHoja(archivo, "plantilla.xlsx")).encabezados).toEqual(["Llene una hoja por tema."]);
  });

  it("escribe un libro que Excel abre: encabezado en negritas y fijo, anchos y formato de hora", async () => {
    const archivo = await escribirLibro([{ nombre: "Horarios", filas: [["Abre"], [0.375]], horas: [0], anchos: [12] }], { comprimir: false });
    const texto = new TextDecoder().decode(archivo);
    expect(texto).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(texto).toContain('<col min="1" max="1" width="12" customWidth="1"/>');
    expect(texto).toMatch(/<c r="A1" t="s" s="1">/); // el encabezado, en negritas
    expect(texto).toMatch(/<c r="A2" s="2"><v>0.375<\/v>/); // la hora, con su formato (h:mm)
    expect(texto).toContain('numFmtId="20"');
    await expect(escribirLibro([{ nombre: "Una/hoja", filas: [] }])).rejects.toThrow(/nombre de hoja/);
  });

  it("un archivo que no es ni CSV ni .xlsx dice qué hacer", async () => {
    await expect(leerHoja(bytes("cualquier cosa"), "pacientes.xls")).rejects.toThrow(/\.xlsx o \.csv/);
    await expect(leerHoja(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), "roto.xlsx")).rejects.toThrow(/No se pudo leer/);
    await expect(leerLibro(bytes("Nombre,Correo"))).rejects.toThrow(/no es un archivo de Excel/);
    await expect(leerLibro(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).rejects.toThrow(/No se pudo leer/);
  });
});
