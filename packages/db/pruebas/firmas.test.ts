import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { copiarFirmas, huellaDelConjunto, sha256, type Fuente, type Huella } from "../semilla/firmas";

/**
 * La copia de las firmas fuera de Supabase (F2.0; docs/decisiones/0013), sin nube: una fuente falsa con lo que diría la base
 * (la ruta y la huella de cada firma) y lo que hay en la cubeta. Que copie lo que falta, que no guarde una firma cuya
 * huella no cuadra, que diga lo que falta y lo que sobra, y que la segunda vez no vuelva a bajar lo que ya tiene.
 */
const png = (texto: string) => new TextEncoder().encode(`PNG ficticio: ${texto}`);
const E = "e0000000-0000-4000-8000-00000000000a";
const P = "a0000000-0000-4000-8000-00000000000b";
const ruta = (n: number) => `${E}/${P}/f000000${n}-0000-4000-8000-000000000000.png`;

function fuenteFalsa(cubeta: Map<string, Uint8Array>, base: Huella[]) {
  const bajadas: string[] = [];
  const fuente: Fuente = {
    huellas: async () => base,
    bajar: async (archivo) => {
      bajadas.push(archivo);
      return cubeta.get(archivo) ?? null;
    },
    enLaCubeta: async () => [...cubeta.keys()],
  };
  return { fuente, bajadas };
}

describe("la copia de las firmas (F2.0)", () => {
  it("copia cada firma con su huella, y cuadra en número y en huella con la base", async () => {
    const destino = mkdtempSync(join(tmpdir(), "copia-de-firmas-"));
    try {
      const cubeta = new Map([1, 2, 3].map((n) => [ruta(n), png(`firma ${n}`)] as const));
      const base = [1, 2, 3].map((n) => ({ archivo: ruta(n), huella: sha256(png(`firma ${n}`)) }));
      const { fuente, bajadas } = fuenteFalsa(cubeta, base);

      const r = await copiarFirmas(fuente, destino);
      expect(r).toMatchObject({ enLaBase: 3, copiadas: 3, yaEstaban: 0, enLaCopia: 3, distintas: [], faltan: [], sinRenglon: [], cuadra: true });
      expect(r.huellaDeLaCopia).toBe(r.huellaDeLaBase);
      expect(readFileSync(join(destino, ruta(2)), "utf8")).toBe("PNG ficticio: firma 2");
      const manifiesto = JSON.parse(readFileSync(join(destino, "manifiesto.json"), "utf8"));
      expect(manifiesto.firmas).toHaveLength(3);
      expect(bajadas).toHaveLength(3);

      // La segunda vez no baja lo que ya tiene con la misma huella
      const otra = await copiarFirmas(fuente, destino);
      expect(otra).toMatchObject({ copiadas: 0, yaEstaban: 3, cuadra: true });
      expect(bajadas).toHaveLength(3);

      // Si alguien cambia un archivo de la copia, se nota y se vuelve a bajar
      writeFileSync(join(destino, ruta(1)), "otra cosa");
      expect(await copiarFirmas(fuente, destino)).toMatchObject({ copiadas: 1, yaEstaban: 2, cuadra: true });
    } finally {
      rmSync(destino, { recursive: true, force: true });
    }
  });

  it("no guarda una firma cuya huella no cuadra, dice cuál falta en la cubeta y cuál sobra, y entonces no cuadra", async () => {
    const destino = mkdtempSync(join(tmpdir(), "copia-de-firmas-"));
    try {
      const cubeta = new Map([
        [ruta(1), png("firma 1")],
        [ruta(2), png("firma 2, cambiada")],
        [ruta(9), png("sin renglón en la base")],
      ]);
      const base = [1, 2, 3].map((n) => ({ archivo: ruta(n), huella: sha256(png(`firma ${n}`)) }));
      const r = await copiarFirmas(fuenteFalsa(cubeta, base).fuente, destino);
      expect(r).toMatchObject({ enLaBase: 3, copiadas: 1, enLaCopia: 1, distintas: [ruta(2)], faltan: [ruta(3)], sinRenglon: [ruta(9)], cuadra: false });
      expect(() => readFileSync(join(destino, ruta(2)))).toThrow(); // la que no cuadra no se guarda
    } finally {
      rmSync(destino, { recursive: true, force: true });
    }
  });

  it("la huella del conjunto no depende del orden, y cambia si cambia una sola firma", () => {
    const a = [{ archivo: "b.png", huella: "2" }, { archivo: "a.png", huella: "1" }];
    expect(huellaDelConjunto(a)).toBe(huellaDelConjunto([...a].reverse()));
    expect(huellaDelConjunto(a)).not.toBe(huellaDelConjunto([{ archivo: "b.png", huella: "2" }, { archivo: "a.png", huella: "3" }]));
    // la misma cuenta que se hace en la nube con SQL (sha256 de «archivo huella» en orden C, renglón por renglón)
    expect(huellaDelConjunto(a)).toBe(sha256(new TextEncoder().encode("a.png 1\nb.png 2")));
  });
});
