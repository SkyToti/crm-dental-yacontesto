import { describe, expect, it } from "vitest";
import {
  curpValida,
  edad,
  esquemaPaciente,
  limpiarNombre,
  normalizarNombre,
  problemaDeCurp,
  telefonoLegible,
  telefonoMx,
} from "./pacientes";

// CURP ficticias, armadas con X (no son de nadie): la de 008_pacientes y otra con el verificador calculado a mano
const CURP_A = "XAXX000101HNEXXXA5";
const CURP_B = "XEXX010101MNEXXXA4";
const HOY = "2026-10-07";

describe("la CURP", () => {
  it("acepta una con su estructura y su dígito verificador", () => {
    expect(curpValida(CURP_A)).toBe(true);
    expect(curpValida(CURP_B)).toBe(true);
  });

  it("rechaza el verificador equivocado", () => {
    expect(curpValida("XAXX000101HNEXXXA4")).toBe(false);
    expect(curpValida("XEXX010101MNEXXXA5")).toBe(false);
    expect(problemaDeCurp("XAXX000101HNEXXXA4")).toBe("verificador");
  });

  it("rechaza lo que no tiene la estructura de RENAPO", () => {
    for (const mala of [
      "XAXX001301HNEXXXA5", // mes 13
      "XAXX000132HNEXXXA5", // día 32
      "XAXX000101HZZXXXA5", // una entidad que no existe
      "XAXX000101ZNEXXXA5", // sexo que no es H, M ni X
      "XBXX000101HNEXXXA5", // la segunda letra es la primera vocal interna (o X)
      "XAXX000101HNEAXXA5", // en las consonantes internas no van vocales
      "XAXX000101HNEXXXA", // incompleta
      "xaxx000101hnexxxa5", // en minúsculas (el esquema la pasa a mayúsculas antes)
    ]) {
      expect(curpValida(mala), mala).toBe(false);
    }
    expect(problemaDeCurp("XAXX000101HNEXXXA")).toBe("largo");
    expect(problemaDeCurp("XAXX001301HNEXXXA5")).toBe("estructura");
    expect(problemaDeCurp(CURP_A)).toBeNull();
  });
});

describe("el teléfono de México, a E.164", () => {
  it("como lo escriba la persona", () => {
    for (const escrito of [
      "777 123 4567",
      "(777) 123-4567",
      "777.123.45.67",
      "7771234567",
      "+52 777 123 4567",
      "52 777 123 4567",
      "+52 1 777 123 4567", // el 1 que se les ponía a los celulares
      "521 777 123 4567",
      "044 777 123 4567", // los prefijos de antes de la marcación a 10 dígitos
      "045 777 123 4567",
      "01 777 123 4567",
      "  +52 (777) 123-45-67  ",
    ]) {
      expect(telefonoMx(escrito), escrito).toBe("+527771234567");
    }
    expect(telefonoMx("55 1234 5678")).toBe("+525512345678");
    expect(telefonoMx("000 000 0001")).toBe("+520000000001"); // la lada 000 de los datos ficticios
  });

  it("y nada más: sin lada, de otro país, de más o de menos, o con letras", () => {
    for (const malo of ["123 4567", "+1 555 123 4567", "777 123 456", "777 123 45678", "tel. 777 123 4567", "", "   ", "52+7771234567"]) {
      expect(telefonoMx(malo), malo).toBeNull();
    }
  });

  it("todo lo que da cabe en la regla de la base (E.164: +, el país y hasta 15 dígitos)", () => {
    let azar = 7;
    const siguiente = () => (azar = (azar * 16807) % 2147483647) / 2147483647;
    const piezas = ["+", "52", "1", "044", " ", "-", "(", ")", "7", "0", "9", "55", "123", "4567"];
    for (let i = 0; i < 3000; i++) {
      const escrito = Array.from({ length: 1 + Math.floor(siguiente() * 8) }, () => piezas[Math.floor(siguiente() * piezas.length)]).join("");
      const e164 = telefonoMx(escrito);
      if (e164 !== null) expect(e164, escrito).toMatch(/^\+52[0-9]{10}$/);
    }
  });

  it("se lee como se dicta: lada y número", () => {
    expect(telefonoLegible("+527771234567")).toBe("777 123 4567");
    expect(telefonoLegible("+525512345678")).toBe("55 1234 5678");
    expect(telefonoLegible("+523312345678")).toBe("33 1234 5678");
    expect(telefonoLegible("+528112345678")).toBe("81 1234 5678");
    expect(telefonoLegible("+520000000001")).toBe("000 000 0001");
    expect(telefonoLegible("+14155238886")).toBe("+14155238886");
  });
});

describe("el nombre", () => {
  it("se limpia: un solo espacio entre palabras, también el que no se ve (el de Excel)", () => {
    const duro = String.fromCharCode(0xa0);
    expect(limpiarNombre(`  Ana${duro} González\tRuiz \n`)).toBe("Ana González Ruiz");
  });

  it("para buscar: sin acentos, en minúsculas y sin espacios de más, como privado.normalizar", () => {
    expect(normalizarNombre("  José   MARÍA  Ñúñez ")).toBe("jose maria nunez");
    expect(normalizarNombre("Ana González Ruiz")).toBe("ana gonzalez ruiz");
  });
});

describe("la edad", () => {
  it("son los años cumplidos al día de hoy de la sucursal", () => {
    expect(edad("1985-03-15", HOY)).toBe(41);
    expect(edad("1985-10-08", HOY)).toBe(40); // cumple mañana
    expect(edad("1985-10-07", HOY)).toBe(41); // cumple hoy
    expect(edad("2000-02-29", "2026-02-28")).toBe(25);
  });
});

describe("el alta y la edición de un paciente", () => {
  const esquema = esquemaPaciente(HOY);
  const datos = (cambios: Record<string, unknown> = {}) =>
    esquema.safeParse({ nombre: "Ana González Ruiz", telefono: "", correo: "", fecha_nacimiento: "", curp: "", ...cambios });
  const errorEn = (r: ReturnType<typeof datos>) => r.error?.issues.map((i) => String(i.path[0]));

  it("limpia todo y deja vacío lo que no viene", () => {
    const r = esquema.safeParse({
      nombre: "  Ana  González ",
      telefono: "777 123 4567",
      correo: " Ana@Ejemplo.TEST ",
      fecha_nacimiento: "1985-03-15",
      curp: " xaxx000101hnexxxa5 ",
    });
    expect(r.data).toEqual({
      nombre: "Ana González",
      telefono: "+527771234567",
      correo: "ana@ejemplo.test",
      fecha_nacimiento: "1985-03-15",
      curp: CURP_A,
    });
    expect(datos().data).toEqual({ nombre: "Ana González Ruiz", telefono: null, correo: null, fecha_nacimiento: null, curp: null });
    expect(esquema.safeParse({ nombre: "Ana" }).data).toEqual({ nombre: "Ana", telefono: null, correo: null, fecha_nacimiento: null, curp: null });
  });

  it("el nombre es obligatorio y cabe en 160 letras", () => {
    expect(errorEn(datos({ nombre: "   " }))).toEqual(["nombre"]);
    expect(errorEn(datos({ nombre: "a".repeat(161) }))).toEqual(["nombre"]);
  });

  it("dice qué está mal, junto a su campo", () => {
    expect(datos({ telefono: "123 4567" }).error?.issues[0]).toMatchObject({
      path: ["telefono"],
      message: "Escribe el teléfono a 10 dígitos: lada y número.",
    });
    expect(datos({ curp: "XAXX000101HNEXXXA" }).error?.issues[0]).toMatchObject({ path: ["curp"], message: "La CURP lleva 18 letras y números." });
    expect(datos({ curp: "XAXX000101HNEXXXA4" }).error?.issues[0]).toMatchObject({
      path: ["curp"],
      message: "El último dígito de la CURP no cuadra: revisa que esté bien escrita.",
    });
    expect(datos({ curp: "XAXX001301HNEXXXA5" }).error?.issues[0]?.path).toEqual(["curp"]);
    expect(errorEn(datos({ correo: "ana@ejemplo" }))).toEqual(["correo"]);
  });

  it("la fecha de nacimiento: un día que existe, desde 1900 y no en el futuro", () => {
    expect(datos({ fecha_nacimiento: HOY }).success).toBe(true);
    expect(errorEn(datos({ fecha_nacimiento: "2026-10-08" }))).toEqual(["fecha_nacimiento"]);
    expect(errorEn(datos({ fecha_nacimiento: "1899-12-31" }))).toEqual(["fecha_nacimiento"]);
    expect(errorEn(datos({ fecha_nacimiento: "2026-02-30" }))).toEqual(["fecha_nacimiento"]);
    expect(errorEn(datos({ fecha_nacimiento: "15/03/1985" }))).toEqual(["fecha_nacimiento"]);
  });
});
