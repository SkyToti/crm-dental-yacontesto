import { describe, expect, it } from "vitest";
import { catalogoLocal, comparar, explicar, type Renglon } from "../semilla/esquema";
import { migraciones } from "./entorno";

/**
 * La comparación del esquema (F2.0; docs/decisiones/0013): el catálogo que sale de aplicar las migraciones desde cero en
 * PGlite contra el de la nube. Aquí, sin nube: que la foto de PGlite sea estable y que la comparación diga cada
 * diferencia, y aparte las que se explican por la versión de PostgreSQL.
 */
describe("la comparación del esquema (F2.0)", () => {
  it("la foto desde cero sale igual en cada corrida, y contra sí misma no da diferencias", async () => {
    const una = await catalogoLocal();
    const otra = await catalogoLocal();
    expect(una.length, "trae cientos de objetos").toBeGreaterThan(300);
    const r = comparar(una, otra);
    expect(r.diferencias).toEqual([]);
    expect(r.iguales).toBe(una.length);
    // Un instante guardado en una restricción se escribe en la zona de la sesión: la foto se toma en UTC, como la API de
    // Supabase, y no en la de la PC (PGlite toma la suya: Etc/GMT+6 en la de Diego)
    expect(una.find((x) => x.clave === "public.sucursales.sucursales_zona_horaria_check")?.definicion).toBe(
      "CHECK ((('2000-01-01 00:00:00+00'::timestamp with time zone AT TIME ZONE zona_horaria) IS NOT NULL))",
    );
  });

  it("PGlite aplica las migraciones en LF, como las tiene la nube, aunque git las saque con \\r\\n en Windows", () => {
    // Con core.autocrlf, una migración sacada otra vez por git llega con \r\n: sus funciones de varios renglones guardaban el
    // \r en su cuerpo y la foto ya no era la de la nube (lo encontró la segunda comparación del 16-oct, en dos funciones)
    expect(migraciones().filter((m) => m.sql.includes("\r")).map((m) => m.nombre)).toEqual([]);
  });

  it("dice lo que solo está de un lado y lo que cambió, y aparta lo que se explica por la versión", () => {
    const tabla = (rls: boolean): Renglon => ({ categoria: "tabla", clave: "public.citas", definicion: `tipo r, reglas por fila ${rls}, forzadas false` });
    const funcion = (nombre: string): Renglon => ({ categoria: "funcion", clave: `public.${nombre}()`, definicion: "invoker, s, sql, cuerpo 0" });
    const regla: Renglon = { categoria: "regla", clave: "public.citas · ven las citas", definicion: "r permisiva para authenticated" };

    const r = comparar([tabla(true), regla, funcion("f")], [tabla(false), funcion("f"), funcion("g")]);
    expect(r.iguales).toBe(1);
    expect(r.diferencias).toEqual([
      { tipo: "solo_nube", categoria: "funcion", clave: "public.g()", local: null, nube: "invoker, s, sql, cuerpo 0" },
      { tipo: "solo_local", categoria: "regla", clave: "public.citas · ven las citas", local: "r permisiva para authenticated", nube: null },
      {
        tipo: "distinta",
        categoria: "tabla",
        clave: "public.citas",
        local: "tipo r, reglas por fila true, forzadas false",
        nube: "tipo r, reglas por fila false, forzadas false",
      },
    ]);

    const explicadas = explicar(r.diferencias, [{ porque: "una de prueba", aplica: (d) => d.categoria === "funcion" }]);
    expect(explicadas.map((d) => [d.clave, d.porque])).toEqual([
      ["public.g()", "una de prueba"],
      ["public.citas · ven las citas", null],
      ["public.citas", null],
    ]);
  });
});
