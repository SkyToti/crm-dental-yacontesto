/**
 * El recorrido de 1.7, portado de scripts/recorrido.mjs y letra-minima.mjs del prototipo: cada pantalla del CRM
 * (pantallas.ts) en cada tamaño (perfiles.ts: la PC de 1280, el iPad Pro 11 en horizontal y en vertical y el iPhone 13),
 * con la sesión de quien la ve (sesiones.ts). De cada una:
 *
 *  - la captura, y al final la hoja de contacto de cada tamaño (para mirarlas TODAS: las medidas no ven todo);
 *  - las medidas de las pruebas de punta a punta (e2e/comun.ts): sin desborde a lo ancho, nada escrito bajo 11 px ni en
 *    vertical, y sin textos encimados en toda la pantalla;
 *  - los errores de la consola y de la página.
 *
 *   corepack pnpm --filter @crm/web build && node scripts/recorrido.ts
 *   node scripts/recorrido.ts --url https://… --etiqueta vista-previa      (contra la vista previa publicada)
 *   node scripts/recorrido.ts --perfil iphone13 --solo agenda,expediente  (solo eso)
 *
 * Sale en capturas/1.7/recorrido-<etiqueta>/ (git lo ignora). Usa los usuarios ficticios: no se corre a la vez que las
 * pruebas de punta a punta (las dos les cambian la contraseña).
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";
import { fallas, medidas } from "../e2e/comun.ts";
import { pantallasPedidas, quieta } from "./pantallas.ts";
import { GPU, perfilesPedidos } from "./perfiles.ts";
import { servir } from "./servidor.ts";
import { conSesion, prepararSesiones, type Quien } from "./sesiones.ts";

const argumento = (nombre: string) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const etiqueta = argumento("etiqueta") ?? "local";
const salida = new URL(`../../../capturas/1.7/recorrido-${etiqueta}/`, import.meta.url);
rmSync(salida, { recursive: true, force: true });
mkdirSync(salida, { recursive: true });

const local = argumento("url") ? null : await servir(fileURLToPath(new URL("../dist", import.meta.url)));
const base = argumento("url") ?? local!.url;
const perfiles = perfilesPedidos();
const pantallas = pantallasPedidas();
const quienes = [...new Set(pantallas.map((s) => s.quien).filter((q): q is Quien => q !== null))];
console.log(`Recorrido «${etiqueta}» sobre ${base}: ${pantallas.length} pantallas × ${perfiles.length} tamaños`);
const sesiones = await prepararSesiones(quienes);

/** Ningún texto en vertical (la regla de DISENO.md, como letra-minima.mjs del prototipo) */
async function sinVertical(p: Page, donde: string) {
  const verticales = await p.evaluate(() => {
    const r: string[] = [];
    const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = recorrido.nextNode(); n; n = recorrido.nextNode()) {
      const el = n.parentElement;
      const texto = n.textContent?.trim();
      if (!el || !texto || el.closest("svg, .sr-only") || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const e = getComputedStyle(el);
      if (e.writingMode.startsWith("vertical") || /rotate\((90|-90|270)/.test(e.transform)) r.push(texto.slice(0, 30));
    }
    return r;
  });
  if (verticales.length) {
    console.log(`   ✗ ${donde}: texto en vertical: ${verticales.slice(0, 3).join(" · ")}`);
    fallas.push(`${donde}: texto en vertical`);
  }
}

const navegador = await chromium.launch({ args: GPU });
const errores: string[] = [];
const hechas: { perfil: string; nombre: string; pantalla: string; archivo: string }[] = [];
try {
  for (const perfil of perfiles) {
    console.log(`\n${perfil.nombre}`);
    for (const pantalla of pantallas) {
      const contexto = await navegador.newContext({ ...perfil.contexto, serviceWorkers: "block" });
      if (pantalla.quien) await conSesion(contexto, sesiones.get(pantalla.quien)!);
      const p = await contexto.newPage();
      const donde = `${pantalla.nombre} en ${perfil.id}`;
      p.on("console", (m) => m.type() === "error" && errores.push(`[${perfil.id} · ${pantalla.id}] ${m.text().slice(0, 200)}`));
      p.on("pageerror", (e) => errores.push(`[${perfil.id} · ${pantalla.id}] ${String(e).slice(0, 200)}`));
      try {
        await p.goto(base, { waitUntil: "domcontentloaded" });
        await pantalla.ir(p, (perfil.contexto.viewport?.width ?? 1280) <= 640);
        await quieta(p);
        const archivo = `${perfil.id}-${pantalla.id}.png`;
        await p.screenshot({ path: fileURLToPath(new URL(archivo, salida)), animations: "disabled" });
        hechas.push({ perfil: perfil.id, nombre: perfil.nombre, pantalla: pantalla.nombre, archivo });
        await medidas(p, donde, { encimados: "body" });
        await sinVertical(p, donde);
      } catch (e) {
        console.log(`   ✗ ${donde}: no se pudo llegar — ${(e as Error).message.split("\n")[0]}`);
        fallas.push(`${donde}: no se pudo llegar`);
        await p.screenshot({ path: fileURLToPath(new URL(`${perfil.id}-${pantalla.id}-FALLA.png`, salida)) }).catch(() => undefined);
      } finally {
        await contexto.close();
      }
    }
  }

  // La hoja de contacto de cada tamaño: todas sus pantallas en una imagen
  for (const perfil of perfiles) {
    const suyas = hechas.filter((h) => h.perfil === perfil.id);
    if (!suyas.length) continue;
    const ancho = (perfil.contexto.viewport?.width ?? 1280) > 640 ? 420 : 200;
    const html = `<!doctype html><meta charset="utf-8"><style>
      body{margin:16px;font:13px system-ui;background:#e9e9e9;color:#222}
      h1{font-size:16px;margin:0 0 12px}
      .rejilla{display:flex;flex-wrap:wrap;gap:12px}
      figure{margin:0;width:${ancho}px} img{width:100%;display:block;border:1px solid #bbb;background:#fff}
      figcaption{margin-top:4px}
    </style><h1>${perfil.nombre} · ${etiqueta}</h1><div class="rejilla">${suyas
      .map((h) => `<figure><img src="${h.archivo}"><figcaption>${h.pantalla}</figcaption></figure>`)
      .join("")}</div>`;
    const archivoHtml = new URL(`hoja-${perfil.id}.html`, salida);
    writeFileSync(archivoHtml, html);
    const hoja = await navegador.newPage({ viewport: { width: 4 * (ancho + 12) + 32, height: 800 } });
    await hoja.goto(pathToFileURL(fileURLToPath(archivoHtml)).href);
    await hoja.waitForLoadState("load");
    await hoja.screenshot({ path: fileURLToPath(new URL(`hoja-${perfil.id}.png`, salida)), fullPage: true });
    await hoja.close();
  }
} finally {
  await navegador.close();
  local?.servidor.close();
}

console.log(`\nErrores de la consola: ${errores.length}`);
for (const e of errores.slice(0, 20)) console.log(`   ${e}`);
console.log(`Capturas y hojas de contacto: ${fileURLToPath(salida)}`);
if (fallas.length || errores.length) {
  console.log(`\nRECORRIDO: ${fallas.length} medida(s) fuera y ${errores.length} error(es) de la consola`);
  process.exit(1);
}
console.log(`\nRECORRIDO: ${hechas.length} pantallas en verde`);
