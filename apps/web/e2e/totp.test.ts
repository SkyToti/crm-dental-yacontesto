import { describe, expect, it } from "vitest";
import { base32, totp } from "./totp.ts";

// Los vectores del RFC 6238 (apéndice B), con SHA-1: la clave es «12345678901234567890» en ASCII
const CLAVE = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("el código de la app del celular (TOTP, RFC 6238)", () => {
  it("base32 decodifica la clave como la da Supabase Auth", () => {
    expect(base32(CLAVE).toString("ascii")).toBe("12345678901234567890");
    expect(base32("gezd gnbv gy3t qojq gezd gnbv gy3t qojq").toString("ascii")).toBe("12345678901234567890");
    expect(() => base32("GEZ1")).toThrow(/base32/);
  });

  it("da los códigos del RFC en sus instantes", () => {
    const casos: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
      [20000000000, "65353130"],
    ];
    for (const [segundos, codigo] of casos) expect(totp(CLAVE, segundos * 1000, 8), `t = ${segundos}`).toBe(codigo);
  });

  it("con 6 dígitos, los últimos 6 del de 8", () => {
    expect(totp(CLAVE, 59_000)).toBe("287082");
  });
});
