/**
 * Los tamaños en que se revisa el CRM (subfase 1.7), portados de los scripts del prototipo: primero la PC de la clínica
 * (1280 × 800, CLAUDE.md del repo), luego los aparatos de Diego con los perfiles de Playwright de su iPad Pro 11 (en
 * horizontal y en vertical) y su iPhone 13. Se corren en Chromium: de los perfiles se toma el tamaño, la densidad, el
 * tacto y el agente, no el motor (el WebKit de Windows no es el Safari del iPad; la prueba final es en sus aparatos).
 */
import { devices, type BrowserContextOptions } from "playwright";

export interface Perfil {
  id: "pc-1280" | "ipad-horizontal" | "ipad-vertical" | "iphone13";
  nombre: string;
  contexto: BrowserContextOptions;
}

/** Lo del perfil de Playwright que sirve en Chromium (sin `defaultBrowserType`) */
function deAparato(nombre: keyof typeof devices): BrowserContextOptions {
  const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices[nombre]!;
  return { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent };
}

export const PERFILES: Perfil[] = [
  { id: "pc-1280", nombre: "PC 1280 × 800", contexto: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } },
  { id: "ipad-horizontal", nombre: "iPad Pro 11 horizontal (1194 × 834)", contexto: deAparato("iPad Pro 11 landscape") },
  { id: "ipad-vertical", nombre: "iPad Pro 11 vertical (834 × 1194)", contexto: deAparato("iPad Pro 11") },
  { id: "iphone13", nombre: "iPhone 13 (390 × 664)", contexto: deAparato("iPhone 13") },
];

export function perfil(id: Perfil["id"]): Perfil {
  const p = PERFILES.find((x) => x.id === id);
  if (!p) throw new Error(`No existe el perfil ${id}`);
  return p;
}

/** `--perfil iphone13,ipad-vertical` en la línea de comandos: solo esos; sin la opción, todos */
export function perfilesPedidos(argv = process.argv): Perfil[] {
  const i = argv.indexOf("--perfil");
  if (i < 0) return PERFILES;
  const ids = (argv[i + 1] ?? "").split(",");
  return PERFILES.filter((p) => ids.includes(p.id));
}

/** La GPU de la PC en Chromium sin ventana (ANGLE sobre D3D11), como en los scripts del prototipo */
export const GPU = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"];
