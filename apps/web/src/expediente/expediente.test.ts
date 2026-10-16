import { describe, expect, it } from "vitest";
import type { NotaLeida } from "./datos";
import { diaSinHora, enOrden, fechaHora, firmasEnOrden, lugarDelConsentimiento, nombreDeDoctor, resumenDeNota } from "./logica";

const nota = (id: string, creada: string, adenda_de: string | null = null, datos: Record<string, string> = {}): NotaLeida => ({
  id,
  sucursal_id: "s",
  doctor_id: "d",
  autor_id: "u",
  adenda_de,
  texto: `Evolución ${id} (ejemplo).`,
  datos,
  estado: "cerrada",
  creada_en: creada,
  cerrada_en: creada,
  identificado_en: creada,
  firmas: [],
});

describe("el expediente en la pantalla", () => {
  it("las notas van de la más reciente a la más vieja, y cada adenda debajo de la nota que corrige", () => {
    const notas = [
      nota("a", "2026-09-01T16:00:00Z"),
      nota("b", "2026-10-01T16:00:00Z"),
      nota("a2", "2026-10-05T16:00:00Z", "a"),
      nota("a1", "2026-09-02T16:00:00Z", "a"),
    ];
    expect(enOrden(notas).map((g) => [g.nota.id, g.adendas.map((x) => x.id)])).toEqual([
      ["b", []],
      ["a", ["a1", "a2"]],
    ]);
  });

  it("las firmas van como en el papel: primero el paciente o su representante, después los testigos en su orden", () => {
    // las de un consentimiento se guardan en la misma transacción: la base las da en el orden de su id, que es al azar
    const f = (id: string, quien: "paciente" | "representante" | "testigo") => ({ id, quien });
    expect(firmasEnOrden([f("1", "testigo"), f("2", "paciente")]).map((x) => x.id)).toEqual(["2", "1"]);
    expect(firmasEnOrden([f("1", "testigo"), f("2", "representante"), f("3", "testigo")]).map((x) => x.id)).toEqual(["2", "1", "3"]);
    expect(firmasEnOrden([f("1", "paciente")]).map((x) => x.id)).toEqual(["1"]);
  });

  it("el renglón de una nota dice su actividad o, si no, el principio de su evolución", () => {
    expect(resumenDeNota({ texto: "Sin dolor.", datos: { actividad: "Limpieza" } })).toBe("Limpieza");
    expect(resumenDeNota({ texto: "Sin dolor.\nOtra línea", datos: {} })).toBe("Sin dolor.");
    expect(resumenDeNota({ texto: "x".repeat(120), datos: {} })).toHaveLength(90);
  });

  it("las fechas, en la hora de la sucursal", () => {
    expect(fechaHora("2026-10-09T02:41:00Z", "America/Mexico_City")).toBe("8 oct 2026, 20:41");
    expect(diaSinHora("2026-09-01")).toBe("1 sep 2026");
  });

  it("el doctor, con su cédula si la tiene", () => {
    const doctores = new Map([["d", { nombre: "Dra. Elena Ruiz (ficticia)", cedula: "0000001" }], ["e", { nombre: "Dr. Sin Cédula", cedula: null }]]);
    expect(nombreDeDoctor(doctores, "d")).toBe("Dra. Elena Ruiz (ficticia) · céd. 0000001");
    expect(nombreDeDoctor(doctores, "e")).toBe("Dr. Sin Cédula");
    expect(nombreDeDoctor(doctores, "x")).toBe("Doctor");
  });

  it("el lugar de un consentimiento nuevo: la sucursal con su domicilio, si lo tiene (F2.1, lo abierto de 0010)", () => {
    expect(lugarDelConsentimiento({ nombre: "Norte", domicilio: "Av. Morelos 10, Cuernavaca (ficticio)" })).toBe("Norte, Av. Morelos 10, Cuernavaca (ficticio)");
    expect(lugarDelConsentimiento({ nombre: "Norte", domicilio: null })).toBe("Norte");
    expect(lugarDelConsentimiento({ nombre: "Norte" })).toBe("Norte");
  });
});
