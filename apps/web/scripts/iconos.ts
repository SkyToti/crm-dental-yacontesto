/**
 * Los íconos para instalar el CRM (subfase 1.7), sacados del logo aprobado de YaContesto (7/8-oct-2026: el globo con
 * palomita, crema sobre tinta; ventas/rebranding/logo de proyecto). La fuente es public/iconos/logo.svg; de él salen:
 *
 *  - icono-192.png e icono-512.png: el cuadro tal cual (Android, el escritorio);
 *  - icono-mascara-512.png: el globo más chico, dentro del círculo que Android no recorta (80 % del lado);
 *  - apple-touch-icon.png (180): la pantalla de inicio del iPad y del iPhone.
 *
 *   node scripts/iconos.ts        → reescribe los PNG de public/iconos/ (van en el repo)
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const carpeta = new URL("../public/iconos/", import.meta.url);
const svg = readFileSync(new URL("logo.svg", carpeta), "utf8");
const TINTA = "#0E100F";

/** El logo en un cuadro de `lado` px; `escala` < 1 lo achica al centro, sobre la tinta */
async function dibujar(lado: number, escala: number, archivo: string) {
  const p = await navegador.newPage({ viewport: { width: lado, height: lado }, deviceScaleFactor: 1 });
  const imagen = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  await p.setContent(
    `<body style="margin:0;background:${TINTA}"><div style="width:${lado}px;height:${lado}px;display:grid;place-items:center">` +
      `<img src="${imagen}" style="width:${lado * escala}px;height:${lado * escala}px;display:block"></div></body>`,
  );
  await p.locator("img").evaluate((i: HTMLImageElement) => i.decode());
  await p.screenshot({ path: fileURLToPath(new URL(archivo, carpeta)) });
  await p.close();
  console.log(`   ${archivo}: ${lado} × ${lado}${escala < 1 ? `, el logo al ${Math.round(escala * 100)} %` : ""}`);
}

const navegador = await chromium.launch();
try {
  await dibujar(192, 1, "icono-192.png");
  await dibujar(512, 1, "icono-512.png");
  // el globo ocupa ~81 % de su cuadro; al 78 % queda dentro del círculo seguro de Android (80 % del lado)
  await dibujar(512, 0.78, "icono-mascara-512.png");
  await dibujar(180, 1, "apple-touch-icon.png");
} finally {
  await navegador.close();
}
