import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accionesSobre, ALFABETO_TEMPORAL, contrasenaTemporal, MINUTOS_SIN_USO, problemaDeContrasena, restanteSinUso } from "./accesos";
import { esquemaAlta, esquemaContrasena, esquemaRestablecer } from "./personal";

const EMPRESA = "e1e00000-0000-4000-8000-000000000001";
const CENTRO = "11111111-1111-4111-8111-111111111111";
const NORTE = "22222222-2222-4222-8222-222222222222";
const FICHA = "33333333-3333-4333-8333-333333333333";

const alta = (cambios: Record<string, unknown> = {}) =>
  esquemaAlta.safeParse({
    empresa: EMPRESA,
    correo: "recepcion.norte@ejemplo.test",
    nombre: "Recepción Norte (ficticia)",
    puesto: "recepcion",
    sucursales: [NORTE],
    ...cambios,
  });

describe("el alta de personal", () => {
  it("acepta un alta completa, con el correo limpio y sin sucursales repetidas", () => {
    const r = alta({ correo: "  Recepcion.Norte@Ejemplo.TEST ", nombre: "  Ana  ", sucursales: [NORTE, CENTRO, NORTE] });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ correo: "recepcion.norte@ejemplo.test", nombre: "Ana", sucursales: [NORTE, CENTRO] });
  });

  it("un doctor puede llevar su ficha", () => {
    expect(alta({ puesto: "doctor", doctor: FICHA }).success).toBe(true);
  });

  it("desde la app solo se dan de alta doctores y recepción", () => {
    expect(alta({ puesto: "dueno" }).success).toBe(false);
    expect(alta({ puesto: "asistente" }).success).toBe(false);
  });

  it("rechaza lo que la base también rechazaría, con el mensaje en su campo", () => {
    const sinSucursal = alta({ sucursales: [] });
    expect(sinSucursal.error?.issues[0]).toMatchObject({ path: ["sucursales"], message: "Elige al menos una sucursal." });
    const fichaSinDoctor = alta({ doctor: FICHA });
    expect(fichaSinDoctor.error?.issues[0]).toMatchObject({ path: ["doctor"] });
    expect(alta({ correo: "no-es-correo" }).error?.issues[0]?.path).toEqual(["correo"]);
    expect(alta({ nombre: "   " }).error?.issues[0]?.path).toEqual(["nombre"]);
    expect(alta({ empresa: "Clínica" }).success).toBe(false);
  });
});

describe("la contraseña nueva", () => {
  it("lleva al menos 10 caracteres", () => {
    expect(esquemaContrasena.safeParse({ nueva: "123456789" }).success).toBe(false);
    expect(esquemaContrasena.safeParse({ nueva: "1234567890" }).success).toBe(true);
  });

  it("y no pasa de 72 bytes, el límite de bcrypt (una ñ ocupa 2)", () => {
    expect(esquemaContrasena.safeParse({ nueva: "ñ".repeat(36) }).success).toBe(true);
    expect(esquemaContrasena.safeParse({ nueva: "ñ".repeat(37) }).success).toBe(false);
  });

  // La pantalla de entrar la revisa sin Zod (1.7: así Zod no baja con la primera pantalla) y la función de Vercel con
  // Zod: tienen que decir lo mismo, con el mismo mensaje
  it("la pantalla de entrar y la función dicen lo mismo, caso por caso", () => {
    const casos = ["", "123456789", "1234567890", "una frase corta", "ñ".repeat(36), "ñ".repeat(37), "a".repeat(72), "a".repeat(73), "😀".repeat(18), "😀".repeat(19)];
    for (const nueva of casos) {
      const zod = esquemaContrasena.safeParse({ nueva });
      expect(problemaDeContrasena(nueva), nueva).toBe(zod.success ? null : zod.error.issues[0]?.message);
    }
  });

  it("accesos.ts no carga Zod: lo usan la pantalla de entrar y el cierre por falta de uso", () => {
    const fuente = readFileSync(new URL("./accesos.ts", import.meta.url), "utf8");
    expect(fuente).not.toMatch(/from\s+["']zod/);
  });
});

describe("la contraseña temporal", () => {
  it("son 16 caracteres en cuatro grupos, sin los que se confunden al dictarla", () => {
    for (let i = 0; i < 50; i++) {
      const t = contrasenaTemporal();
      expect(t).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
      expect(t).not.toMatch(/[01ilo]/);
    }
    expect(ALFABETO_TEMPORAL).toHaveLength(31); // 16 × log2(31) ≈ 79 bits
  });

  it("descarta los bytes que cargarían la suerte hacia las primeras letras", () => {
    // 248 = 31 × 8: un byte de 248 a 255 se tira; el siguiente decide
    let llamada = 0;
    const azar = (n: number) => {
      llamada++;
      return new Uint8Array(n).fill(llamada === 1 ? 250 : 0);
    };
    expect(contrasenaTemporal(azar)).toBe("aaaa-aaaa-aaaa-aaaa");
    expect(llamada).toBe(2);
  });
});

describe("el cierre por falta de uso", () => {
  const minuto = 60_000;
  it(`cierra a los ${MINUTOS_SIN_USO} minutos sin uso`, () => {
    const t0 = Date.UTC(2026, 9, 7, 18, 0);
    expect(restanteSinUso(t0, t0)).toBe(MINUTOS_SIN_USO * minuto);
    expect(restanteSinUso(t0, t0 + 4.5 * minuto)).toBe(30_000);
    expect(restanteSinUso(t0, t0 + MINUTOS_SIN_USO * minuto)).toBe(0);
    expect(restanteSinUso(t0, t0 + 3 * 60 * minuto)).toBe(0); // la PC estuvo apagada
  });

  it("un reloj que se fue para atrás no regala tiempo, salvo el ajuste de unos segundos", () => {
    const t0 = Date.UTC(2026, 9, 7, 18, 0);
    expect(restanteSinUso(t0, t0 - 10 * minuto)).toBe(0);
    expect(restanteSinUso(t0, t0 - 2_000)).toBe(MINUTOS_SIN_USO * minuto);
  });
});

// La holgura de la fase 1 (CRM-H1; docs/decisiones/0012): recuperar el acceso sin llamar a YaContesto. Decide la base
// (018_accesos_del_dueno); esto es lo que la pantalla ofrece y lo que la función de Vercel acepta
describe("restablecer el acceso y dar de baja", () => {
  const YO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const OTRO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const restablecer = (cambios: Record<string, unknown> = {}) =>
    esquemaRestablecer.safeParse({ empresa: EMPRESA, usuario: OTRO, que: "codigo", ...cambios });
  type Puesto = "dueno" | "doctor" | "recepcion" | "asistente";
  const sobre = (puesto: Puesto, activo = true, usuario = OTRO) => accionesSobre({ usuario_id: usuario, puesto, activo }, YO);

  it("la función recibe la empresa, la persona y qué: la contraseña o el código de la app", () => {
    expect(restablecer().success).toBe(true);
    expect(restablecer({ que: "contrasena" }).success).toBe(true);
    expect(restablecer({ que: "todo" }).error?.issues[0]?.path).toEqual(["que"]);
    expect(restablecer({ usuario: "Luis" }).error?.issues[0]?.path).toEqual(["usuario"]);
    expect(restablecer({ empresa: undefined }).success).toBe(false);
  });

  it("el dueño restablece a doctores, recepción y otros dueños activos; nunca a sí mismo ni al asistente", () => {
    expect(sobre("doctor").restablecer).toBe(true);
    expect(sobre("recepcion").restablecer).toBe(true);
    expect(sobre("dueno").restablecer).toBe(true);
    expect(sobre("asistente").restablecer).toBe(false);
    expect(sobre("doctor", false).restablecer).toBe(false);
    expect(sobre("dueno", true, YO).restablecer).toBe(false);
  });

  it("da de baja a doctores y recepción activos, y reactiva a los que están de baja", () => {
    expect(sobre("doctor")).toMatchObject({ baja: true, reactivar: false });
    expect(sobre("recepcion", false)).toMatchObject({ baja: false, reactivar: true });
    expect(sobre("dueno")).toMatchObject({ baja: false, reactivar: false });
    expect(sobre("dueno", false)).toMatchObject({ baja: false, reactivar: false });
    expect(sobre("asistente")).toMatchObject({ baja: false, reactivar: false });
    expect(sobre("recepcion", true, YO)).toMatchObject({ baja: false });
  });
});
