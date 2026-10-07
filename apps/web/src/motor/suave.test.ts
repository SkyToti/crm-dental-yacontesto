import { describe, expect, test } from "vitest";
import { formatear, partirCifra } from "./suave";

// Las cifras que cuentan hasta su número (ui/Cifra.tsx) dependen de partirlas bien: si no, «14 mil» contaría
// hasta 14 y se comería « mil», o un precio perdería sus centavos.
describe("partirCifra", () => {
  test("separa el número de lo que lo rodea", () => {
    expect(partirCifra("14 mil")).toEqual({ n: 14, pre: "", post: " mil", decimales: 0, miles: false });
    expect(partirCifra("$1,490 al mes")).toEqual({ n: 1490, pre: "$", post: " al mes", decimales: 0, miles: true });
  });

  test("conserva los decimales", () => {
    expect(partirCifra("0.94")).toMatchObject({ n: 0.94, decimales: 2 });
  });

  test("lo que no es cifra queda tal cual", () => {
    expect(partirCifra("Por mapear")).toMatchObject({ n: null, pre: "Por mapear" });
    expect(partirCifra("2ª consulta")).toMatchObject({ n: null });
  });
});

describe("formatear", () => {
  test("pone comas de miles y respeta los decimales", () => {
    expect(formatear(1490, 0, true)).toBe("1,490");
    expect(formatear(14500, 0, false)).toBe("14,500");
    expect(formatear(0.94, 2, false)).toBe("0.94");
    expect(formatear(999, 0, false)).toBe("999");
  });
});
