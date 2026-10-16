/**
 * La copia de las firmas fuera de Supabase (F2.0; docs/decisiones/0013).
 *
 *   node packages/db/semilla/firmas.ts                        → a CRM-DENTAL/.pruebas/copia-de-firmas/ (git la ignora)
 *   node packages/db/semilla/firmas.ts --destino <carpeta>    → a otra carpeta
 *   CRM_NUBE=produccion node packages/db/semilla/firmas.ts …  → las de producción (su destino lo abre Diego: R2 u otro)
 *
 * Los respaldos de la base (PITR) no traen los archivos de Storage (REVISION-STACK, fuente 16). Esto le pide a la base la
 * ruta y la huella de cada firma (public.huellas_de_las_firmas(), solo la llave secreta), baja de la cubeta «expediente»
 * cada una que la copia no tenga ya con esa misma huella, comprueba su SHA-256 y la guarda con su ruta. La que no cuadra no
 * se guarda. Al final vuelve a leer la copia del disco y la cuadra con la base en número y en huella, y dice qué falta en la
 * cubeta y qué hay en ella sin renglón. Si algo no cuadra, termina con error.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { nube, type Nube } from "./nube.ts";

export interface Huella {
  archivo: string;
  huella: string;
}

/** De dónde sale la copia: la base (las huellas) y la cubeta (los archivos) */
export interface Fuente {
  huellas(): Promise<Huella[]>;
  /** null si la cubeta no lo tiene */
  bajar(archivo: string): Promise<Uint8Array | null>;
  enLaCubeta(): Promise<string[]>;
}

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** La huella de todo el conjunto: el SHA-256 de cada «archivo huella», en orden de ruta y un renglón cada uno */
export const huellaDelConjunto = (h: Huella[]) =>
  sha256(
    new TextEncoder().encode(
      h
        .map((x) => `${x.archivo} ${x.huella}`)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        .join("\n"),
    ),
  );

export async function copiarFirmas(fuente: Fuente, destino: string) {
  const huellas = await fuente.huellas();
  const distintas: string[] = [];
  const faltan: string[] = [];
  let copiadas = 0;
  let yaEstaban = 0;
  for (const h of huellas) {
    const ruta = resolve(destino, h.archivo);
    if (existsSync(ruta) && sha256(readFileSync(ruta)) === h.huella) {
      yaEstaban++;
      continue;
    }
    const bytes = await fuente.bajar(h.archivo);
    if (!bytes) faltan.push(h.archivo);
    else if (sha256(bytes) !== h.huella) distintas.push(h.archivo); // no se guarda: no es lo que se firmó
    else {
      mkdirSync(dirname(ruta), { recursive: true });
      writeFileSync(ruta, bytes);
      copiadas++;
    }
  }
  // La copia, leída otra vez del disco: lo que de verdad quedó
  const enLaCopia = huellas
    .filter((h) => existsSync(resolve(destino, h.archivo)))
    .map((h) => ({ archivo: h.archivo, huella: sha256(readFileSync(resolve(destino, h.archivo))) }));
  const conRenglon = new Set(huellas.map((h) => h.archivo));
  const sinRenglon = (await fuente.enLaCubeta()).filter((a) => !conRenglon.has(a)).sort();
  mkdirSync(destino, { recursive: true });
  writeFileSync(resolve(destino, "manifiesto.json"), JSON.stringify({ copiada: new Date().toISOString(), firmas: enLaCopia }, null, 2));
  const huellaDeLaBase = huellaDelConjunto(huellas);
  const huellaDeLaCopia = huellaDelConjunto(enLaCopia);
  return {
    enLaBase: huellas.length,
    copiadas,
    yaEstaban,
    enLaCopia: enLaCopia.length,
    distintas,
    faltan,
    sinRenglon,
    huellaDeLaBase,
    huellaDeLaCopia,
    cuadra: enLaCopia.length === huellas.length && huellaDeLaCopia === huellaDeLaBase && distintas.length === 0 && faltan.length === 0,
  };
}

/** La nube: las huellas por la API, de mil en mil (no da más), y los archivos de la cubeta «expediente» */
export const fuenteNube = (n: Nube): Fuente => ({
  huellas: async () => {
    const todas: Huella[] = [];
    for (let desde = 0; ; desde += 1000) {
      const pagina = await n.rpc<Huella[]>(`huellas_de_las_firmas?order=archivo&limit=1000&offset=${desde}`);
      todas.push(...pagina);
      if (pagina.length < 1000) return todas;
    }
  },
  bajar: (archivo) => n.storage.bajar("expediente", archivo),
  enLaCubeta: () => n.storage.todos("expediente", ""),
});

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--destino");
  const destino = resolve(i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : resolve(RAIZ, ".pruebas/copia-de-firmas"));
  const n = nube();
  console.log(`Proyecto: ${new URL(n.url).hostname.split(".")[0]} (${n.entorno}) → ${destino}`);
  const r = await copiarFirmas(fuenteNube(n), destino);
  console.table([
    { que: "firmas en la base (clinico.firmas)", cuantas: r.enLaBase },
    { que: "copiadas ahora", cuantas: r.copiadas },
    { que: "ya estaban, con su misma huella", cuantas: r.yaEstaban },
    { que: "en la copia, leídas del disco", cuantas: r.enLaCopia },
  ]);
  for (const a of r.distintas) console.log(`HUELLA DISTINTA (no se guardó): ${a}`);
  for (const a of r.faltan) console.log(`FALTA EN LA CUBETA: ${a}`);
  for (const a of r.sinRenglon) console.log(`En la cubeta sin renglón en la base: ${a}`);
  console.log(`Huella de la base:  ${r.huellaDeLaBase}\nHuella de la copia: ${r.huellaDeLaCopia}`);
  console.log(r.cuadra ? `Cuadra: ${r.enLaCopia} de ${r.enLaBase}, en número y en huella.` : "NO CUADRA: revisa arriba.");
  if (!r.cuadra) process.exitCode = 1;
}
