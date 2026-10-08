import { describe, expect, it } from "vitest";
import { consultaUtil, dividirCitas, erroresDeLaBase, type CitaDePaciente } from "./logica";

const AHORA = new Date("2026-10-08T17:00:00Z"); // jueves 8 de octubre, 11:00 en Cuernavaca
const cita = (id: string, inicio: string, estado: CitaDePaciente["estado"] = "agendada", minutos = 45): CitaDePaciente => {
  const i = new Date(inicio);
  return { id, inicio: i, fin: new Date(i.getTime() + minutos * 60_000), estado, sucursal: "Centro", zona: "America/Mexico_City", doctor: null, servicio: null };
};

describe("las citas de la ficha", () => {
  const citas = [
    cita("pasada-vieja", "2026-09-01T16:00:00Z", "atendida"),
    cita("proxima-lejana", "2026-11-20T16:00:00Z"),
    cita("pasada-reciente", "2026-10-06T16:00:00Z", "no_llego"),
    cita("ahora", "2026-10-08T16:30:00Z", "en_sillon"), // empezó a las 10:30 y termina a las 11:15
    cita("proxima-cancelada", "2026-10-10T16:00:00Z", "cancelada"),
    cita("proxima", "2026-10-12T16:00:00Z"),
    cita("otra-atendida", "2026-08-01T16:00:00Z", "atendida"),
  ];
  const { proximas, pasadas, visitas, siguiente } = dividirCitas(citas, AHORA);

  it("las próximas, de la más cercana a la más lejana (la que está en el sillón cuenta como ahora)", () => {
    expect(proximas.map((c) => c.id)).toEqual(["ahora", "proxima-cancelada", "proxima", "proxima-lejana"]);
  });
  it("las pasadas, de la más reciente a la más vieja", () => {
    expect(pasadas.map((c) => c.id)).toEqual(["pasada-reciente", "pasada-vieja", "otra-atendida"]);
  });
  it("las visitas son las atendidas, y la siguiente es la primera viva (no la cancelada)", () => {
    expect(visitas).toBe(2);
    expect(siguiente?.id).toBe("ahora");
    expect(dividirCitas(citas.filter((c) => c.id !== "ahora"), AHORA).siguiente?.id).toBe("proxima");
    expect(dividirCitas([], AHORA)).toEqual({ proximas: [], pasadas: [], visitas: 0, siguiente: null });
  });
});

describe("cuándo vale la pena preguntarle a la base", () => {
  it("desde dos letras, o desde cuatro dígitos si es un teléfono", () => {
    expect(consultaUtil("G")).toBeNull();
    expect(consultaUtil(" Go ")).toBe("Go");
    expect(consultaUtil("777")).toBeNull();
    expect(consultaUtil("(777) 1")).toBe("(777) 1");
    expect(consultaUtil("   ")).toBeNull();
  });
});

describe("lo que dice la base, junto a su campo", () => {
  it("la CURP repetida va en la CURP", () => {
    expect(erroresDeLaBase({ code: "23505", message: 'duplicate key value violates unique constraint "pacientes_empresa_id_curp_key"' })).toEqual({
      curp: "Esta CURP ya es de otro paciente de la clínica.",
    });
  });
  it("una regla de un campo, en ese campo", () => {
    expect(erroresDeLaBase({ code: "23514", message: 'new row for relation "pacientes" violates check constraint "pacientes_telefono_check"' })).toEqual({
      telefono: "La base no aceptó este teléfono.",
    });
  });
  it("sin permiso o sin conexión, en general", () => {
    expect(erroresDeLaBase({ code: "42501", message: "permission denied" }).general).toMatch(/permiso/);
    expect(erroresDeLaBase(null).general).toMatch(/conexión/);
  });
});
