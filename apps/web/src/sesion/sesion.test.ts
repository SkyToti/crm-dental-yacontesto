import { describe, expect, it } from "vitest";
import { elegirDonde, opcionesDe, sinDondeTrabajar } from "./donde";
import { etapaDe } from "./etapa";
import { guardarRecientes, leerRecientes, olvidar, recordar } from "./recientes";
import { diaDeHoy, rangoDe } from "../datos/rango";

describe("en qué paso va quien entra", () => {
  const verificado = { id: "f1", verificado: true };
  const sinVerificar = { id: "f0", verificado: false };

  it("sin sesión, la pantalla de quién eres", () => {
    expect(etapaDe(null)).toEqual({ tipo: "quien" });
  });
  it("con solo la contraseña y sin factor, a inscribirlo (uno a medias no cuenta)", () => {
    expect(etapaDe({ aal: "aal1", factores: [], temporal: false })).toEqual({ tipo: "inscribir" });
    expect(etapaDe({ aal: "aal1", factores: [sinVerificar], temporal: true })).toEqual({ tipo: "inscribir" });
  });
  it("con factor, a escribir el código; primero el código y después la contraseña temporal", () => {
    expect(etapaDe({ aal: "aal1", factores: [sinVerificar, verificado], temporal: true })).toEqual({ tipo: "codigo", factor: "f1" });
  });
  it("con el segundo factor y la contraseña temporal, a elegir la suya", () => {
    expect(etapaDe({ aal: "aal2", factores: [verificado], temporal: true })).toEqual({ tipo: "contrasena" });
  });
  it("con todo, adentro", () => {
    expect(etapaDe({ aal: "aal2", factores: [verificado], temporal: false })).toEqual({ tipo: "lista" });
  });
});

describe("quién ya entró en esta computadora", () => {
  const ana = { correo: "ana@ejemplo.test", nombre: "Ana" };
  const luis = { correo: "luis@ejemplo.test", nombre: "Luis" };

  it("el último en entrar va primero, sin repetirse, y se pueden quitar", () => {
    const lista = recordar(recordar(recordar([], ana), luis), { ...ana, nombre: "Ana R." });
    expect(lista).toEqual([{ correo: "ana@ejemplo.test", nombre: "Ana R." }, luis]);
    expect(olvidar(lista, "ana@ejemplo.test")).toEqual([luis]);
  });
  it("guarda como mucho 8", () => {
    let lista: ReturnType<typeof recordar> = [];
    for (let i = 0; i < 12; i++) lista = recordar(lista, { correo: `p${i}@ejemplo.test`, nombre: `P${i}` });
    expect(lista).toHaveLength(8);
    expect(lista[0]?.correo).toBe("p11@ejemplo.test");
  });
  it("lo guardado que no tiene forma se ignora, y sin almacén no truena", () => {
    const almacen = new Map<string, string>();
    const falso = { getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => void almacen.set(k, v) };
    guardarRecientes(falso, [ana]);
    expect(leerRecientes(falso)).toEqual([ana]);
    almacen.set("crm.recientes", '[{"correo":1},"x",{"correo":"luis@ejemplo.test","nombre":"Luis"}]');
    expect(leerRecientes(falso)).toEqual([luis]);
    almacen.set("crm.recientes", "{no es json");
    expect(leerRecientes(falso)).toEqual([]);
    const roto = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); } };
    expect(leerRecientes(roto)).toEqual([]);
    expect(() => guardarRecientes(roto, [ana])).not.toThrow();
  });
});

describe("dónde trabaja hoy: empresa y sucursal", () => {
  const A = "aaaaaaaa-0000-4000-8000-000000000001";
  const B = "bbbbbbbb-0000-4000-8000-000000000002";
  const sucursales = [
    { id: "centro", empresa_id: A, nombre: "Centro", zona_horaria: "America/Mexico_City" },
    { id: "norte", empresa_id: A, nombre: "Norte", zona_horaria: "America/Mexico_City" },
    { id: "sur", empresa_id: B, nombre: "Sur", zona_horaria: "America/Cancun" },
  ];

  it("el dueño elige entre todas las de su empresa; los demás, solo entre las suyas", () => {
    const opciones = opcionesDe(
      [
        { empresa_id: A, empresa: "Clínica A", puesto: "dueno", nombre: "Dueña" },
        { empresa_id: B, empresa: "Clínica B", puesto: "recepcion", nombre: "Recepción" },
      ],
      sucursales,
      ["sur"],
    );
    expect(opciones.map((o) => [o.empresa, o.sucursales.map((s) => s.nombre)])).toEqual([
      ["Clínica A", ["Centro", "Norte"]],
      ["Clínica B", ["Sur"]],
    ]);
  });

  it("sin sucursales donde trabajar, esa empresa no aparece", () => {
    expect(opcionesDe([{ empresa_id: A, empresa: "Clínica A", puesto: "doctor", nombre: null }], sucursales, [])).toEqual([]);
  });

  it("si hay una sola opción se elige sola; si hay varias, la que eligió la vez pasada, si sigue valiendo", () => {
    const una = opcionesDe([{ empresa_id: B, empresa: "Clínica B", puesto: "recepcion", nombre: null }], sucursales, ["sur"]);
    expect(elegirDonde(una, null)?.sucursal.nombre).toBe("Sur");

    const varias = opcionesDe([{ empresa_id: A, empresa: "Clínica A", puesto: "dueno", nombre: null }], sucursales, []);
    expect(elegirDonde(varias, null)).toBeNull();
    expect(elegirDonde(varias, { empresa: A, sucursal: "norte" })?.sucursal.nombre).toBe("Norte");
    expect(elegirDonde(varias, { empresa: A, sucursal: "sur" })).toBeNull(); // ya no es de las suyas
  });

  // La holgura (CRM-H1): a quien el dueño dio de baja, la base le deja ver solo su propio renglón, inactivo
  it("sin dónde trabajar: si lo dieron de baja, lo dice; si no, que le pida su sucursal al dueño", () => {
    expect(sinDondeTrabajar([{ activo: false }])).toBe("baja");
    expect(sinDondeTrabajar([{ activo: false }, { activo: false }])).toBe("baja");
    expect(sinDondeTrabajar([{ activo: true }])).toBe("sin_sucursal");
    expect(sinDondeTrabajar([{ activo: false }, { activo: true }])).toBe("sin_sucursal");
    expect(sinDondeTrabajar([])).toBe("sin_sucursal");
  });
});

describe("el rango de una cita, como lo manda la API", () => {
  it("lee el tstzrange de PostgREST, con o sin segundos y zona de dos dígitos", () => {
    const r = rangoDe('["2026-10-12 16:00:00+00","2026-10-12 17:00:00+00")');
    expect(r?.inicio.toISOString()).toBe("2026-10-12T16:00:00.000Z");
    expect(r?.fin.toISOString()).toBe("2026-10-12T17:00:00.000Z");
    expect(rangoDe('["2026-10-12 10:00:00.5-06","2026-10-12 11:00:00-06")')?.inicio.toISOString()).toBe(
      "2026-10-12T16:00:00.500Z",
    );
    expect(rangoDe("[2026-10-12T16:00:00+05:30,2026-10-12T17:00:00+05:30)")?.inicio.toISOString()).toBe(
      "2026-10-12T10:30:00.000Z",
    );
  });
  it("lo que no tiene forma de rango da null, no una fecha inventada", () => {
    expect(rangoDe("empty")).toBeNull();
    expect(rangoDe(null)).toBeNull();
    expect(rangoDe('["basura","2026-10-12 17:00:00+00")')).toBeNull();
  });
  it("hoy, de medianoche a medianoche en la zona de la sucursal", () => {
    const ahora = new Date("2026-10-08T03:30:00Z"); // 21:30 del 7 en Cuernavaca, ya 8 en UTC
    expect(diaDeHoy(ahora, "America/Mexico_City")).toBe("[2026-10-07T06:00:00.000Z,2026-10-08T06:00:00.000Z)");
    expect(diaDeHoy(ahora, "America/Cancun")).toBe("[2026-10-07T05:00:00.000Z,2026-10-08T05:00:00.000Z)");
  });
});
