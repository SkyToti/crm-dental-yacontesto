import { describe, expect, it } from "vitest";
import {
  ABAJO,
  ARRIBA,
  denticionPorEdad,
  diasConCambios,
  esPiezaFDI,
  estadoEn,
  eventoContrario,
  marcaNueva,
  nombrePieza,
  piezasDe,
  type EventoOdontograma,
} from "./odontograma";

const CDMX = "America/Mexico_City";

let orden = 0;
/** Un evento del odontograma como lo devuelve la base, con su orden creciente */
function evento(pieza: number, cara: EventoOdontograma["cara"], hallazgo: EventoOdontograma["hallazgo"],
                estado: EventoOdontograma["estado"], registrado: string, accion: EventoOdontograma["accion"] = "marca"): EventoOdontograma {
  orden += 1;
  return { id: `e${orden}`, orden, pieza, cara, hallazgo, estado, accion, registrado_en: registrado, doctor_id: "dr", autor_id: "u" };
}

describe("la notación FDI (NOM-013-SSA2-2015, 9.2.2.8)", () => {
  it("permanentes: cuadrantes 1 a 4, piezas 1 a 8; temporales: cuadrantes 5 a 8, piezas 1 a 5", () => {
    expect([11, 18, 21, 28, 31, 38, 41, 48].every(esPiezaFDI)).toBe(true);
    expect([51, 55, 61, 65, 71, 75, 81, 85].every(esPiezaFDI)).toBe(true);
    expect([10, 19, 49, 56, 66, 76, 86, 9, 90, 0].some(esPiezaFDI)).toBe(false);
  });

  it("las filas se dibujan como en la boca: la derecha del paciente a la izquierda de quien mira", () => {
    expect(ARRIBA.permanente).toEqual([18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]);
    expect(ABAJO.permanente).toEqual([48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]);
    expect(ARRIBA.temporal).toEqual([55, 54, 53, 52, 51, 61, 62, 63, 64, 65]);
    expect(ABAJO.temporal).toEqual([85, 84, 83, 82, 81, 71, 72, 73, 74, 75]);
  });

  it("la dentición se elige por edad, y se puede cambiar: 52 piezas en la mixta", () => {
    expect(denticionPorEdad(4)).toBe("temporal");
    expect(denticionPorEdad(8)).toBe("mixta");
    expect(denticionPorEdad(30)).toBe("permanente");
    expect(denticionPorEdad(null)).toBe("permanente");
    expect(piezasDe("mixta")).toHaveLength(52);
    expect(piezasDe("temporal")).toHaveLength(20);
  });

  it("cada pieza dice su nombre, también las temporales (que no tienen premolares)", () => {
    expect(nombrePieza(16)).toBe("primer molar superior derecho");
    expect(nombrePieza(38)).toBe("tercer molar inferior izquierdo");
    expect(nombrePieza(54)).toBe("primer molar temporal superior derecho");
    expect(nombrePieza(73)).toBe("canino temporal inferior izquierdo");
  });
});

describe("una marca nueva se valida antes de mandarla", () => {
  it("con la pieza FDI, la zona (o la pieza completa), el hallazgo y su estado", () => {
    expect(marcaNueva.safeParse({ pieza: 16, cara: "oclusal", hallazgo: "caries", estado: "por_tratar" }).success).toBe(true);
    expect(marcaNueva.safeParse({ pieza: 55, cara: null, hallazgo: "extraccion", estado: "por_tratar", accion: "marca" }).success).toBe(true);
    expect(marcaNueva.safeParse({ pieza: 19, cara: null, hallazgo: "caries", estado: "por_tratar" }).success).toBe(false);
    expect(marcaNueva.safeParse({ pieza: 16, cara: "lingual", hallazgo: "caries", estado: "por_tratar" }).success).toBe(false);
    expect(marcaNueva.safeParse({ pieza: 16, cara: null, hallazgo: "caries", estado: "sugerido" }).success).toBe(false);
  });
});

describe("el odontograma de una fecha: de cada zona cuenta su último evento", () => {
  orden = 0;
  const eventos = [
    evento(26, "oclusal", "caries", "por_tratar", "2026-09-01T16:00:00Z"),
    evento(11, null, "fractura", "por_tratar", "2026-09-10T16:00:00Z"),
    evento(26, "oclusal", "restauracion", "realizado", "2026-09-10T16:00:00Z"),
    evento(26, "oclusal", "restauracion", "realizado", "2026-09-20T16:00:00Z", "quita"),
    evento(16, "conducto", "endodoncia", "por_tratar", "2026-10-01T16:00:00Z"),
  ];

  it("antes del primer evento está limpio", () => {
    expect(estadoEn(eventos, new Date("2026-08-31T00:00:00Z"))).toEqual([]);
  });

  it("después, la caries de 26; luego restaurada y la fractura de 11; luego quitada la restauración", () => {
    expect(estadoEn(eventos, new Date("2026-09-05T00:00:00Z")).map((m) => [m.pieza, m.cara, m.hallazgo, m.estado])).toEqual([
      [26, "oclusal", "caries", "por_tratar"],
    ]);
    expect(estadoEn(eventos, new Date("2026-09-15T00:00:00Z")).map((m) => [m.pieza, m.cara, m.hallazgo, m.estado])).toEqual([
      [11, null, "fractura", "por_tratar"],
      [26, "oclusal", "restauracion", "realizado"],
    ]);
    expect(estadoEn(eventos).map((m) => [m.pieza, m.cara, m.hallazgo])).toEqual([
      [11, null, "fractura"],
      [16, "conducto", "endodoncia"],
    ]);
  });

  it("dos eventos del mismo instante cuentan en su orden, no en el del arreglo", () => {
    const mismos = [eventos[2]!, eventos[1]!].reverse();
    expect(estadoEn([eventos[0]!, ...mismos], new Date("2026-09-15T00:00:00Z")).find((m) => m.pieza === 26)?.hallazgo).toBe("restauracion");
  });

  it("cada marca dice desde cuándo y con qué evento", () => {
    const [fractura] = estadoEn(eventos, new Date("2026-09-15T00:00:00Z"));
    expect(fractura).toMatchObject({ desde: "2026-09-10T16:00:00Z", evento: "e2" });
  });

  it("los días con cambios, en la hora de la sucursal y del más reciente al primero (el primero es el inicial)", () => {
    expect(diasConCambios(eventos, CDMX)).toEqual(["2026-10-01", "2026-09-20", "2026-09-10", "2026-09-01"]);
    // las 23:30 del 1 de septiembre en Cuernavaca ya son el 2 en UTC: cuenta el día de la sucursal
    expect(diasConCambios([evento(11, null, "caries", "por_tratar", "2026-09-02T05:30:00Z")], CDMX)).toEqual(["2026-09-01"]);
  });
});

describe("deshacer es agregar el evento contrario: nada se borra", () => {
  orden = 0;
  const caries = evento(26, "oclusal", "caries", "por_tratar", "2026-09-01T16:00:00Z");
  const restauracion = evento(26, "oclusal", "restauracion", "realizado", "2026-09-10T16:00:00Z");
  const nueva = evento(11, null, "fractura", "por_tratar", "2026-09-10T16:00:00Z");

  it("si la zona tenía algo antes, lo vuelve a poner", () => {
    expect(eventoContrario([caries, restauracion], restauracion)).toEqual({
      pieza: 26, cara: "oclusal", hallazgo: "caries", estado: "por_tratar", accion: "marca",
    });
  });

  it("si estaba limpia, la quita", () => {
    expect(eventoContrario([caries, restauracion, nueva], nueva)).toEqual({
      pieza: 11, cara: null, hallazgo: "fractura", estado: "por_tratar", accion: "quita",
    });
  });

  it("deshacer un «quita» vuelve a poner lo que se quitó", () => {
    const quita = evento(26, "oclusal", "restauracion", "realizado", "2026-09-20T16:00:00Z", "quita");
    expect(eventoContrario([caries, restauracion, quita], quita)).toEqual({
      pieza: 26, cara: "oclusal", hallazgo: "restauracion", estado: "realizado", accion: "marca",
    });
  });

  it("y aplicado, deja la zona como estaba", () => {
    const contrario = eventoContrario([caries, restauracion], restauracion)!;
    const despues = [caries, restauracion, { ...restauracion, ...contrario, id: "x", orden: 99 }];
    expect(estadoEn(despues).map((m) => [m.pieza, m.cara, m.hallazgo, m.estado])).toEqual([[26, "oclusal", "caries", "por_tratar"]]);
  });
});
