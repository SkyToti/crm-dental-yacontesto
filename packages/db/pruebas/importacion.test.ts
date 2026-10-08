import { describe, expect, it } from "vitest";
import { leerHoja } from "@crm/dominio/hojas";
import { adivinarMapeo, bloques, cuadra, ensayar, ordenDeLasFechas, type Candidato, type Coincidencia, type Plan } from "@crm/dominio/importar";
import { archivoDeImportacion, comoCsv, comoXlsx } from "../semilla/importacion";
import { EMPRESA_EJEMPLO, semilla } from "../semilla/semilla";
import { baseNueva } from "./entorno";

/**
 * La importación completa en PGlite (subfase 1.3): el archivo de ejemplo (562 renglones ficticios: 500 nuevos), leído
 * como CSV y como .xlsx, contra la semilla y con public.posibles_duplicados de verdad. Lo que dice el ensayo cuadra,
 * los dos formatos dicen lo mismo, entran los 500 y la base queda con 500 más. Al ensayar otra vez, solo saldrían
 * como nuevos los 2 que no traen teléfono ni CURP: sin ellos no hay con qué compararlos (docs/decisiones/0007).
 */
const HOY = "2026-10-07";
const conteos = (p: Plan) => ({
  filas: p.filas,
  vacias: p.vacias,
  nuevas: p.nuevas.length,
  existentes: p.existentes.length,
  repetidas: p.repetidas.length,
  errores: p.errores.length,
  avisos: p.avisos.length,
  sinLlave: p.sinLlave,
});

describe("importar el archivo de ejemplo", () => {
  it("500 nuevos, 20 ya existían, 30 repetidos y 10 sin nombre: cuadra, en CSV y en .xlsx, y entran los 500", async () => {
    const db = await baseNueva();
    try {
      await db.exec(semilla({ lunes: "2026-10-12", ahora: "2026-10-19T12:00:00-06:00" }).sql);
      const archivo = archivoDeImportacion();
      // Como postgres, la llave maestra: aquí no se prueban permisos (eso es 011), sino el ensayo y la carga
      const buscar = async (candidatos: Candidato[]) =>
        (
          await db.query<Coincidencia>("select * from public.posibles_duplicados($1, $2::jsonb)", [
            EMPRESA_EJEMPLO,
            JSON.stringify(candidatos),
          ])
        ).rows;
      const contar = async () =>
        (await db.query<{ n: number }>("select count(*)::int as n from public.pacientes where empresa_id = $1", [EMPRESA_EJEMPLO])).rows[0]!.n;

      const hojaCsv = await leerHoja(comoCsv(archivo), "pacientes.csv");
      const hojaXlsx = await leerHoja(await comoXlsx(archivo), "pacientes.xlsx");
      const mapeo = adivinarMapeo(hojaCsv.encabezados);
      expect(mapeo).toEqual({ nombres: 0, apellido_paterno: 1, apellido_materno: 2, telefono: 3, correo: 4, fecha_nacimiento: 5, curp: 6 });
      expect(adivinarMapeo(hojaXlsx.encabezados)).toEqual(mapeo);
      // El orden de las fechas lo dice el archivo. El CSV: día/mes/año, porque hay días de más de 12; y trae 161 fechas
      // con día y mes de 12 o menos, que se habrían volteado si el orden se adivinara mal. El .xlsx las trae como número
      // de Excel, y sus 2 escritas no existen de ninguna forma: no hace falta preguntar.
      expect(ordenDeLasFechas(hojaCsv, mapeo.fecha_nacimiento)).toMatchObject({ orden: "dia-mes", mezcladas: false, ambiguas: 161 });
      expect(ordenDeLasFechas(hojaXlsx, mapeo.fecha_nacimiento)).toMatchObject({ orden: null, escritas: 2, ambiguas: 0 });

      const planCsv = await ensayar(hojaCsv, mapeo, HOY, buscar);
      const planXlsx = await ensayar(hojaXlsx, mapeo, HOY, buscar);
      expect(conteos(planCsv)).toEqual(archivo.esperado);
      expect(cuadra(planCsv)).toBe(true);
      // Las fechas del .xlsx llegan como número de Excel y las del CSV como día/mes/año: los mismos pacientes
      expect(conteos(planXlsx)).toEqual(archivo.esperado);
      expect(planXlsx.nuevas.map((f) => f.datos)).toEqual(planCsv.nuevas.map((f) => f.datos));

      // Guardar: los nuevos, por bloques, con las reglas de la base (CURP, teléfono, correo y CURP única)
      const antes = await contar();
      for (const bloque of bloques(planCsv.nuevas, 500)) {
        await db.query(
          `insert into public.pacientes (empresa_id, nombre, telefono, correo, fecha_nacimiento, curp)
           select $1, x.nombre, x.telefono, x.correo, x.fecha_nacimiento, x.curp
           from jsonb_to_recordset($2::jsonb) as x (nombre text, telefono text, correo text, fecha_nacimiento date, curp text)`,
          [EMPRESA_EJEMPLO, JSON.stringify(bloque.map((f) => f.datos))],
        );
      }
      const despues = await contar();
      expect({ antes, despues }).toEqual({ antes: 200, despues: 700 });

      // Otra vez el mismo archivo: ya están todos, menos los 2 que no traen con qué compararlos
      const otraVez = await ensayar(hojaCsv, mapeo, HOY, buscar);
      expect(conteos(otraVez)).toEqual({ filas: 560, vacias: 2, nuevas: 2, existentes: 518, repetidas: 30, errores: 10, avisos: 2, sinLlave: 2 });
      expect(cuadra(otraVez)).toBe(true);
    } finally {
      await db.close();
    }
  }, 120_000);
});
