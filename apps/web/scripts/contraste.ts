/**
 * El contraste de cada texto contra su fondo real (subfase 1.7), portado de scripts/contraste.mjs del prototipo: en cada
 * pantalla (pantallas.ts) y cada tamaño (perfiles.ts) se leen las cajas de cada texto visible y su color efectivo (con la
 * opacidad de sus ancestros), se vuelve transparente todo el texto, se fotografía el fondo de verdad (degradados, grano,
 * los bloques de la agenda) y se calcula el contraste píxel por píxel dentro de cada caja. Cada caja se resume con el
 * percentil 10: el 90 % de su fondo contrasta al menos eso. Meta (WCAG 1.4.3): 4.5:1 en texto chico y 3:1 en grande
 * (24 px, o 18.66 px en negrita). Lo deshabilitado no cuenta (WCAG lo exime), ni lo que tapa otra capa.
 *
 *   corepack pnpm --filter @crm/web build && node scripts/contraste.ts [--url …] [--perfil …] [--solo …]
 *
 * Usa los usuarios ficticios: no se corre a la vez que las pruebas de punta a punta.
 */
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";
import { pantallasPedidas, quieta } from "./pantallas.ts";
import { GPU, perfilesPedidos } from "./perfiles.ts";
import { servir } from "./servidor.ts";
import { conSesion, prepararSesiones, type Quien } from "./sesiones.ts";

interface Texto {
  texto: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: [number, number, number, number];
  op: number;
  tam: number;
  grande: boolean;
}

/** En el navegador: las cajas de cada texto visible, recortadas a lo que de verdad se ve, con su color efectivo */
function leerTextos(): Texto[] {
  const rgba = (s: string): [number, number, number, number] | null => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0]!, p[1]!, p[2]!, p.length > 3 ? p[3]! : 1];
  };
  const res: Texto[] = [];
  const vistos = new Set<Element>();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent?.trim();
    const el = n.parentElement;
    if (!t || !el || vistos.has(el) || el.closest(".sr-only")) continue;
    vistos.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    let op = 1;
    for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) op *= Number(getComputedStyle(a).opacity);
    if (op < 0.05) continue;
    const c = rgba(el instanceof SVGElement ? cs.fill : cs.color);
    if (!c) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const cajas = [...r.getClientRects()].filter((b) => b.width > 2 && b.height > 2);
    if (!cajas.length) continue;
    // solo lo que se ve: si otra capa (una pantalla encima) lo tapa, no cuenta
    const k0 = cajas[0]!;
    const arriba = document.elementFromPoint(k0.left + k0.width / 2, k0.top + k0.height / 2);
    if (!arriba || !(el.contains(arriba) || arriba.contains(el) || arriba === el)) continue;
    // un control deshabilitado no cuenta (WCAG 1.4.3 exime los componentes inactivos)
    if (el.closest(":disabled, [aria-disabled='true']")) continue;
    const b = cajas.reduce((m, k) => ({ l: Math.min(m.l, k.left), t: Math.min(m.t, k.top), r: Math.max(m.r, k.right), b: Math.max(m.b, k.bottom) }), {
      l: 1e9,
      t: 1e9,
      r: -1e9,
      b: -1e9,
    });
    // solo la parte que se ve: lo que un contenedor con desplazamiento o recorte deja fuera no es fondo del texto
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const o = getComputedStyle(a);
      if (!/(auto|scroll|hidden|clip)/.test(`${o.overflowX} ${o.overflowY}`)) continue;
      const q = a.getBoundingClientRect();
      b.l = Math.max(b.l, q.left);
      b.t = Math.max(b.t, q.top);
      b.r = Math.min(b.r, q.right);
      b.b = Math.min(b.b, q.bottom);
    }
    b.l = Math.max(b.l, 0);
    b.t = Math.max(b.t, 0);
    b.r = Math.min(b.r, innerWidth);
    b.b = Math.min(b.b, innerHeight);
    // lo que tapa otra capa encima (un aviso, la barra) tampoco es su fondo: se recorta
    const cubre = (x: number, y: number) => {
      let t2 = document.elementFromPoint(x, y);
      if (!t2 || el.contains(t2) || t2.contains(el)) return null;
      for (let p = t2.parentElement; p && !p.contains(el); p = p.parentElement) {
        const q = p.getBoundingClientRect();
        if (x < q.left - 2 || x > q.right + 2 || y < q.top - 2 || y > q.bottom + 2) break;
        t2 = p;
      }
      return t2;
    };
    for (const yy of [b.t + 1, b.b - 1])
      for (const xx of [b.l + 2, (b.l + b.r) / 2, b.r - 2]) {
        const t2 = cubre(xx, yy);
        if (!t2) continue;
        const q = t2.getBoundingClientRect();
        if (q.top <= b.t + 1) b.t = Math.max(b.t, q.bottom);
        else b.b = Math.min(b.b, q.top);
      }
    if (b.r - b.l < 3 || b.b - b.t < 3) continue;
    const tam = parseFloat(cs.fontSize);
    const peso = Number(cs.fontWeight) || 400;
    res.push({ texto: t.slice(0, 40), x: b.l, y: b.t, w: b.r - b.l, h: b.b - b.t, color: c, op: op * c[3], tam, grande: tam >= 24 || (tam >= 18.66 && peso >= 700) });
  }
  return res;
}

/** En una página aparte: el percentil 10 del contraste de cada caja contra los píxeles de su fondo */
function percentiles({ datos, textos, dpr }: { datos: string; textos: Texto[]; dpr: number }) {
  return (async () => {
    const img = new Image();
    img.src = `data:image/png;base64,${datos}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const L = (r: number, gg: number, bb: number) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(bb);
    return textos.map((t) => {
      const x = Math.max(0, Math.floor(t.x * dpr));
      const y = Math.max(0, Math.floor(t.y * dpr));
      const w = Math.max(1, Math.min(c.width - x, Math.ceil(t.w * dpr)));
      const h = Math.max(1, Math.min(c.height - y, Math.ceil(t.h * dpr)));
      const d = g.getImageData(x, y, w, h).data;
      const paso = Math.max(1, Math.floor((w * h) / 4000));
      const cs: number[] = [];
      for (let i = 0; i < w * h; i += paso) {
        const k = i * 4;
        const br = d[k]!;
        const bg = d[k + 1]!;
        const bb = d[k + 2]!;
        // el color del texto compuesto sobre ese píxel con su opacidad efectiva
        const l1 = L(t.color[0] * t.op + br * (1 - t.op), t.color[1] * t.op + bg * (1 - t.op), t.color[2] * t.op + bb * (1 - t.op));
        const l2 = L(br, bg, bb);
        cs.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
      }
      cs.sort((a, b) => a - b);
      return cs[Math.floor(cs.length * 0.1)] ?? 21;
    });
  })();
}

export interface FilaDeContraste extends Texto {
  donde: string;
  p10: number;
  meta: number;
}

/** El contraste de lo que se ve ahora en la página; `lector` es otra página donde se leen los píxeles */
export async function medirContraste(p: Page, lector: Page, donde: string): Promise<FilaDeContraste[]> {
  const textos = await p.evaluate(leerTextos);
  await p.addStyleTag({
    content: "*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}svg text{fill:transparent!important}",
  });
  await p.waitForTimeout(80);
  const png = await p.screenshot({ animations: "disabled" });
  await p.evaluate(() => document.querySelectorAll("style").forEach((s) => s.textContent?.startsWith("*{color:transparent") && s.remove()));
  const dpr = await p.evaluate(() => devicePixelRatio);
  const p10 = await lector.evaluate(percentiles, { datos: png.toString("base64"), textos, dpr });
  return textos.map((t, i) => ({ ...t, donde, p10: p10[i]!, meta: t.grande ? 3 : 4.5 }));
}

const argumento = (nombre: string) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const local = argumento("url") ? null : await servir(fileURLToPath(new URL("../dist", import.meta.url)));
  const base = argumento("url") ?? local!.url;
  const perfiles = perfilesPedidos();
  const pantallas = pantallasPedidas();
  const quienes = [...new Set(pantallas.map((s) => s.quien).filter((q): q is Quien => q !== null))];
  const sesiones = await prepararSesiones(quienes);
  const navegador = await chromium.launch({ args: GPU });
  const lector = await navegador.newPage();
  const resumen: { tamaño: string; textos: number; "mínimo chico": string; "mínimo grande": string; fuera: number }[] = [];
  const fuera: string[] = [];
  try {
    for (const perfil of perfiles) {
      const filas: FilaDeContraste[] = [];
      for (const pantalla of pantallas) {
        const contexto = await navegador.newContext({ ...perfil.contexto, serviceWorkers: "block" });
        // sin transiciones: al reponer el texto, su color no debe volver a animarse y medirse a medias
        await contexto.addInitScript(() => {
          addEventListener("DOMContentLoaded", () => {
            const s = document.createElement("style");
            s.textContent = "*,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important}";
            document.head.append(s);
          });
        });
        if (pantalla.quien) await conSesion(contexto, sesiones.get(pantalla.quien)!);
        const p = await contexto.newPage();
        try {
          await p.goto(base, { waitUntil: "domcontentloaded" });
          await pantalla.ir(p, (perfil.contexto.viewport?.width ?? 1280) <= 640);
          await quieta(p);
          filas.push(...(await medirContraste(p, lector, pantalla.nombre)));
          // si la página se desplaza (el teléfono), se mide pantalla por pantalla
          const alto = await p.evaluate(() => document.documentElement.scrollHeight);
          const vh = perfil.contexto.viewport?.height ?? 800;
          for (let y = Math.round(vh * 0.85); y < alto - 10; y += Math.round(vh * 0.85)) {
            await p.evaluate((yy) => window.scrollTo(0, yy), y);
            await p.waitForTimeout(250);
            filas.push(...(await medirContraste(p, lector, `${pantalla.nombre} (bajando ${y} px)`)));
          }
        } catch (e) {
          fuera.push(`[${perfil.id}] ${pantalla.nombre}: no se pudo llegar — ${(e as Error).message.split("\n")[0]}`);
        } finally {
          await contexto.close();
        }
      }
      const malas = filas.filter((f) => f.p10 < f.meta);
      const minimo = (xs: FilaDeContraste[]) => (xs.length ? `${Math.min(...xs.map((f) => f.p10)).toFixed(2)}:1` : "—");
      resumen.push({
        tamaño: perfil.nombre,
        textos: filas.length,
        "mínimo chico": minimo(filas.filter((f) => !f.grande)),
        "mínimo grande": minimo(filas.filter((f) => f.grande)),
        fuera: malas.length,
      });
      for (const m of malas) fuera.push(`[${perfil.id}] ${m.donde} · «${m.texto}» ${m.tam.toFixed(1)} px → ${m.p10.toFixed(2)}:1 (meta ${m.meta})`);
    }
  } finally {
    await navegador.close();
    local?.servidor.close();
  }
  console.log("Contraste por tamaño (percentil 10 de cada caja de texto contra su fondo real):");
  console.table(resumen);
  if (fuera.length) {
    console.log(`\n${fuera.length} fuera de la meta:`);
    for (const f of fuera.slice(0, 80)) console.log(`   ${f}`);
    console.log("\nCONTRASTE: FUERA DE LA META");
    process.exit(1);
  }
  console.log("\nCONTRASTE: todo dentro de la meta (≥ 4.5:1 chico, ≥ 3:1 grande)");
}
