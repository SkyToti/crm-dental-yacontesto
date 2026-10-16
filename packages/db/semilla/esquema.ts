/**
 * ¿El esquema de la nube es el del código? (F2.0; docs/decisiones/0013)
 *
 *   node packages/db/semilla/esquema.ts
 *
 * Aplica las migraciones desde cero en PGlite, le pide la misma foto a la nube de CRM-DENTAL/.env.local (la función
 * public.catalogo_del_esquema(), con la llave secreta) y las compara renglón por renglón: las tablas y sus reglas por fila,
 * las columnas, las restricciones, los índices, las funciones con su search_path y quién las ejecuta, los permisos, los
 * disparadores, Realtime y la cubeta del expediente. Así se sabe que producción quedó igual que el código.
 *
 * Sale igual, o dice qué difiere: lo que solo está de un lado y lo que cambió. Lo que difiere solo por la versión de
 * PostgreSQL (PGlite corre 18; la nube, 17) va con su razón en POR_LA_VERSION y no cuenta; lo demás sí, y el script
 * termina con error.
 */
import { pathToFileURL } from "node:url";
import { baseNueva } from "../pruebas/entorno.ts";
import { nube, type Nube } from "./nube.ts";

export interface Renglon {
  categoria: string;
  clave: string;
  definicion: string | null;
}

export interface Diferencia {
  tipo: "solo_local" | "solo_nube" | "distinta";
  categoria: string;
  clave: string;
  local: string | null;
  nube: string | null;
}

export interface Explicacion {
  porque: string;
  aplica: (d: Diferencia) => boolean;
}

/** La foto que sale de aplicar las migraciones desde cero, en PGlite */
export async function catalogoLocal(): Promise<Renglon[]> {
  const db = await baseNueva();
  try {
    // En UTC, como la API de Supabase: un instante guardado en una restricción (la de la zona horaria de las sucursales) se
    // escribe en la zona de la sesión, y PGlite toma la de la PC. Lo encontró la primera comparación (16-oct).
    await db.query("set timezone = 'UTC'");
    return (await db.query<Renglon>("select categoria, clave, definicion from public.catalogo_del_esquema()")).rows;
  } finally {
    await db.close();
  }
}

/** La foto de la nube, por la API con la llave secreta. De mil en mil: la API de Supabase no da más de mil renglones */
export async function catalogoNube(n: Nube): Promise<Renglon[]> {
  const todos: Renglon[] = [];
  for (let desde = 0; ; desde += 1000) {
    const pagina = await n.rpc<Renglon[]>(`catalogo_del_esquema?order=categoria,clave&limit=1000&offset=${desde}`);
    todos.push(...pagina);
    if (pagina.length < 1000) return todos;
  }
}

/** Renglón por renglón: cuántos son iguales y cada diferencia, por categoría y clave */
export function comparar(local: Renglon[], enLaNube: Renglon[]): { iguales: number; diferencias: Diferencia[] } {
  const llave = (r: Renglon) => `${r.categoria} ${r.clave}`;
  const deLaNube = new Map(enLaNube.map((r) => [llave(r), r]));
  const diferencias: Diferencia[] = [];
  let iguales = 0;
  for (const l of local) {
    const n = deLaNube.get(llave(l));
    deLaNube.delete(llave(l));
    if (!n) diferencias.push({ tipo: "solo_local", categoria: l.categoria, clave: l.clave, local: l.definicion, nube: null });
    else if (n.definicion !== l.definicion) diferencias.push({ tipo: "distinta", categoria: l.categoria, clave: l.clave, local: l.definicion, nube: n.definicion });
    else iguales++;
  }
  for (const n of deLaNube.values()) diferencias.push({ tipo: "solo_nube", categoria: n.categoria, clave: n.clave, local: null, nube: n.definicion });
  diferencias.sort((a, b) => a.categoria.localeCompare(b.categoria) || a.clave.localeCompare(b.clave));
  return { iguales, diferencias };
}

/**
 * Lo que difiere solo por la versión de PostgreSQL entre PGlite (18) y la nube (17), cada cosa con su razón. Vacío
 * mientras no aparezca nada: cada renglón que entre aquí se explica en la decisión 0013.
 */
export const POR_LA_VERSION: Explicacion[] = [];

export function explicar(diferencias: Diferencia[], explicaciones: Explicacion[] = POR_LA_VERSION) {
  return diferencias.map((d) => ({ ...d, porque: explicaciones.find((e) => e.aplica(d))?.porque ?? null }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = nube();
  console.log(`Proyecto: ${new URL(n.url).hostname.split(".")[0]} (${n.entorno})`);
  const [local, enLaNube] = await Promise.all([catalogoLocal(), catalogoNube(n)]);
  const { iguales, diferencias } = comparar(local, enLaNube);
  const explicadas = explicar(diferencias);

  const porCategoria = new Map<string, { categoria: string; desde_cero: number; en_la_nube: number; iguales: number }>();
  const fila = (categoria: string) => porCategoria.get(categoria) ?? porCategoria.set(categoria, { categoria, desde_cero: 0, en_la_nube: 0, iguales: 0 }).get(categoria)!;
  for (const r of local) fila(r.categoria).desde_cero++;
  for (const r of enLaNube) fila(r.categoria).en_la_nube++;
  const distintas = new Set(diferencias.map((d) => `${d.categoria} ${d.clave}`));
  for (const r of local) if (!distintas.has(`${r.categoria} ${r.clave}`)) fila(r.categoria).iguales++;
  console.table([...porCategoria.values()].sort((a, b) => a.categoria.localeCompare(b.categoria)));

  const sinExplicar = explicadas.filter((d) => !d.porque);
  for (const d of explicadas) {
    console.log(`\n${d.porque ? "Por la versión" : "DIFERENCIA"} · ${d.tipo} · ${d.categoria} · ${d.clave}`);
    if (d.local !== null) console.log(`   desde cero: ${d.local}`);
    if (d.nube !== null) console.log(`   en la nube: ${d.nube}`);
    if (d.porque) console.log(`   porque: ${d.porque}`);
  }
  console.log(
    sinExplicar.length === 0
      ? `\nIgual: ${iguales} de ${local.length} renglones${explicadas.length ? `, y ${explicadas.length} que solo difieren por la versión` : ""}.`
      : `\nNO ES IGUAL: ${sinExplicar.length} ${sinExplicar.length === 1 ? "diferencia" : "diferencias"} sin explicar (arriba).`,
  );
  if (sinExplicar.length > 0) process.exitCode = 1;
}
