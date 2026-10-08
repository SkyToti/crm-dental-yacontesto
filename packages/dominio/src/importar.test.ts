import { describe, expect, it } from "vitest";
import type { Celda, Hoja } from "./hojas";
import {
  adivinarMapeo,
  armarPlan,
  bloques,
  cuadra,
  ensayar,
  fechaDeCelda,
  faltaEnMapeo,
  ordenDeLasFechas,
  prepararFilas,
  repetidasEnArchivo,
  type Coincidencia,
  type FilaImportada,
} from "./importar";

const HOY = "2026-10-07";
// CURP ficticias, armadas con X: la de 008_pacientes y otra con el verificador calculado a mano
const CURP_A = "XAXX000101HNEXXXA5";
const CURP_B = "XEXX010101MNEXXXA4";

describe("las columnas se adivinan por su encabezado", () => {
  it("nombre y apellidos por separado, con acentos, mayúsculas y lo que traiga entre paréntesis", () => {
    expect(
      adivinarMapeo(["Nombre", "Apellido Materno", "Apellido Paterno", "Teléfono Celular", "E-mail", "Fecha de Nacimiento (dd/mm/aaaa)", "CURP", "Notas"]),
    ).toEqual({ nombres: 0, apellido_materno: 1, apellido_paterno: 2, telefono: 3, correo: 4, fecha_nacimiento: 5, curp: 6 });
  });
  it("el nombre completo en una columna", () => {
    expect(adivinarMapeo(["PACIENTE", "CEL.", "F. NAC."])).toEqual({ nombre_completo: 0, telefono: 1, fecha_nacimiento: 2 });
    // «Nombre» sin columnas de apellidos es el nombre completo
    expect(adivinarMapeo(["Nombre", "Tel"])).toEqual({ nombre_completo: 0, telefono: 1 });
  });
  it("sin una columna de nombre no se puede importar", () => {
    expect(faltaEnMapeo({ telefono: 0 })).toMatch(/nombre/);
    expect(faltaEnMapeo({ nombres: 0 })).toBeNull();
    expect(faltaEnMapeo({ nombre_completo: 2 })).toBeNull();
  });
});

describe("las fechas, como vengan", () => {
  it("de Excel: un número de días desde 1900 (o desde 1904 en las Mac viejas)", () => {
    expect(fechaDeCelda(31121, false)).toBe("1985-03-15");
    expect(fechaDeCelda(31121 - 1462, true)).toBe("1985-03-15");
    expect(fechaDeCelda(36526, false)).toBe("2000-01-01");
  });
  it("escritas: día/mes/año, con año de dos dígitos, o año-mes-día", () => {
    expect(fechaDeCelda("15/03/1985", false)).toBe("1985-03-15");
    expect(fechaDeCelda("15-3-85", false)).toBe("1985-03-15");
    expect(fechaDeCelda("1/2/05", false)).toBe("2005-02-01");
    expect(fechaDeCelda("15.03.1985", false)).toBe("1985-03-15");
    expect(fechaDeCelda("1985-03-15", false)).toBe("1985-03-15");
    expect(fechaDeCelda("1985-03-15 00:00:00", false)).toBe("1985-03-15");
  });
  it("lo que no es una fecha que existe, no", () => {
    for (const mala of ["31/02/1985", "03/15/1985", "ayer", "", null, 0]) expect(fechaDeCelda(mala, false), String(mala)).toBeNull();
  });
});

describe("el orden de las fechas: día/mes (México) o mes/día (un sistema gringo)", () => {
  const hojaCon = (fechas: Celda[]): Hoja => ({
    encabezados: ["Paciente", "Nacimiento"],
    fechas1904: false,
    filas: fechas.map((f, i) => [`Paciente ${i} (ficticio)`, f]),
  });

  it("la misma fecha escrita se lee en el orden que se le diga; año-mes-día y el número de Excel no cambian", () => {
    expect(fechaDeCelda("03/05/1985", false, "dia-mes")).toBe("1985-05-03");
    expect(fechaDeCelda("03/05/1985", false, "mes-dia")).toBe("1985-03-05");
    expect(fechaDeCelda("03/25/1980", false, "mes-dia")).toBe("1980-03-25");
    expect(fechaDeCelda("25/03/1980", false, "mes-dia")).toBeNull();
    expect(fechaDeCelda("1985-03-15", false, "mes-dia")).toBe("1985-03-15");
    expect(fechaDeCelda(31121, false, "mes-dia")).toBe("1985-03-15");
  });

  it("los datos dicen el orden cuando alguna fecha solo cuadra de una forma", () => {
    expect(ordenDeLasFechas(hojaCon(["03/05/1985", "25/03/1980", "01/02/1990"]), 1)).toEqual({
      orden: "dia-mes",
      mezcladas: false,
      prueba: { n: 3, texto: "25/03/1980" },
      contraria: null,
      escritas: 3,
      ambiguas: 2,
    });
    expect(ordenDeLasFechas(hojaCon(["03/05/1985", "03/25/1980"]), 1)).toMatchObject({ orden: "mes-dia", prueba: { n: 3, texto: "03/25/1980" } });
  });

  it("si ninguna lo dice (día y mes de 12 o menos), no adivina: hay que preguntar", () => {
    expect(ordenDeLasFechas(hojaCon(["03/05/1985", "01/02/1990", "12/11/2001"]), 1)).toEqual({
      orden: null,
      mezcladas: false,
      prueba: null,
      contraria: null,
      escritas: 3,
      ambiguas: 3,
    });
  });

  it("si vienen mezcladas, gana la mayoría y se sabe cuál es la que no cuadra", () => {
    expect(ordenDeLasFechas(hojaCon(["25/03/1980", "30/01/1999", "03/25/1981", "31/02/1990"]), 1)).toEqual({
      orden: "dia-mes",
      mezcladas: true,
      prueba: { n: 2, texto: "25/03/1980" },
      contraria: { n: 4, texto: "03/25/1981" },
      escritas: 4,
      ambiguas: 0,
    });
  });

  it("no hace falta preguntar si el orden no cambia ninguna fecha", () => {
    // 05/05 se lee igual de las dos formas; 31/02 no existe de ninguna
    expect(ordenDeLasFechas(hojaCon(["05/05/1985", "31/02/1990"]), 1)).toMatchObject({ orden: null, escritas: 2, ambiguas: 0 });
    // año-mes-día, los números de Excel y lo que no es fecha no cuentan
    expect(ordenDeLasFechas(hojaCon(["1985-03-15", 31121, null, "ayer"]), 1)).toMatchObject({ orden: null, escritas: 0, ambiguas: 0 });
    expect(ordenDeLasFechas(hojaCon(["25/03/1980"]), undefined).escritas).toBe(0);
  });

  it("la importación usa el orden elegido: un archivo gringo entra con sus fechas bien", () => {
    const { filas } = prepararFilas(hojaCon(["03/05/1985", "12/31/1990", "31/12/1990"]), { nombre_completo: 0, fecha_nacimiento: 1 }, HOY, {
      ordenFechas: "mes-dia",
    });
    expect(filas.map((f) => f.datos?.fecha_nacimiento)).toEqual(["1985-03-05", "1990-12-31", null]);
    expect(filas[2]?.avisos[0]).toMatch(/no cuadra como mes\/día\/año/);
  });
});

describe("cada renglón, limpio", () => {
  const hoja: Hoja = {
    encabezados: ["Nombre", "Apellido paterno", "Apellido materno", "Celular", "Correo", "Nacimiento", "CURP"],
    fechas1904: false,
    filas: [
      ["Ana", "González", "Ruiz", "777 123 4567", " Ana@Ejemplo.TEST ", "15/03/1985", "xaxx000101hnexxxa5"],
      ["Luis", "Pérez", null, 7771234568, null, 31121, null],
      [null, null, null, "777 000 0000", null, null, null],
      [null, "", null, null, " ", null, null],
      ["Marta", "Díaz", "", "123", "no es correo", "45/45/1990", "XAXX000101HNEXXXA4"],
      ["Jorge", "Ruiz", null, "tel. 777 111 2222 / 777 333 4444", null, null, null],
      ["Elena", "Mora", null, null, null, "2030-01-01", null],
    ],
  };
  const { filas, vacias } = prepararFilas(hoja, adivinarMapeo(hoja.encabezados), HOY);

  it("junta el nombre, pasa el teléfono a E.164 y la fecha de Excel a fecha", () => {
    expect(filas[0]).toEqual({
      n: 2,
      datos: { nombre: "Ana González Ruiz", telefono: "+527771234567", correo: "ana@ejemplo.test", fecha_nacimiento: "1985-03-15", curp: CURP_A },
      error: null,
      avisos: [],
    });
    expect(filas[1]?.datos).toEqual({ nombre: "Luis Pérez", telefono: "+527771234568", correo: null, fecha_nacimiento: "1985-03-15", curp: null });
  });
  it("sin nombre no entra; un renglón vacío ni se cuenta", () => {
    expect(filas[2]).toMatchObject({ n: 4, datos: null, error: "Sin nombre" });
    expect(vacias).toBe(1);
    expect(filas.map((f) => f.n)).toEqual([2, 3, 4, 6, 7, 8]);
  });
  it("un dato opcional que no sirve se descarta con aviso, y el paciente sí entra", () => {
    expect(filas[3]?.datos).toEqual({ nombre: "Marta Díaz", telefono: null, correo: null, fecha_nacimiento: null, curp: null });
    expect(filas[3]?.avisos).toHaveLength(4);
    expect(filas[3]?.avisos.join(" ")).toMatch(/Teléfono «123»/);
    expect(filas[5]?.avisos[0]).toMatch(/futura/);
  });
  it("de varios teléfonos en una celda, el primero que sirve", () => {
    expect(filas[4]?.datos?.telefono).toBe("+527771112222");
  });
});

const fila = (n: number, nombre: string, telefono: string | null, curp: string | null = null): FilaImportada => ({
  n,
  datos: { nombre, telefono, correo: null, fecha_nacimiento: null, curp },
  error: null,
  avisos: [],
});

describe("los repetidos dentro del archivo", () => {
  it("la misma CURP, o el mismo teléfono con el mismo nombre (sin acentos ni mayúsculas); no el teléfono solo", () => {
    const filas = [
      fila(2, "Ana Ruiz", "+520000000001", CURP_A),
      fila(3, "Ana R.", "+520000000002", CURP_A),
      fila(4, "Pedro Ruiz", "+520000000003"),
      fila(5, "pedro  RUÍZ", "+520000000003"),
      fila(6, "Luisa Ruiz", "+520000000003"),
      fila(7, "Sin Datos", null),
      fila(8, "Sin Datos", null),
      { n: 9, datos: null, error: "Sin nombre", avisos: [] },
    ];
    const { unicas, repetidas } = repetidasEnArchivo(filas);
    expect(repetidas.map((r) => [r.fila.n, r.de])).toEqual([
      [3, 2],
      [5, 4],
    ]);
    expect(unicas.map((f) => f.n)).toEqual([2, 4, 6, 7, 8]);
  });
});

describe("el plan del ensayo", () => {
  const filas = [fila(2, "Ana Ruiz", "+520000000001", CURP_A), fila(3, "Pedro Ruiz", "+520000000003"), fila(4, "Luisa Ruiz", "+520000000004"), fila(5, "Nueva", null), fila(6, "Otra vez", null, CURP_A)];
  const coincidencias: Coincidencia[] = [
    { n: 2, paciente_id: "p1", nombre: "Ana Ruiz", por: "curp", mismo_nombre: true },
    { n: 3, paciente_id: "p2", nombre: "Pedro Ruiz", por: "telefono", mismo_nombre: true },
    { n: 4, paciente_id: "p3", nombre: "Mamá Ruiz", por: "telefono", mismo_nombre: false },
  ];
  const plan = armarPlan({ filas: [...filas, { n: 7, datos: null, error: "Sin nombre", avisos: [] }], vacias: 2 }, coincidencias);

  it("ya existían: por CURP, o por teléfono con el mismo nombre; el mismo teléfono con otro nombre entra, con aviso", () => {
    expect(plan.existentes.map((e) => [e.fila.n, e.por, e.nombre])).toEqual([
      [2, "curp", "Ana Ruiz"],
      [3, "telefono", "Pedro Ruiz"],
    ]);
    expect(plan.nuevas.map((f) => f.n)).toEqual([4, 5]);
    expect(plan.avisos).toEqual([{ n: 4, texto: "Comparte teléfono con Mamá Ruiz: entra como paciente nuevo. Revisa que no sea la misma persona." }]);
    expect(plan.repetidas.map((r) => [r.fila.n, r.de])).toEqual([[6, 2]]);
    expect(plan.errores.map((f) => f.n)).toEqual([7]);
    expect(plan.sinLlave).toBe(1); // «Nueva»: sin teléfono ni CURP, no hay con qué compararla
  });
  it("y cuadra: los renglones son nuevos + ya existían + repetidos + con errores", () => {
    expect(plan.filas).toBe(6);
    expect(plan.vacias).toBe(2);
    expect(cuadra(plan)).toBe(true);
  });
});

describe("cuadra siempre", () => {
  it("con 300 hojas al azar: nombres, teléfonos y CURP repetidos, vacíos y errores", async () => {
    let semilla = 11;
    const r = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
    const de = <T>(lista: T[]) => lista[Math.floor(r() * lista.length)]!;
    for (let caso = 0; caso < 300; caso++) {
      const hoja: Hoja = {
        encabezados: ["Paciente", "Celular", "CURP"],
        fechas1904: false,
        filas: Array.from({ length: Math.floor(r() * 40) }, () => [
          de(["Ana Ruiz", "ana ruiz", "Pedro Ruiz", "", null, "Luisa Mora"]),
          de(["777 000 0001", "7770000002", null, "", "123"]),
          de([CURP_A, CURP_B, null, "MALA"]),
        ]),
      };
      const plan = await ensayar(hoja, adivinarMapeo(hoja.encabezados), HOY, async (candidatos) =>
        candidatos.filter(() => r() < 0.3).map((c) => ({ n: c.n, paciente_id: "x", nombre: "X", por: de(["curp", "telefono"]), mismo_nombre: r() < 0.5 })),
      );
      expect(cuadra(plan), `caso ${caso}`).toBe(true);
      expect(plan.filas + plan.vacias, `caso ${caso}`).toBe(hoja.filas.length);
    }
  });

  it("le pregunta a la base por bloques", async () => {
    const tamanos: number[] = [];
    // Solo se pregunta por quien trae teléfono o CURP: sin ellos no hay con qué compararlo
    const hoja: Hoja = {
      encabezados: ["Paciente", "Celular"],
      fechas1904: false,
      filas: [
        ...Array.from({ length: 1201 }, (_, i): Celda[] => [`Paciente ${i} (ficticio)`, `000${String(i).padStart(7, "0")}`]),
        ["Sin teléfono (ficticio)", null],
      ],
    };
    await ensayar(hoja, { nombre_completo: 0, telefono: 1 }, HOY, async (c) => (tamanos.push(c.length), []), { tamano: 500 });
    expect(tamanos).toEqual([500, 500, 201]);
    expect(bloques([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
