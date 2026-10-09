/**
 * La fluidez (subfase 1.7), portada de scripts/fluidez.mjs del prototipo, con la sesión de recepción de Norte:
 *
 *  A) Edge CON VENTANA (usa la GPU de la PC) en 1280 × 800 y en 1194 × 834 (el iPad en horizontal): 10 s de agenda sin
 *     esperar a que nada se detenga (Día, Semana y Mes; abrir y cerrar una cita; arrastrar un bloque y regresarlo a su
 *     lugar, que no escribe nada; abrir y cerrar Pacientes) → cuadros por segundo (meta ≥ 55) y el percentil 99 del
 *     tiempo de cuadro (meta ≤ 33 ms).
 *  B) Chromium en el iPhone 13 con la CPU 4× más lenta: ninguna tarea de más de 100 ms al cambiar de vista, al abrir
 *     Pacientes y una ficha, y al desplazar la lista (se reportan todas las de más de 50 ms).
 *
 *   corepack pnpm --filter @crm/web build && node scripts/fluidez.ts [--url …]
 *
 * Abre una ventana de Edge unos 30 s. Usa los usuarios ficticios: no se corre a la vez que las pruebas de punta a punta.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { esperarAgenda } from "../e2e/comun.ts";
import { quieta } from "./pantallas.ts";
import { perfil } from "./perfiles.ts";
import { servir } from "./servidor.ts";
import { conSesion, prepararSesiones } from "./sesiones.ts";

const i = process.argv.indexOf("--url");
const local = i >= 0 ? null : await servir(fileURLToPath(new URL("../dist", import.meta.url)));
const base = i >= 0 ? process.argv[i + 1]! : local!.url;
const sesiones = await prepararSesiones(["norte"]);
const norte = sesiones.get("norte")!;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

function estadistica(deltas: number[]) {
  const total = deltas.reduce((a, b) => a + b, 0);
  const orden = [...deltas].sort((a, b) => a - b);
  const p = (q: number) => orden[Math.min(orden.length - 1, Math.floor(q * orden.length))] ?? 0;
  return {
    cuadros: deltas.length,
    segundos: +(total / 1000).toFixed(2),
    fps: +((deltas.length * 1000) / total).toFixed(1),
    p50: +p(0.5).toFixed(1),
    p99: +p(0.99).toFixed(1),
    max: +(orden.at(-1) ?? 0).toFixed(1),
  };
}

/** 10 s de agenda, en bucle, sin esperar a que nada se aquiete */
async function guion(p: Page, segundos = 10) {
  const t0 = Date.now();
  const acciones: string[] = [];
  while (Date.now() - t0 < segundos * 1000) {
    for (const vista of ["Semana", "Mes", "Día"]) {
      await p.getByRole("tab", { name: vista }).click();
      acciones.push(vista);
      await espera(500);
    }
    const bloque = p.locator(".agenda-cita").first();
    const caja = await bloque.boundingBox();
    if (caja) {
      await bloque.click();
      acciones.push("abre una cita");
      await espera(600);
      await p.keyboard.press("Escape");
      await espera(500);
      // arrastrar y regresar al mismo lugar: se ve la sombra, y al soltar donde estaba no se escribe nada
      await p.mouse.move(caja.x + 8, caja.y + 16);
      await p.mouse.down();
      await p.mouse.move(caja.x + 90, caja.y + 16, { steps: 12 });
      await p.mouse.move(caja.x + 8, caja.y + 16, { steps: 12 });
      await p.mouse.up();
      acciones.push("arrastra y regresa");
      await espera(400);
    }
    await p.getByRole("button", { name: /^Pacientes/ }).first().click();
    acciones.push("abre Pacientes");
    await espera(700);
    await p.keyboard.press("Escape");
    await espera(600);
  }
  return acciones;
}

async function medirCuadros(p: Page, etiqueta: string) {
  await p.evaluate(() => {
    const w = window as unknown as { __cuadros: number[]; __midiendo: boolean };
    w.__cuadros = [];
    w.__midiendo = true;
    let ultimo = 0;
    const f = (t: number) => {
      if (ultimo) w.__cuadros.push(t - ultimo);
      ultimo = t;
      if (w.__midiendo) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const acciones = await guion(p);
  const cuadros = await p.evaluate(() => {
    const w = window as unknown as { __cuadros: number[]; __midiendo: boolean };
    w.__midiendo = false;
    return w.__cuadros;
  });
  const e = estadistica(cuadros);
  console.log(`${etiqueta}: ${e.fps} cuadros por segundo · p99 ${e.p99} ms · mediana ${e.p50} ms · peor ${e.max} ms · ${e.cuadros} cuadros en ${e.segundos} s`);
  console.log(`   ${acciones.length} acciones: ${[...new Set(acciones)].join(", ")}`);
  return e.fps >= 55 && e.p99 <= 33;
}

let bien = true;
try {
  // ── A) Edge con ventana ─────────────────────────────────────────────────────────────────────────
  // si otra ventana tapa la de Edge, deja de dibujar y la medida se corta: estas banderas lo evitan
  const SIN_PAUSAS = ["--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"];
  for (const [ancho, alto] of [
    [1280, 800],
    [1194, 834],
  ] as const) {
    const edge = await chromium.launch({ channel: "msedge", headless: false, args: ["--window-position=40,20", `--window-size=${ancho + 20},${alto + 140}`, ...SIN_PAUSAS] });
    try {
      const contexto = await edge.newContext({ viewport: { width: ancho, height: alto }, serviceWorkers: "block" });
      await conSesion(contexto, norte);
      const p = await contexto.newPage();
      p.on("pageerror", (e) => console.log(`   error: ${String(e)}`));
      await p.goto(base);
      await esperarAgenda(p);
      await quieta(p);
      if (ancho === 1280) {
        const gpu = await p.evaluate(() => {
          const gl = document.createElement("canvas").getContext("webgl2");
          const d = gl?.getExtension("WEBGL_debug_renderer_info");
          return d && gl ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : "desconocida";
        });
        console.log(`Edge ${(await edge.version()).split(".")[0]} · GPU: ${gpu}`);
      }
      if (!(await medirCuadros(p, `A) Edge ${ancho} × ${alto}: la agenda`))) bien = false;
    } finally {
      await edge.close();
    }
  }

  // ── B) Chromium en el iPhone 13 con la CPU 4× ──────────────────────────────────────────────────
  const cr = await chromium.launch();
  try {
    const contexto = await cr.newContext({ ...perfil("iphone13").contexto, serviceWorkers: "block" });
    await conSesion(contexto, norte);
    const p = await contexto.newPage();
    await p.goto(base);
    await esperarAgenda(p);
    await quieta(p);
    const cdp = await contexto.newCDPSession(p);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.evaluate(() => {
      const w = window as unknown as { __largas: number[] };
      w.__largas = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__largas.push(e.duration))).observe({ type: "longtask" });
    });
    for (const vista of ["Semana", "Mes", "Día"]) {
      await p.getByRole("tab", { name: vista }).click();
      await espera(1200);
    }
    await p.getByRole("button", { name: /^Pacientes/ }).first().click();
    await p.locator("#pac-lista[aria-busy='false']").waitFor();
    await espera(1200);
    const lista = p.locator(".pac-lista-col");
    const alto = await lista.evaluate((el) => {
      const d = [el, ...el.querySelectorAll("*")].find((x) => x.scrollHeight > x.clientHeight + 8 && /(auto|scroll)/.test(getComputedStyle(x).overflowY));
      return d ? d.scrollHeight - d.clientHeight : 0;
    });
    for (let y = 0; y <= alto; y += 90) {
      await lista.evaluate((el, yy) => {
        const d = [el, ...el.querySelectorAll("*")].find((x) => x.scrollHeight > x.clientHeight + 8 && /(auto|scroll)/.test(getComputedStyle(x).overflowY));
        d?.scrollTo(0, yy);
      }, y);
      await espera(40);
    }
    await p.locator("#pac-lista .pac-fila").first().click();
    await p.locator(".pac-ficha[aria-busy='false']").waitFor();
    await espera(1200);
    const largas = await p.evaluate(() => (window as unknown as { __largas: number[] }).__largas);
    const max = largas.length ? Math.max(...largas) : 0;
    console.log(
      `B) Chromium en el iPhone 13 (390 × 664, DPR 3), CPU 4×: Semana, Mes y Día; Pacientes, ${alto} px de lista y una ficha: ` +
        `${largas.length} tareas de más de 50 ms; la más larga, ${max.toFixed(0)} ms${largas.length ? ` (${largas.map((d) => d.toFixed(0)).join(", ")})` : ""}`,
    );
    if (max > 100) bien = false;
  } finally {
    await cr.close();
  }
} finally {
  local?.servidor.close();
}
console.log(bien ? "\nFLUIDEZ: dentro de las metas" : "\nFLUIDEZ: FUERA de alguna meta");
process.exit(bien ? 0 : 1);
