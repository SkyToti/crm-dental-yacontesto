import { describe, expect, it } from "vitest";
import { descuentoEscrito, diferenciaEnPalabras, metodoEnFrase, saldoEnPalabras, totalDelArmado, ESTADO_DEL_PRESUPUESTO } from "./logica";

describe("la cuenta y la caja, en palabras", () => {
  it("el saldo dice si debe, si tiene a favor o si está al corriente", () => {
    expect(saldoEnPalabras(40000)).toEqual({ texto: "Debe $400.00", tono: "debe" });
    expect(saldoEnPalabras(-15000)).toEqual({ texto: "Tiene $150.00 a favor", tono: "a_favor" });
    expect(saldoEnPalabras(0)).toEqual({ texto: "Al corriente", tono: "al_corriente" });
  });

  it("el corte dice si cuadró, o cuánto faltó o sobró", () => {
    expect(diferenciaEnPalabras(0)).toBe("Cuadra");
    expect(diferenciaEnPalabras(-30)).toBe("Faltan $0.30");
    expect(diferenciaEnPalabras(5000)).toBe("Sobran $50.00");
  });

  it("cómo pagó, en una frase", () => {
    expect(metodoEnFrase("efectivo")).toBe("en efectivo");
    expect(metodoEnFrase("tarjeta")).toBe("con tarjeta");
    expect(metodoEnFrase("transferencia")).toBe("por transferencia");
  });

  it("lo que suma un presupuesto mientras se arma: el precio del catálogo menos cada descuento, en centavos", () => {
    const catalogo = new Map([
      ["resina", 90000],
      ["limpieza", 60000],
    ]);
    expect(
      totalDelArmado(
        [
          { servicio: "resina", descuento: "100" },
          { servicio: "limpieza", descuento: "" },
          { servicio: "", descuento: "50" },
        ],
        catalogo,
      ),
    ).toEqual({ subtotal: 150000, descuento: 10000, total: 140000 });
    // un descuento que no se entiende no suma: la revisión lo marca al guardar
    expect(totalDelArmado([{ servicio: "resina", descuento: "abc" }], catalogo).total).toBe(90000);
    // en porcentaje: el 10 % de 900
    expect(totalDelArmado([{ servicio: "resina", descuento: "10 %" }], catalogo)).toEqual({ subtotal: 90000, descuento: 9000, total: 81000 });
  });

  it("el descuento se escribe en pesos o en porcentaje, y sale en centavos", () => {
    expect(descuentoEscrito("150", 90000)).toBe(15000);
    expect(descuentoEscrito("$1,000.50", 200000)).toBe(100050);
    expect(descuentoEscrito("10%", 90000)).toBe(9000);
    expect(descuentoEscrito("33.3 %", 12345)).toBe(4111);
    expect(descuentoEscrito("", 90000)).toBe(0);
    expect(descuentoEscrito("120%", 90000)).toBeNull();
    expect(descuentoEscrito("diez", 90000)).toBeNull();
  });

  it("cada estado del presupuesto con su nombre", () => {
    expect(ESTADO_DEL_PRESUPUESTO).toEqual({ propuesto: "Propuesto", aceptado: "Aceptado", cancelado: "Cancelado" });
  });
});
