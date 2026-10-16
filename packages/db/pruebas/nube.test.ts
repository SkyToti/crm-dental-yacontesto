import { describe, expect, it } from "vitest";
import { entornoDe } from "../semilla/nube";

/**
 * A qué proyecto apunta cada script (F2.0; docs/PRODUCCION.md): por omisión, al de desarrollo; con CRM_NUBE=produccion, al
 * de producción, y solo los scripts de producción. La demo, la semilla, los usuarios de ejemplo, las pruebas y la revisión
 * nunca: en producción no existe la empresa de demostración (4g).
 */
describe("a qué proyecto apunta cada script", () => {
  it("sin nada, al de desarrollo (.env.local)", () => {
    expect(entornoDe({}, "C:/proyecto/CRM-DENTAL/packages/db/semilla/alta.ts")).toEqual({ nombre: "desarrollo", archivo: ".env.local" });
    expect(entornoDe({ CRM_NUBE: "desarrollo" }, "apps/web/e2e/accesos.e2e.ts")).toEqual({ nombre: "desarrollo", archivo: ".env.local" });
  });

  it("con CRM_NUBE=produccion, al de producción (.env.produccion), si es un script de producción", () => {
    for (const script of ["alta.ts", "esquema.ts", "firmas.ts", "restablecer.ts", "llave.ts"]) {
      expect(entornoDe({ CRM_NUBE: "produccion" }, `C:\\proyecto\\CRM-DENTAL\\packages\\db\\semilla\\${script}`), script).toEqual({
        nombre: "produccion",
        archivo: ".env.produccion",
      });
    }
  });

  it("la demo, la semilla, los usuarios de ejemplo, las pruebas y la revisión no tocan producción", () => {
    for (const script of [
      "packages/db/semilla/cargar.ts",
      "packages/db/semilla/reiniciar.ts",
      "packages/db/semilla/usuarios.ts",
      "apps/web/e2e/accesos.e2e.ts",
      "apps/web/e2e/piloto.e2e.ts",
      "apps/web/scripts/recorrido.ts",
      "node_modules/vitest/vitest.mjs",
      "",
    ]) {
      expect(() => entornoDe({ CRM_NUBE: "produccion" }, script), script || "(sin script)").toThrow(/no apunta a producción/);
    }
  });

  it("un nombre que no es ninguno de los dos no se adivina", () => {
    expect(() => entornoDe({ CRM_NUBE: "prod" }, "packages/db/semilla/alta.ts")).toThrow(/CRM_NUBE/);
  });
});
