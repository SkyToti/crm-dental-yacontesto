/**
 * Lighthouse de accesibilidad en cada pantalla del CRM (subfase 1.7). La app vive detrás de la sesión y casi todas sus
 * pantallas se abren encima de la agenda, sin cambiar la dirección: por eso cada pantalla se audita en el modo
 * «snapshot» de Lighthouse (lo que se ve en ese momento), con Playwright llegando a ella con su sesión (pantallas.ts y
 * sesiones.ts) y Puppeteer conectado al mismo Chromium (Lighthouse habla Puppeteer). La de entrar, sin sesión.
 *
 *   corepack pnpm --filter @crm/web build && node scripts/lighthouse.ts [--url …] [--perfil pc-1280] [--solo agenda]
 *
 * Por omisión en la PC (1280) y en el iPad vertical. Meta: 100 en cada pantalla; si no, dice qué auditorías fallan y en
 * qué elementos. Usa los usuarios ficticios: no se corre a la vez que las pruebas de punta a punta.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { snapshot } from "lighthouse";
import { chromium } from "playwright";
import puppeteer from "puppeteer-core";
import { pantallasPedidas, quieta } from "./pantallas.ts";
import { PERFILES } from "./perfiles.ts";
import { servir } from "./servidor.ts";
import { conSesion, prepararSesiones, type Quien } from "./sesiones.ts";

const argumento = (nombre: string) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const local = argumento("url") ? null : await servir(fileURLToPath(new URL("../dist", import.meta.url)));
const base = argumento("url") ?? local!.url;
const ids = (argumento("perfil") ?? "pc-1280,ipad-vertical").split(",");
const perfiles = PERFILES.filter((p) => ids.includes(p.id));
const pantallas = pantallasPedidas();
const quienes = [...new Set(pantallas.map((s) => s.quien).filter((q): q is Quien => q !== null))];
const sesiones = await prepararSesiones(quienes);
const salida = new URL("../../../capturas/1.7/lighthouse/", import.meta.url);
mkdirSync(salida, { recursive: true });

const PUERTO = 9300 + Math.floor(Math.random() * 400);
const navegador = await chromium.launch({ args: [`--remote-debugging-port=${PUERTO}`] });
const titiritero = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PUERTO}`, defaultViewport: null });

const filas: { tamaño: string; pantalla: string; accesibilidad: number | string }[] = [];
const fallas: string[] = [];
const avisos = new Set<string>();
try {
  for (const perfil of perfiles) {
    for (const pantalla of pantallas) {
      const contexto = await navegador.newContext({ ...perfil.contexto, serviceWorkers: "block" });
      if (pantalla.quien) await conSesion(contexto, sesiones.get(pantalla.quien)!);
      const p = await contexto.newPage();
      try {
        // una dirección propia por página, para encontrarla desde Puppeteer
        const marca = `lh-${perfil.id}-${pantalla.id}`;
        await p.goto(`${base}#${marca}`, { waitUntil: "domcontentloaded" });
        await pantalla.ir(p, (perfil.contexto.viewport?.width ?? 1280) <= 640);
        await quieta(p);
        const pagina = (await titiritero.pages()).find((x) => x.url().endsWith(`#${marca}`));
        if (!pagina) throw new Error("Puppeteer no encontró la página");
        const r = await snapshot(pagina, {
          config: { extends: "lighthouse:default", settings: { onlyCategories: ["accessibility"], screenEmulation: { disabled: true }, formFactor: perfil.contexto.isMobile ? "mobile" : "desktop" } },
        });
        const lhr = r?.lhr;
        const puntos = lhr?.categories.accessibility?.score;
        const valor = typeof puntos === "number" ? Math.round(puntos * 100) : "—";
        filas.push({ tamaño: perfil.id, pantalla: pantalla.nombre, accesibilidad: valor });
        if (lhr) writeFileSync(new URL(`${perfil.id}-${pantalla.id}.json`, salida), JSON.stringify(lhr));
        // lo que cuenta para la nota (peso > 0) es falla; lo experimental, sin peso, va aparte como aviso
        const pesos = new Map((lhr?.categories.accessibility?.auditRefs ?? []).map((r) => [r.id, r.weight]));
        for (const a of Object.values(lhr?.audits ?? {})) {
          if (a.score === null || a.score === 1 || a.scoreDisplayMode === "notApplicable" || a.scoreDisplayMode === "informative" || a.scoreDisplayMode === "manual") continue;
          const detalles = a.details as { items?: { node?: { snippet?: string; nodeLabel?: string } }[] } | undefined;
          const donde = (detalles?.items ?? [])
            .slice(0, 3)
            .map((x) => (x.node?.nodeLabel ?? x.node?.snippet ?? "").replace(/\s+/g, " ").slice(0, 60))
            .join(" · ");
          const renglon = `[${perfil.id}] ${pantalla.nombre} · ${a.id}: ${a.title}${donde ? ` — ${donde}` : ""}`;
          if ((pesos.get(a.id) ?? 0) > 0) fallas.push(renglon);
          else avisos.add(`${a.id}: ${a.title}`);
        }
      } catch (e) {
        filas.push({ tamaño: perfil.id, pantalla: pantalla.nombre, accesibilidad: "no llegó" });
        fallas.push(`[${perfil.id}] ${pantalla.nombre}: ${(e as Error).message.split("\n")[0]}`);
      } finally {
        await contexto.close();
      }
    }
  }
} finally {
  await titiritero.disconnect();
  await navegador.close();
  local?.servidor.close();
}

console.log("Lighthouse, accesibilidad (0 a 100):");
console.table(filas);
if (fallas.length) {
  console.log(`\nLo que baja la nota:`);
  for (const f of fallas.slice(0, 60)) console.log(`   ${f}`);
}
if (avisos.size) {
  console.log(`\nAvisos que no cuentan para la nota (auditorías experimentales de axe, sin peso en Lighthouse):`);
  for (const a of avisos) console.log(`   ${a}`);
}
const minimo = Math.min(...filas.map((f) => (typeof f.accesibilidad === "number" ? f.accesibilidad : 0)));
console.log(`\nLIGHTHOUSE: la más baja, ${minimo}; los informes, en ${fileURLToPath(salida)}`);
process.exit(minimo === 100 ? 0 : 1);
