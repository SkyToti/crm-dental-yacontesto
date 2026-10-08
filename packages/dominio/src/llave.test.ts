import { describe, expect, it } from "vitest";
import {
  DOMINIO_DEL_ASISTENTE,
  armarLlave,
  correoDelAsistente,
  hashDeLlave,
  leerLlave,
  nuevaContrasena,
  prefijoDeLlave,
  type PartesDeLlave,
} from "./llave";

const PARTES: PartesDeLlave = {
  id: "3f2a9b1c-0d4e-4f5a-8b6c-7d8e9f0a1b2c",
  contrasena: "a".repeat(40) + "_-Z",
  totp: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
};
const LLAVE = `crm1.3f2a9b1c0d4e4f5a8b6c7d8e9f0a1b2c.${"a".repeat(40)}_-Z.JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP`;

describe("la llave del asistente", () => {
  it("lleva el id, la contraseña y la clave del TOTP, separados por puntos", () => {
    expect(armarLlave(PARTES)).toBe(LLAVE);
    expect(leerLlave(LLAVE)).toEqual(PARTES);
  });

  it("solo se lee con su forma exacta: lo demás no es una llave", () => {
    const malas = [
      "",
      LLAVE.replace("crm1.", "crm2."),
      LLAVE.replace("3f2a9b1c", "3F2A9B1C"), // el id va en minúsculas
      LLAVE.replace("3f2a9b1c", "3f2a9b1"), // un carácter de menos
      LLAVE.replace("_-Z", "_-"), // la contraseña son 43 caracteres
      LLAVE.replace("_-Z", "_-="), // sin relleno de base64
      LLAVE.replace("JBSWY3DP", "JBSWY3D1"), // el 1 no es de base32
      `${LLAVE}.extra`,
      ` ${LLAVE}`,
      `${LLAVE}\n`,
    ];
    for (const mala of malas) expect(leerLlave(mala), JSON.stringify(mala)).toBeNull();
  });

  it("de su id salen el correo de la cuenta que abre (en un dominio reservado) y el prefijo que ve el dueño", () => {
    expect(correoDelAsistente(PARTES.id)).toBe(`asistente.3f2a9b1c0d4e4f5a8b6c7d8e9f0a1b2c@${DOMINIO_DEL_ASISTENTE}`);
    expect(DOMINIO_DEL_ASISTENTE.endsWith(".test")).toBe(true);
    expect(prefijoDeLlave(PARTES.id)).toBe("crm1.3f2a9b1c");
    expect(LLAVE.startsWith(prefijoDeLlave(PARTES.id))).toBe(true);
  });

  it("en la base solo vive su hash: SHA-256 en hexadecimal", () => {
    expect(hashDeLlave("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hashDeLlave(LLAVE)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeLlave(LLAVE)).not.toBe(hashDeLlave(LLAVE.replace("_-Z", "_-Y")));
  });

  it("la contraseña de cada cuenta sale al azar: 32 bytes, 43 caracteres de base64url", () => {
    const a = nuevaContrasena();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nuevaContrasena()).not.toBe(a);
    expect(leerLlave(armarLlave({ ...PARTES, contrasena: a }))?.contrasena).toBe(a);
  });
});
