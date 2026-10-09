import { describe, expect, it } from "vitest";
import {
  agruparConsultas,
  CAMPOS_CONSENTIMIENTO,
  CLAUSULAS,
  faltaParaCerrar,
  firmanteSugerido,
  huellaDe,
  limpiarConsentimiento,
  limpiarNota,
  revisarFirmantes,
  rutaDeFirma,
  type Consulta,
} from "./expediente";

describe("la nota de evolución (NOM-013-SSA2-2015, 9.3)", () => {
  it("guarda la evolución como texto y lo demás como campos, sin vacíos", () => {
    expect(limpiarNota({ texto: "  Sin dolor.  ", datos: { actividad: " Revisión ", temperatura: "", tratamiento: "Ninguno" } })).toEqual({
      ok: true,
      texto: "Sin dolor.",
      datos: { actividad: "Revisión", tratamiento: "Ninguno" },
    });
  });

  it("sin evolución no hay nota, y nada pasa de su largo", () => {
    expect(limpiarNota({ texto: "   ", datos: {} }).ok).toBe(false);
    expect(limpiarNota({ texto: "x".repeat(20001), datos: {} }).ok).toBe(false);
    expect(limpiarNota({ texto: "Bien", datos: { inventado: "x" } }).ok).toBe(false);
  });

  it("para cerrarla pide la actividad realizada (9.3.1) y la evolución (9.3.2)", () => {
    expect(faltaParaCerrar({ texto: "Bien", datos: {} })).toEqual(["la actividad realizada (9.3.1)"]);
    expect(faltaParaCerrar({ texto: "", datos: { actividad: "Limpieza" } })).toEqual(["la evolución (9.3.2)"]);
    expect(faltaParaCerrar({ texto: "Bien", datos: { actividad: "Limpieza" } })).toEqual([]);
  });
});

describe("el consentimiento (NOM-013-SSA2-2015, 9.6)", () => {
  const completo = {
    descripcion: "Extraer la pieza 38 (ejemplo).", riesgos: "Dolor (ejemplo).", beneficios: "Sin dolor (ejemplo).",
    alternativas: "Vigilar (ejemplo).", sin_tratamiento: "Infección (ejemplo).", lugar: "Cuernavaca (ejemplo)",
  };

  it("pide lo de 9.6.9.4 a 9.6.9.9; las recomendaciones son opcionales", () => {
    expect(CAMPOS_CONSENTIMIENTO.filter((c) => !c.opcional).map((c) => c.clave)).toEqual([
      "descripcion", "riesgos", "beneficios", "alternativas", "sin_tratamiento", "lugar",
    ]);
    const r = limpiarConsentimiento({ tratamiento: " Extracción ", contenido: completo });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.tratamiento).toBe("Extracción");
      expect(r.contenido.clausulas).toEqual([...CLAUSULAS]);
    }
  });

  it("si falta algo, dice qué y de qué numeral", () => {
    const r = limpiarConsentimiento({ tratamiento: "Extracción", contenido: { ...completo, riesgos: " " } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.riesgos).toMatch(/9\.6\.9\.5/);
    expect(limpiarConsentimiento({ tratamiento: "", contenido: completo }).ok).toBe(false);
  });

  it("las cláusulas fijas cubren 9.6.1 a 9.6.8 y 9.6.9.10, en lenguaje sencillo", () => {
    const todo = CLAUSULAS.join(" ");
    for (const idea of [/revocar/i, /alternativas/i, /imprevistos/i, /bienestar/i, /urgencias/i, /más riesgo que beneficio/i]) {
      expect(todo).toMatch(idea);
    }
  });

  it("firman el paciente o su representante (con su parentesco) y uno o dos testigos (9.6.9.11)", () => {
    expect(revisarFirmantes([{ quien: "paciente", nombre: "Luis (ejemplo)" }, { quien: "testigo", nombre: "Ana (ejemplo)" }])).toEqual([]);
    expect(revisarFirmantes([{ quien: "paciente", nombre: "Luis (ejemplo)" }])).toEqual(["Falta la firma de un testigo."]);
    expect(revisarFirmantes([{ quien: "testigo", nombre: "Ana (ejemplo)" }])).toEqual(["Falta la firma del paciente o de su representante."]);
    expect(revisarFirmantes([{ quien: "representante", nombre: "Madre (ejemplo)" }, { quien: "testigo", nombre: "Ana (ejemplo)" }]))
      .toEqual(["Falta el parentesco de quien firma por el paciente."]);
    expect(revisarFirmantes([
      { quien: "paciente", nombre: "Luis (ejemplo)" }, { quien: "testigo", nombre: "A" }, { quien: "testigo", nombre: "B" },
      { quien: "testigo", nombre: "C" },
    ])).toEqual(["Son uno o dos testigos."]);
    expect(revisarFirmantes([{ quien: "paciente", nombre: " " }, { quien: "testigo", nombre: "Ana (ejemplo)" }]))
      .toEqual(["Falta el nombre de quien firma."]);
  });

  it("por un menor de edad firma su representante", () => {
    expect(firmanteSugerido(9)).toBe("representante");
    expect(firmanteSugerido(18)).toBe("paciente");
    expect(firmanteSugerido(null)).toBe("paciente");
  });
});

describe("las firmas", () => {
  it("su imagen va en <empresa>/<paciente>/<firma>.png", () => {
    expect(rutaDeFirma("e", "p", "f")).toBe("e/p/f.png");
  });

  it("su huella es el SHA-256 de la imagen, en hexadecimal", async () => {
    expect(await huellaDe(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("quién abrió el expediente (lo ve el dueño)", () => {
  const c = (usuario_id: string, que: Consulta["que"], en: string): Consulta => ({ usuario_id, puesto: "doctor", que, en });

  it("las lecturas seguidas de una persona, a menos de 10 minutos entre sí, son una sola visita con sus partes", () => {
    const consultas = [
      c("ruiz", "notas", "2026-10-08T20:41:00Z"),
      c("ruiz", "historia", "2026-10-08T20:40:00Z"),
      c("ruiz", "notas", "2026-10-08T20:36:00Z"),
      c("duena", "consentimientos", "2026-10-08T19:00:00Z"),
      c("ruiz", "odontograma", "2026-10-08T12:00:00Z"),
    ];
    expect(agruparConsultas(consultas)).toEqual([
      { usuario_id: "ruiz", puesto: "doctor", partes: ["notas", "historia"], desde: "2026-10-08T20:36:00Z", hasta: "2026-10-08T20:41:00Z", lecturas: 3 },
      { usuario_id: "duena", puesto: "doctor", partes: ["consentimientos"], desde: "2026-10-08T19:00:00Z", hasta: "2026-10-08T19:00:00Z", lecturas: 1 },
      { usuario_id: "ruiz", puesto: "doctor", partes: ["odontograma"], desde: "2026-10-08T12:00:00Z", hasta: "2026-10-08T12:00:00Z", lecturas: 1 },
    ]);
  });
});
