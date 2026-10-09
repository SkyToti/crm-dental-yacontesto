/**
 * Lo que pesa la app y lo que tarda en abrir (subfase 1.7), portado de scripts/carga.mjs del prototipo.
 *
 * 1. Cada pieza del build (dist/assets): su tamaño tal cual, en gzip y en brotli (Vercel manda brotli o gzip).
 * 2. En el perfil del iPhone 13, con 4G lenta (1.6 Mbps de bajada, 750 kbps de subida, 150 ms de latencia) y la CPU 4×
 *    más lenta, y en la PC de la clínica (1280, sin frenos): 3 veces con la caché vacía, cuánto tarda en verse la
 *    pantalla de entrar y cuánto JS bajó antes (comprimido con gzip, como lo sirve scripts/servidor.ts). Lo que la app
 *    pide después, en reposo, no cuenta como inicial. Reporta cada corrida y la mediana.
 *
 *   corepack pnpm --filter @crm/web build && node scripts/carga.ts [carpeta]      (por omisión, dist/)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { chromium } from "playwright";
import { GPU, perfil, type Perfil } from "./perfiles.ts";
import { servir } from "./servidor.ts";

const carpeta = resolve(process.argv[2] ?? fileURLToPath(new URL("../dist", import.meta.url)));
const kB = (n: number) => `${(n / 1000).toFixed(1)} kB`;

// ── 1. Las piezas ────────────────────────────────────────────────────────────────────────────────────

const assets = join(carpeta, "assets");
const piezas = readdirSync(assets)
  .filter((f) => /\.(js|css)$/.test(f))
  .map((f) => {
    const bytes = readFileSync(join(assets, f));
    return {
      pieza: f,
      tal_cual: statSync(join(assets, f)).size,
      gzip: gzipSync(bytes, { level: 9 }).length,
      brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    };
  })
  .sort((a, b) => b.tal_cual - a.tal_cual);
const html = readFileSync(join(carpeta, "index.html"), "utf8");
// lo que pide index.html desde el principio: el script de entrada y lo que precarga (modulepreload)
const iniciales = new Set([...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]));
console.log("Las piezas del build (* = las pide index.html desde el principio):");
console.table(
  piezas.map((p) => ({
    pieza: `${iniciales.has(p.pieza) ? "* " : "  "}${p.pieza}`,
    "tal cual": kB(p.tal_cual),
    gzip: kB(p.gzip),
    brotli: kB(p.brotli),
  })),
);
const suma = (k: "tal_cual" | "gzip" | "brotli", filtro: (p: (typeof piezas)[number]) => boolean) =>
  piezas.filter(filtro).reduce((s, p) => s + p[k], 0);
const esJs = (p: (typeof piezas)[number]) => p.pieza.endsWith(".js");
const esInicialJs = (p: (typeof piezas)[number]) => esJs(p) && iniciales.has(p.pieza);
console.log(
  `JS que pide index.html: ${kB(suma("tal_cual", esInicialJs))} tal cual · ${kB(suma("gzip", esInicialJs))} gzip · ${kB(suma("brotli", esInicialJs))} brotli` +
    ` (todo el JS: ${kB(suma("tal_cual", esJs))} tal cual, ${kB(suma("brotli", esJs))} brotli)`,
);
const mayor = piezas.filter(esJs)[0];
if (mayor) console.log(`La pieza de JS más grande: ${mayor.pieza}, ${kB(mayor.tal_cual)} tal cual`);

// ── 2. Lo que tarda en verse la pantalla de entrar ───────────────────────────────────────────────────

const { servidor, url } = await servir(carpeta);
const navegador = await chromium.launch({ args: GPU });

async function medir(p: Perfil, frenos: boolean) {
  const corridas: { entrar: number; js: number; archivos: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const contexto = await navegador.newContext({ ...p.contexto, serviceWorkers: "block" });
    const pagina = await contexto.newPage();
    const cdp = await contexto.newCDPSession(pagina);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (frenos) {
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    const pedidas = new Map<string, { url: string; tipo: string }>();
    const js = new Map<string, number>();
    let llegoLaPantalla = false;
    cdp.on("Network.requestWillBeSent", (e) => pedidas.set(e.requestId, { url: e.request.url, tipo: e.type ?? "" }));
    cdp.on("Network.loadingFinished", (e) => {
      const r = pedidas.get(e.requestId);
      if (r && r.tipo === "Script" && !llegoLaPantalla) js.set(r.url, e.encodedDataLength);
    });
    const t0 = Date.now();
    await pagina.goto(url, { waitUntil: "commit", timeout: 120_000 });
    await pagina.getByRole("heading", { name: /¿Quién eres\?|Entrar/ }).waitFor({ timeout: 120_000 });
    const entrar = Date.now() - t0;
    llegoLaPantalla = true;
    const total = [...js.values()].reduce((a, b) => a + b, 0);
    corridas.push({ entrar, js: total, archivos: js.size });
    console.log(`   corrida ${i + 1}: la pantalla de entrar a los ${(entrar / 1000).toFixed(2)} s · JS bajado antes: ${kB(total)} (gzip) en ${js.size} archivo(s)`);
    await contexto.close();
  }
  const mediana = <K extends "entrar" | "js">(k: K) => [...corridas].sort((a, b) => a[k] - b[k])[1]![k];
  console.log(`   MEDIANA: ${(mediana("entrar") / 1000).toFixed(2)} s · ${kB(mediana("js"))} de JS (gzip)`);
}

try {
  console.log("\niPhone 13, 4G lenta y CPU 4×:");
  await medir(perfil("iphone13"), true);
  console.log("\nPC 1280, sin frenos:");
  await medir(perfil("pc-1280"), false);
} finally {
  await navegador.close();
  servidor.close();
}
