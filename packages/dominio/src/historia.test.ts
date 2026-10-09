import { describe, expect, it } from "vitest";
import { CLAVES_HISTORIA, faltantes, limpiarSeccion, resumenDeSeccion, SECCIONES, seccionDe } from "./historia";

describe("los apartados de la historia clínica (NOM-013-SSA2-2015, 9.2)", () => {
  it("van en el orden de la norma, cada uno con su numeral", () => {
    expect(SECCIONES.map((s) => s.clave)).toEqual([...CLAVES_HISTORIA]);
    expect(SECCIONES.map((s) => s.numeral)).toEqual([
      "9.1.3", "9.2.2", "9.2.2.1", "9.2.2.2", "9.2.2.3 y 9.2.2.4", "9.2.2.5", "9.2.2.6", "9.2.2.7", "9.2.2.10", "9.2.2.11",
      "9.2.2.12",
    ]);
  });

  it("cada campo tiene su clave única dentro de su sección", () => {
    for (const s of SECCIONES) expect(new Set(s.campos.map((c) => c.clave)).size, s.clave).toBe(s.campos.length);
  });

  it("la exploración trae los signos vitales, el peso y la talla (9.2.2.7), y el periodonto en texto mientras llega el periodontograma", () => {
    expect(seccionDe("exploracion").campos.map((c) => c.clave)).toEqual([
      "cavidad_bucal", "cabeza_cuello", "tension_arterial", "frecuencia_cardiaca", "frecuencia_respiratoria", "temperatura",
      "peso", "talla", "periodonto",
    ]);
  });
});

describe("guardar una sección", () => {
  it("quita los espacios de más y los campos vacíos", () => {
    expect(limpiarSeccion("motivo", { motivo: "  Me duele la muela de atrás  ", padecimiento: "   " })).toEqual({
      ok: true,
      datos: { motivo: "Me duele la muela de atrás" },
    });
  });

  it("no deja pasar un campo que no es de la sección ni uno demasiado largo", () => {
    expect(limpiarSeccion("motivo", { otro: "x" }).ok).toBe(false);
    const r = limpiarSeccion("identificacion", { domicilio: "x".repeat(201) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.domicilio).toMatch(/200/);
  });

  it("en un campo de opciones solo entra una de sus opciones", () => {
    expect(limpiarSeccion("identificacion", { sexo: "Mujer" }).ok).toBe(true);
    expect(limpiarSeccion("identificacion", { sexo: "cualquiera" }).ok).toBe(false);
  });

  it("una sección vacía también se puede guardar (para dejar constancia de que se preguntó)", () => {
    expect(limpiarSeccion("heredofamiliares", {})).toEqual({ ok: true, datos: {} });
  });
});

describe("lo que se ve de cada sección", () => {
  it("el resumen son sus primeros campos llenos, con su etiqueta", () => {
    expect(resumenDeSeccion("patologicos", { alergias: "Penicilina (ejemplo)", tabaco: "No" })).toBe(
      "Alergias: Penicilina (ejemplo) · Tabaco: No",
    );
    expect(resumenDeSeccion("plan", {})).toBe("Sin datos");
  });

  it("lo que falta: las secciones que nunca se han guardado, en el orden de la norma", () => {
    expect(faltantes(["motivo", "plan", "identificacion"]).map((s) => s.clave)).toEqual([
      "factores_riesgo", "heredofamiliares", "patologicos", "no_patologicos", "aparatos_sistemas", "exploracion", "estudios",
      "diagnostico",
    ]);
  });
});
