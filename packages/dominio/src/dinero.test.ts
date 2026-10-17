import { describe, expect, it } from "vitest";
import {
  CENTAVOS_MAXIMOS,
  METODOS,
  aTexto,
  centavosDe,
  centavosDeLaBase,
  descuentoPorPorcentaje,
  esTextoDeLaBase,
  pareceNumeroDeTarjeta,
  pesos,
  revisarCobro,
  revisarCorte,
  revisarFirma,
  revisarPartida,
  sumar,
} from "./dinero";

describe("el dinero se cuenta en centavos enteros", () => {
  it("lee lo que alguien escribe, con o sin comas, signo de pesos o centavos", () => {
    expect(centavosDe("1,234.50")).toBe(123450);
    expect(centavosDe("$1234.5")).toBe(123450);
    expect(centavosDe(" 80 ")).toBe(8000);
    expect(centavosDe("80.")).toBe(8000);
    expect(centavosDe(".5")).toBe(50);
    expect(centavosDe("0.10")).toBe(10);
    expect(centavosDe("2,500 MXN")).toBe(250000);
    expect(centavosDe("9,999,999,999.99")).toBe(CENTAVOS_MAXIMOS);
  });

  it("no adivina: lo que no se entiende, negativo o con más de dos decimales es null", () => {
    for (const t of ["", "abc", "-5", "12.345", "1,23.00", "1.2.3", "10,00", "10000000000.00", "1e3", "١٢٣"]) {
      expect(centavosDe(t), t).toBeNull();
    }
  });

  it("0.1 + 0.2 suma 0.30 exactos", () => {
    expect(aTexto(sumar([centavosDe("0.1")!, centavosDe("0.2")!]))).toBe("0.30");
  });

  it("escribe el texto que pide la base, sin comas ni signo", () => {
    expect(aTexto(123450)).toBe("1234.50");
    expect(aTexto(5)).toBe("0.05");
    expect(aTexto(0)).toBe("0.00");
    expect(aTexto(CENTAVOS_MAXIMOS)).toBe("9999999999.99");
    expect(() => aTexto(-1)).toThrow();
    expect(() => aTexto(1.5)).toThrow();
    for (const c of [0, 5, 99, 100, 123450, CENTAVOS_MAXIMOS]) expect(esTextoDeLaBase(aTexto(c))).toBe(true);
  });

  it("lee lo que manda la base: un numeric de JSON, o texto, también negativo (saldo a favor)", () => {
    expect(centavosDeLaBase(1234.5)).toBe(123450);
    expect(centavosDeLaBase(0.3)).toBe(30);
    expect(centavosDeLaBase("1400.00")).toBe(140000);
    expect(centavosDeLaBase(-150)).toBe(-15000);
    expect(centavosDeLaBase("-231.60")).toBe(-23160);
    expect(centavosDeLaBase(null)).toBe(0);
    expect(() => centavosDeLaBase("mil")).toThrow();
  });

  it("muestra pesos como en México", () => {
    expect(pesos(123450)).toBe("$1,234.50");
    expect(pesos(0)).toBe("$0.00");
    expect(pesos(-15000)).toBe("-$150.00");
  });

  it("un porcentaje de descuento sale en centavos, redondeado al centavo", () => {
    expect(descuentoPorPorcentaje(90000, 10)).toBe(9000);
    expect(descuentoPorPorcentaje(12345, 33.3)).toBe(4111);
    expect(descuentoPorPorcentaje(90000, 100)).toBe(90000);
    expect(descuentoPorPorcentaje(90000, 101)).toBeNull();
    expect(descuentoPorPorcentaje(90000, -1)).toBeNull();
  });

  it("reconoce un número de tarjeta en la referencia, como la base: 13 dígitos o más", () => {
    expect(pareceNumeroDeTarjeta("4111 1111 1111 1111")).toBe(true);
    expect(pareceNumeroDeTarjeta("4111-1111-1111-1")).toBe(true);
    expect(pareceNumeroDeTarjeta("Aut. 123456 · terminación 4321")).toBe(false);
  });
});

describe("los formularios del dinero dicen todo lo que falta de un jalón", () => {
  it("un cobro: el monto como texto de la base, el método y la referencia", () => {
    expect(revisarCobro({ monto: "1,500", metodo: "efectivo", referencia: "  ", presupuesto: null })).toEqual({
      ok: true,
      datos: { monto: "1500.00", metodo: "efectivo", referencia: null, presupuesto: null },
    });
    const mal = revisarCobro({ monto: "0", metodo: "cheque", referencia: "", presupuesto: null });
    expect(mal.ok).toBe(false);
    if (!mal.ok) expect(Object.keys(mal.errores).sort()).toEqual(["metodo", "monto"]);
    const tarjeta = revisarCobro({ monto: "100", metodo: "tarjeta", referencia: "4111 1111 1111 1111", presupuesto: null });
    expect(tarjeta.ok).toBe(false);
    if (!tarjeta.ok) expect(tarjeta.errores.referencia).toMatch(/tarjeta/);
    expect(revisarCobro({ monto: "100", metodo: "transferencia", referencia: "MBAN01002610160012345678", presupuesto: "p" }).ok).toBe(true);
    expect(METODOS.map((m) => m.metodo)).toEqual(["efectivo", "tarjeta", "transferencia"]);
  });

  it("una partida: su servicio, su pieza FDI (o ninguna) y un descuento que no pasa del precio", () => {
    expect(revisarPartida({ servicio: "s", pieza: "16", descuento: "100" }, 90000)).toEqual({
      ok: true,
      datos: { servicio: "s", pieza: 16, descuento: "100.00" },
    });
    expect(revisarPartida({ servicio: "s", pieza: "", descuento: "" }, 60000)).toEqual({
      ok: true,
      datos: { servicio: "s", pieza: null, descuento: "0.00" },
    });
    const mal = revisarPartida({ servicio: "", pieza: "19", descuento: "900.01" }, 90000);
    expect(mal.ok).toBe(false);
    if (!mal.ok) expect(Object.keys(mal.errores).sort()).toEqual(["descuento", "pieza", "servicio"]);
  });

  it("el corte: lo contado en efectivo (puede ser cero) y una nota opcional", () => {
    expect(revisarCorte({ contado: "0", nota: "" })).toEqual({ ok: true, datos: { contado: "0.00", nota: null } });
    expect(revisarCorte({ contado: "1,150.30", nota: " Faltaron 30 centavos " })).toEqual({
      ok: true,
      datos: { contado: "1150.30", nota: "Faltaron 30 centavos" },
    });
    expect(revisarCorte({ contado: "", nota: "" }).ok).toBe(false);
  });

  it("la firma: el paciente o su representante, con su nombre; el parentesco solo del representante", () => {
    expect(revisarFirma({ quien: "paciente", nombre: " Luis Pérez ", parentesco: "Hijo" })).toEqual({
      ok: true,
      datos: { quien: "paciente", nombre: "Luis Pérez", parentesco: null },
    });
    expect(revisarFirma({ quien: "representante", nombre: "María Soto", parentesco: "Madre" })).toEqual({
      ok: true,
      datos: { quien: "representante", nombre: "María Soto", parentesco: "Madre" },
    });
    expect(revisarFirma({ quien: "testigo", nombre: "", parentesco: "" }).ok).toBe(false);
  });
});
