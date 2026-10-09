import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Constants } from "../tipos";
import { baseNueva } from "./entorno";

/**
 * tipos.ts se genera con el MCP de Supabase contra la nube, y la nube recibe las mismas migraciones que
 * PGlite. Si alguien agrega una tabla, una columna, una función o un valor de un enum y no vuelve a generar
 * los tipos, esto falla y dice qué falta. Lee el archivo generado tal como sale (su formato es fijo).
 */
function leerTipos() {
  const renglones = readFileSync(new URL("../tipos.ts", import.meta.url), "utf8").split(/\r?\n/);
  const desde = (encabezado: string) => {
    const i = renglones.indexOf(encabezado);
    if (i < 0) throw new Error(`tipos.ts no trae «${encabezado.trim()}»`);
    return i + 1;
  };

  const columnas: Record<string, string[]> = {};
  for (let i = desde("    Tables: {"), tabla = ""; renglones[i] !== "    }"; i++) {
    const r = renglones[i]!;
    const nueva = r.match(/^ {6}(\w+): \{$/);
    if (nueva) tabla = nueva[1]!;
    if (r === "        Row: {") {
      const cols: string[] = [];
      for (i++; renglones[i] !== "        }"; i++) cols.push(renglones[i]!.match(/^ {10}(\w+)\??:/)![1]!);
      columnas[tabla] = cols.sort();
    }
  }

  const funciones: string[] = [];
  for (let i = desde("    Functions: {"); renglones[i] !== "    }"; i++) {
    // las cortas salen en un renglón: «cerrar_nota: { Args: { … }; Returns: string }»
    const f = renglones[i]!.match(/^ {6}(\w+): \{/);
    if (f) funciones.push(f[1]!);
  }
  return { columnas, funciones: funciones.sort() };
}

describe("tipos.ts está al día con las migraciones", () => {
  it("las mismas tablas, columnas, funciones de la API y valores de los enums", async () => {
    const tipos = leerTipos();
    const db = await baseNueva();
    try {
      const columnas: Record<string, string[]> = {};
      const filas = (
        await db.query<{ tabla: string; columna: string }>(
          `select c.table_name as tabla, c.column_name as columna from information_schema.columns c
           join pg_tables t on t.schemaname = c.table_schema and t.tablename = c.table_name
           where c.table_schema = 'public' order by 1, 2`,
        )
      ).rows;
      for (const { tabla, columna } of filas) (columnas[tabla] ??= []).push(columna);
      for (const tabla in columnas) columnas[tabla]!.sort();
      expect(tipos.columnas, "tablas y columnas de public").toEqual(columnas);

      // Las funciones que la API ofrece por /rest/v1/rpc: las de public que ejecuta authenticated, o solo la llave secreta
      // (desde 1.7: public.reiniciar_la_demostracion)
      const funciones = (
        await db.query<{ f: string }>(
          `select p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))
           order by 1`,
        )
      ).rows.map((r) => r.f);
      expect(tipos.funciones, "funciones de public").toEqual(funciones);

      const enums = (
        await db.query<{ tipo: string; valores: string[] }>(
          `select t.typname as tipo, array_agg(e.enumlabel order by e.enumsortorder) as valores
           from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
           where n.nspname = 'public' group by t.typname order by 1`,
        )
      ).rows;
      expect(Constants.public.Enums, "enums de public").toEqual(Object.fromEntries(enums.map((e) => [e.tipo, e.valores])));
    } finally {
      await db.close();
    }
  });
});
