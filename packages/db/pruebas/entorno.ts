/**
 * La base de las pruebas: un PostgreSQL completo dentro de Node (PGlite 0.5.8 corre el 18.3; la nube, el 17), sin Docker ni
 * internet.
 * Se arma igual que el proyecto real: primero lo que Supabase trae de fábrica (supabase.sql), después cada
 * migración en orden. Las pruebas son archivos pgTAP en supabase/tests, los mismos que algún día correrá
 * `supabase test db` contra el proyecto de la nube.
 */
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pgtap } from "@electric-sql/pglite-pgtap";
import { readFileSync, readdirSync } from "node:fs";

const carpeta = (ruta: string) => new URL(ruta, import.meta.url);
const leer = (url: URL) => readFileSync(url, "utf8");

/**
 * Los archivos .sql de una carpeta de supabase/, en orden de nombre (el de la CLI de Supabase), con fin de línea LF: así los
 * tiene la nube, y git en Windows (core.autocrlf) los puede sacar con \r\n. Con el \r, el cuerpo de una función de varios
 * renglones ya no era el de la nube (F2.0: lo encontró la comparación del esquema).
 */
function sqlDe(sub: string, sufijo: string): { nombre: string; sql: string }[] {
  const dir = carpeta(`../supabase/${sub}/`);
  return readdirSync(dir)
    .filter((f) => f.endsWith(sufijo))
    .sort()
    .map((nombre) => ({ nombre, sql: leer(new URL(nombre, dir)).replace(/\r\n/g, "\n") }));
}

export const migraciones = () => sqlDe("migrations", ".sql");
export const archivosDePrueba = () => sqlDe("tests", ".test.sql");

/**
 * Una base nueva con todas las migraciones aplicadas, más el escenario de las pruebas de permisos
 * (escenario.sql: solo define pruebas.escenario(); cada archivo de pruebas decide si lo arma).
 */
export async function baseNueva(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { btree_gist, pg_trgm, pgcrypto, unaccent, pgtap } });
  await db.exec(leer(carpeta("./supabase.sql")));
  for (const m of migraciones()) {
    try {
      await db.exec(m.sql);
    } catch (e) {
      throw new Error(`La migración ${m.nombre} falló: ${(e as Error).message}`);
    }
  }
  await db.exec(leer(carpeta("./escenario.sql")));
  return db;
}

/**
 * Corre un archivo pgTAP y junta su salida. Cada aserción devuelve un renglón «ok N - …» o «not ok N - …»
 * (con su diagnóstico en renglones «# …»); finish() avisa si se corrieron más o menos pruebas que el plan.
 */
export async function correrTap(db: PGlite, sql: string): Promise<{ salida: string[]; fallas: string[]; plan: number | null }> {
  const resultados = await db.exec(sql);
  const salida = resultados
    .flatMap((r) => r.rows.flatMap((fila) => Object.values(fila as Record<string, unknown>)))
    .filter((v): v is string => typeof v === "string")
    .flatMap((v) => v.split("\n"));
  const fallas = salida.filter((l) => /^not ok\b/.test(l) || /^# Looks like/.test(l));
  const enPlan = salida.map((l) => l.match(/^1\.\.(\d+)$/)).find(Boolean);
  return { salida, fallas, plan: enPlan ? Number(enPlan[1]) : null };
}
