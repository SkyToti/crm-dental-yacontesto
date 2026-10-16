import { describe, expect, it } from "vitest";
import {
  nombreDeLaZona,
  revisarApertura,
  revisarAviso,
  revisarCierre,
  revisarServicio,
  revisarSillon,
  revisarSucursal,
  revisarTurno,
  ZONAS,
} from "./clinica";

const CENTRO = "11111111-1111-4111-8111-111111111111";
const NORTE = "22222222-2222-4222-8222-222222222222";
const RUIZ = "d0c00000-0000-4000-8000-000000000001";

describe("la sucursal", () => {
  it("con su nombre, su domicilio y una de las zonas de México", () => {
    expect(revisarSucursal({ nombre: "  Norte ", domicilio: " Av. Morelos 10,  Cuernavaca (ejemplo) ", zona: "America/Mexico_City" })).toEqual({
      ok: true,
      datos: { nombre: "Norte", domicilio: "Av. Morelos 10, Cuernavaca (ejemplo)", zona_horaria: "America/Mexico_City" },
    });
    expect(revisarSucursal({ nombre: "Cancún", domicilio: "", zona: "America/Cancun" })).toMatchObject({ ok: true, datos: { domicilio: null } });
  });

  it("dice todo lo que falta de un jalón", () => {
    const r = revisarSucursal({ nombre: " ", domicilio: "x".repeat(201), zona: "Europe/Madrid" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.nombre).toMatch(/falta el nombre/);
      expect(r.errores.domicilio).toMatch(/200/);
      expect(r.errores.zona).toMatch(/zona/);
    }
  });

  it("las zonas de México, con su nombre de todos los días", () => {
    expect(ZONAS.map((z) => z.zona)).toEqual(["America/Mexico_City", "America/Cancun", "America/Mazatlan", "America/Hermosillo", "America/Tijuana"]);
    expect(nombreDeLaZona("America/Cancun")).toMatch(/^Sureste/);
    expect(nombreDeLaZona("America/Bogota")).toBe("America/Bogota");
  });
});

describe("el servicio", () => {
  it("la duración en minutos y el precio en pesos, como texto con dos decimales para el numeric de la base", () => {
    expect(revisarServicio({ nombre: " Limpieza ", duracion: "45", precio: "$650" })).toEqual({
      ok: true,
      datos: { nombre: "Limpieza", duracion_min: 45, precio: "650.00" },
    });
    expect(revisarServicio({ nombre: "Corona", duracion: "90 min", precio: "1,200.5" })).toMatchObject({ ok: true, datos: { precio: "1200.50" } });
    expect(revisarServicio({ nombre: "Valoración", duracion: "30", precio: "0" })).toMatchObject({ ok: true, datos: { precio: "0.00" } });
  });

  it("sin nombre, con una duración fuera de 5 a 720 minutos o un precio que no es de pesos, no", () => {
    const r = revisarServicio({ nombre: "", duracion: "0", precio: "1.200,50" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errores).sort()).toEqual(["duracion", "nombre", "precio"]);
      expect(r.errores.duracion).toMatch(/5 a 720/);
      expect(r.errores.precio).toMatch(/1200\.50/);
    }
    expect(revisarServicio({ nombre: "X", duracion: "30", precio: "-5" })).toMatchObject({ ok: false, errores: { precio: expect.stringMatching(/negativo/) } });
    expect(revisarServicio({ nombre: "X", duracion: "media hora", precio: "5" })).toMatchObject({ ok: false, errores: { duracion: expect.any(String) } });
  });
});

describe("el sillón", () => {
  it("con su nombre, de 60 letras o menos", () => {
    expect(revisarSillon({ nombre: " Sillón 3 " })).toEqual({ ok: true, datos: { nombre: "Sillón 3" } });
    expect(revisarSillon({ nombre: "" })).toMatchObject({ ok: false, errores: { nombre: expect.stringMatching(/falta/) } });
    expect(revisarSillon({ nombre: "s".repeat(61) })).toMatchObject({ ok: false, errores: { nombre: expect.stringMatching(/60/) } });
  });
});

describe("el turno de un doctor", () => {
  it("una sucursal, uno o más días y de qué hora a qué hora; cierra puede ser medianoche", () => {
    expect(revisarTurno({ sucursal: NORTE, dias: [5, 1, 3], abre: "09:00", cierra: "14:30" })).toEqual({
      ok: true,
      datos: { sucursal: NORTE, dias: [1, 3, 5], abre: "09:00", cierra: "14:30" },
    });
    expect(revisarTurno({ sucursal: NORTE, dias: [6], abre: "20:00", cierra: "24:00" })).toMatchObject({ ok: true });
  });

  it("sin días, sin sucursal o cerrando antes de abrir, no", () => {
    const r = revisarTurno({ sucursal: "", dias: [], abre: "14:00", cierra: "09:00" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(["cierra", "dias", "sucursal"]);
    expect(revisarTurno({ sucursal: NORTE, dias: [1], abre: "24:00", cierra: "24:00" }).ok).toBe(false);
    expect(revisarTurno({ sucursal: NORTE, dias: [8], abre: "09:00", cierra: "10:00" }).ok).toBe(false);
  });
});

describe("un cierre por fecha", () => {
  it("de una o varias sucursales, de toda la sucursal o de un doctor, de un día o varios; sin motivo va vacío", () => {
    expect(revisarCierre({ sucursales: [CENTRO, NORTE], doctor: null, desde: "2026-12-24", hasta: "2026-12-25", motivo: " Navidad " })).toEqual({
      ok: true,
      datos: { sucursales: [CENTRO, NORTE], doctor: null, desde: "2026-12-24", hasta: "2026-12-25", motivo: "Navidad" },
    });
    expect(revisarCierre({ sucursales: [NORTE], doctor: RUIZ, desde: "2026-11-20", hasta: "2026-11-20", motivo: "" })).toMatchObject({
      ok: true,
      datos: { doctor: RUIZ, motivo: null },
    });
  });

  it("al revés, de más de un año, sin sucursal o con una fecha que no existe, no", () => {
    expect(revisarCierre({ sucursales: [NORTE], doctor: null, desde: "2026-11-21", hasta: "2026-11-20", motivo: "" })).toMatchObject({
      ok: false,
      errores: { hasta: expect.stringMatching(/antes/) },
    });
    expect(revisarCierre({ sucursales: [NORTE], doctor: null, desde: "2026-11-20", hasta: "2027-12-20", motivo: "" })).toMatchObject({
      ok: false,
      errores: { hasta: expect.stringMatching(/año/) },
    });
    expect(revisarCierre({ sucursales: [], doctor: null, desde: "2026-02-30", hasta: "2026-03-01", motivo: "m".repeat(121) })).toMatchObject({
      ok: false,
      errores: { sucursales: expect.any(String), desde: expect.any(String), motivo: expect.stringMatching(/120/) },
    });
  });
});

describe("una apertura por fecha", () => {
  it("de un doctor en una sucursal, una fecha, de qué hora a qué hora", () => {
    expect(revisarApertura({ sucursal: NORTE, doctor: RUIZ, fecha: "2026-11-21", abre: "10:00", cierra: "12:00", motivo: "Campaña" })).toEqual({
      ok: true,
      datos: { sucursal: NORTE, doctor: RUIZ, fecha: "2026-11-21", abre: "10:00", cierra: "12:00", motivo: "Campaña" },
    });
  });

  it("sin doctor o cerrando antes de abrir, no", () => {
    const r = revisarApertura({ sucursal: NORTE, doctor: "", fecha: "", abre: "12:00", cierra: "10:00", motivo: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(["cierra", "doctor", "fecha"]);
  });
});

describe("el aviso de privacidad", () => {
  it("la misma regla que la plantilla y la base: un enlace https completo", () => {
    expect(revisarAviso(" https://clinica.example/aviso ")).toEqual({ ok: true, datos: "https://clinica.example/aviso" });
    expect(revisarAviso("http://clinica.example/aviso")).toMatchObject({ ok: false, errores: { aviso: expect.stringMatching(/https/) } });
    expect(revisarAviso("")).toMatchObject({ ok: false, errores: { aviso: expect.stringMatching(/falta/) } });
  });
});
