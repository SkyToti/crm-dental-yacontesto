import { describe, expect, test } from "vitest";
import {
  ZONA_POR_DEFECTO,
  diaLegible,
  fechaLegible,
  fechaLocalYMD,
  horaLegible,
  instanteLocal,
  partesEnZona,
  traeZonaHoraria,
  zonaDeSucursal,
} from "./tiempo";

/**
 * Las pruebas de zona horaria del bot, con la zona como parámetro. Aquí un error no truena: produce una
 * cita a la hora equivocada, y la clínica se entera cuando el paciente llega a una puerta cerrada.
 *
 * México tiene 3 husos y desde 2022 no usa horario de verano, EXCEPTO la franja fronteriza norte, que
 * sigue el de Estados Unidos. Por eso Tijuana se prueba en verano Y en invierno.
 */
const CENTRO = "America/Mexico_City";
const CANCUN = "America/Cancun";
const TIJUANA = "America/Tijuana";

describe("instanteLocal", () => {
  test("centro de México: la 1 p.m. local son las 19:00 UTC (UTC-6 todo el año)", () => {
    expect(instanteLocal("2026-08-03T13:00:00", CENTRO).toISOString()).toBe("2026-08-03T19:00:00.000Z");
  });

  test("centro de México NO cambia en invierno (sin horario de verano desde 2022)", () => {
    expect(instanteLocal("2026-01-15T13:00:00", CENTRO).toISOString()).toBe("2026-01-15T19:00:00.000Z");
  });

  test("Cancún es UTC-5 todo el año", () => {
    expect(instanteLocal("2026-08-03T13:00:00", CANCUN).toISOString()).toBe("2026-08-03T18:00:00.000Z");
    expect(instanteLocal("2026-01-15T13:00:00", CANCUN).toISOString()).toBe("2026-01-15T18:00:00.000Z");
  });

  test("Tijuana SÍ cambia con el horario de verano: UTC-7 en agosto, UTC-8 en enero", () => {
    expect(instanteLocal("2026-08-03T13:00:00", TIJUANA).toISOString(), "agosto = PDT").toBe("2026-08-03T20:00:00.000Z");
    expect(instanteLocal("2026-01-15T13:00:00", TIJUANA).toISOString(), "enero = PST").toBe("2026-01-15T21:00:00.000Z");
  });

  test("respeta la zona explícita si la cadena ya la trae", () => {
    expect(instanteLocal("2026-08-03T13:00:00Z", CENTRO).toISOString()).toBe("2026-08-03T13:00:00.000Z");
    expect(instanteLocal("2026-08-03T13:00:00-06:00", TIJUANA).toISOString()).toBe("2026-08-03T19:00:00.000Z");
  });

  test("una fecha basura devuelve Invalid Date en vez de reventar", () => {
    expect(Number.isNaN(instanteLocal("no soy una fecha", CENTRO).getTime())).toBe(true);
  });

  test("medianoche y fin de mes no se corren de día", () => {
    expect(instanteLocal("2026-08-31T00:00:00", CENTRO).toISOString()).toBe("2026-08-31T06:00:00.000Z");
  });
});

describe("zonaDeSucursal", () => {
  test("sin zona o con cadena vacía cae al centro de México", () => {
    expect(zonaDeSucursal(undefined)).toBe(ZONA_POR_DEFECTO);
    expect(zonaDeSucursal(null)).toBe(ZONA_POR_DEFECTO);
    expect(zonaDeSucursal("   ")).toBe(ZONA_POR_DEFECTO);
  });

  test("limpia espacios alrededor (texto pegado con basura invisible)", () => {
    expect(zonaDeSucursal("  America/Cancun  ")).toBe(CANCUN);
  });

  test("una zona inválida se rechaza al configurarla, no en cada cita", () => {
    expect(() => zonaDeSucursal("Mexico/Centro")).toThrow(/no existe/);
    expect(() => zonaDeSucursal("America/Mexico City")).toThrow(/no existe/);
  });
});

describe("partesEnZona", () => {
  test("el mismo instante es lunes 11:30 p.m. en el centro y martes 0:30 en Cancún", () => {
    const instante = new Date("2026-08-04T05:30:00Z");
    expect(partesEnZona(instante, CENTRO)).toEqual({ diaSemana: 1, minutosDelDia: 23 * 60 + 30 });
    expect(partesEnZona(instante, CANCUN)).toEqual({ diaSemana: 2, minutosDelDia: 30 });
  });
});

describe("formato legible", () => {
  test("horaLegible muestra la hora en la zona de la sucursal, no en UTC", () => {
    const hora = horaLegible("2026-08-03T19:00:00Z", CENTRO);
    expect(hora).toMatch(/1:00/);
    expect(hora).toMatch(/p\.?\s?m/i);
  });

  test("la MISMA marca de tiempo se lee distinta en Cancún y en Tijuana", () => {
    const instante = "2026-08-03T19:00:00Z";
    const cancun = horaLegible(instante, CANCUN); // UTC-5 -> 2:00 p.m.
    const tijuana = horaLegible(instante, TIJUANA); // UTC-7 -> 12:00 p.m.
    expect(cancun).not.toBe(tijuana);
    expect(cancun).toMatch(/2:00/);
    expect(tijuana).toMatch(/12:00/);
  });

  test("fechaLegible incluye el día de la semana en español", () => {
    const texto = fechaLegible("2026-08-03T13:00:00", CENTRO); // lunes
    expect(texto).toMatch(/lunes/i);
    expect(texto).toMatch(/agosto/i);
  });

  test("horaLegible no revienta con una fecha inválida", () => {
    expect(horaLegible("basura", CENTRO)).toBe("basura");
  });

  test("diaLegible: el día de la sucursal, aunque en UTC ya sea mañana", () => {
    const instante = new Date("2026-10-08T05:30:00Z"); // 11:30 p.m. del miércoles 7 en el centro
    expect(diaLegible(instante, CENTRO)).toMatch(/miércoles.*7 de octubre/i);
    expect(diaLegible(instante, CANCUN)).toMatch(/jueves.*8 de octubre/i);
  });
});

describe("fechaLocalYMD: el día de un instante en la zona de la sucursal", () => {
  test("cerca de medianoche el día depende de la zona, no del reloj del servidor (UTC)", () => {
    const instante = new Date("2026-09-05T05:30:00Z"); // 11:30 p.m. del 4 en el centro; 0:30 del 5 en Cancún
    expect(fechaLocalYMD(instante, CENTRO)).toBe("2026-09-04");
    expect(fechaLocalYMD(instante, CANCUN)).toBe("2026-09-05");
  });

  test("formato AAAA-MM-DD con ceros a la izquierda", () => {
    expect(fechaLocalYMD(new Date("2026-01-03T18:00:00Z"), CENTRO)).toBe("2026-01-03");
  });
});

describe("traeZonaHoraria", () => {
  test("Z y ±hh:mm al final = trae zona; hora local o basura = no", () => {
    expect(traeZonaHoraria("2026-08-03T13:00:00Z")).toBe(true);
    expect(traeZonaHoraria("2026-08-03T13:00:00.000Z")).toBe(true);
    expect(traeZonaHoraria("2026-08-03T13:00:00-06:00")).toBe(true);
    expect(traeZonaHoraria("2026-08-03T13:00:00+05:30")).toBe(true);
    expect(traeZonaHoraria("2026-08-03T13:00:00")).toBe(false);
    expect(traeZonaHoraria("2026-08-03T13:00")).toBe(false);
    expect(traeZonaHoraria("basura")).toBe(false);
  });
});
