import { describe, expect, it } from "vitest";
import { archivosDePrueba, baseNueva, correrTap } from "./entorno";

/**
 * Cada archivo de supabase/tests corre en una base nueva, con todas las migraciones. Un archivo pasa si
 * declaró su plan y ninguna aserción dijo «not ok».
 */
describe("la base (pgTAP en PGlite)", () => {
  for (const archivo of archivosDePrueba()) {
    it(archivo.nombre, async () => {
      const db = await baseNueva();
      try {
        const { salida, fallas, plan } = await correrTap(db, archivo.sql);
        expect(plan, "el archivo debe empezar con select plan(n)").not.toBeNull();
        expect(fallas, salida.join("\n")).toEqual([]);
      } finally {
        await db.close();
      }
    });
  }
});
