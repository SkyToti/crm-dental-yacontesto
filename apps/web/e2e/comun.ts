/**
 * Lo que comparten las pruebas de punta a punta (accesos.e2e.ts, de 1.2, y pacientes.e2e.ts, de 1.3): cómo se
 * anota cada comprobación, cómo entra una persona e inscribe su factor como lo haría con la app de su celular, las
 * capturas y las medidas (sin desborde a lo ancho, nada escrito bajo 11 px y, si se pide, sin textos encimados). Cada
 * prueba corre en su proceso.
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import type { Locator, Page } from "playwright";
import type { Database } from "@crm/db/tipos";
import { pasoDe, totp } from "@crm/dominio/totp";

// ── Las comprobaciones ───────────────────────────────────────────────────────────────────────────────

export const fallas: string[] = [];
export const bien = (texto: string) => console.log(`   ✓ ${texto}`);
export function exigir(condicion: boolean, texto: string, detalle = "") {
  if (condicion) bien(texto);
  else {
    console.log(`   ✗ ${texto}${detalle ? ` — ${detalle}` : ""}`);
    fallas.push(texto);
  }
}

/** El cliente de la API con la llave publicable, como la app, pero sin guardar la sesión */
export const clienteDeLaApi = (url: string, publicable: string) =>
  createClient<Database>(url, publicable, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
export type ClienteApi = ReturnType<typeof clienteDeLaApi>;

/** Los códigos de un mismo paso de 30 s no se reusan: si ya se usó el de ahora, se espera al siguiente */
const pasoUsado: Record<string, number> = {};
export async function codigoDe(clave: string, quien: string): Promise<string> {
  while (pasoUsado[quien] === pasoDe()) await new Promise((r) => setTimeout(r, 1000));
  pasoUsado[quien] = pasoDe();
  return totp(clave);
}

// ── Las capturas ─────────────────────────────────────────────────────────────────────────────────────

export type Captura = (pagina: Page, nombre: string, opciones?: { mask?: Locator[] }) => Promise<void>;

/**
 * Las capturas de una prueba, en su carpeta (capturas/1.2/, capturas/1.3/). Cada una cuando ya terminó lo que se
 * mueve: el crecimiento de Motion (0.55 s) y los fundidos de CSS. Si la prueba truena con una página abierta, se
 * guarda lo que mostraba esa página: su texto y una captura.
 */
export function capturas(carpeta: URL) {
  mkdirSync(carpeta, { recursive: true });
  let ultimaPagina: Page | null = null;
  const captura: Captura = async (pagina, nombre, opciones = {}) => {
    await pagina.waitForTimeout(700);
    await pagina.screenshot({ path: fileURLToPath(new URL(nombre, carpeta)), animations: "disabled", ...opciones });
  };
  return {
    captura,
    /** la página que se está probando: si algo truena, es la que se guarda */
    seguir: (pagina: Page) => {
      ultimaPagina = pagina;
    },
    async dejarConstancia() {
      if (!ultimaPagina || ultimaPagina.isClosed()) return;
      const texto = await ultimaPagina.locator("body").innerText().catch(() => "(sin texto)");
      console.error(`\nLo que mostraba la pantalla:\n${texto.slice(0, 1200)}`);
      await captura(ultimaPagina, "falla.png").catch(() => undefined);
    },
  };
}

// ── En pantalla ──────────────────────────────────────────────────────────────────────────────────────

export async function entrar(pagina: Page, correo: string, contrasena: string) {
  await pagina.getByRole("heading", { name: /¿Quién eres\?|Entrar/ }).waitFor();
  if (await pagina.getByRole("button", { name: /Otra persona/ }).isVisible()) await pagina.getByRole("button", { name: /Otra persona/ }).click();
  await pagina.getByLabel("Correo").fill(correo);
  await pagina.getByLabel("Contraseña").fill(contrasena);
  await pagina.getByRole("button", { name: "Entrar", exact: true }).click();
}

/** Inscribe el factor como lo haría una persona con la app de su celular; devuelve la clave */
export async function inscribir(pagina: Page, quien: string, captura: Captura): Promise<string> {
  await pagina.getByRole("heading", { name: "Tu código de acceso" }).waitFor();
  const clave = (await pagina.locator(".factor-clave-texto").getAttribute("data-clave")) ?? "";
  await captura(pagina, `${quien}-1-inscribir.png`, { mask: [pagina.locator(".factor")] });
  await pagina.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(clave, quien));
  await pagina.getByRole("button", { name: "Listo, ya lo tengo" }).click();
  return clave;
}

/** La agenda (1.4) es lo primero que se ve adentro: su título, y lo que pidió a la base ya cargado */
export async function esperarAgenda(pagina: Page) {
  await pagina.getByRole("heading", { name: "Agenda", exact: true }).waitFor();
  await pagina.locator(".agenda-pagina [aria-busy='true']").waitFor({ state: "detached" });
}

/**
 * Sin desborde a lo ancho y nada escrito bajo 11 px (DISENO.md §3, regla 10). Si algo se sale, dice qué.
 *
 * Con `encimados` (un selector), revisa además que dentro de él no haya dos textos visibles uno encima del otro. La
 * medida de ancho no lo ve: así se escaparon dos en 1.6 (la nota al pie en 390 y la lista de «Quién lo abrió»). Lo que
 * corta un contenedor no se ve y no cuenta, salvo que los dos textos se desplacen juntos dentro de él: entonces se
 * comparan donde de verdad quedan. El aviso flotante se encima a propósito y tampoco cuenta.
 */
export async function medidas(pagina: Page, donde: string, opciones: { encimados?: string } = {}) {
  const m = await pagina.evaluate((raiz) => {
    let minimo = Infinity;
    const salen: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const visible = (el as HTMLElement).offsetParent !== null;
      const derecha = el.getBoundingClientRect().right;
      if (visible && derecha > window.innerWidth + 1) salen.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")} hasta ${Math.round(derecha)} px`);
      const texto = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (!texto || !visible || el.closest(".sr-only")) continue;
      minimo = Math.min(minimo, parseFloat(getComputedStyle(el).fontSize));
    }

    // Los textos encimados: cada texto con sus cajas (una por renglón) y los contenedores que lo cortan, del más cercano
    // al más lejano. Dos textos se comparan cortados por lo que no comparten; lo que comparten y se desplaza los mueve
    // juntos, así que ahí se deja de cortar.
    type Caja = { x1: number; y1: number; x2: number; y2: number };
    const contenedor = raiz ? document.querySelector(raiz) : null;
    const cortes: { el: Element; caja: Caja; desplaza: boolean }[] = [];
    const textos: { texto: string; cajas: Caja[]; cadena: number[]; propios: Set<number> }[] = [];
    const recorrido = contenedor ? document.createTreeWalker(contenedor, NodeFilter.SHOW_TEXT) : null;
    for (let n = recorrido?.nextNode(); n; n = recorrido!.nextNode()) {
      const texto = n.textContent?.trim();
      const padre = n.parentElement;
      if (!texto || !padre || padre.closest("svg, select, textarea, .sr-only, .agenda-aviso")) continue;
      if (!padre.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const cadena: number[] = [];
      for (let a: Element | null = padre; a && a !== document.documentElement; a = a.parentElement) {
        const e = getComputedStyle(a);
        if (e.overflowX === "visible" && e.overflowY === "visible") continue;
        let i = cortes.findIndex((c) => c.el === a);
        if (i < 0) {
          const r = a.getBoundingClientRect();
          const desplaza = [e.overflowX, e.overflowY].some((o) => o === "auto" || o === "scroll");
          i = cortes.push({ el: a, caja: { x1: r.left, y1: r.top, x2: r.right, y2: r.bottom }, desplaza }) - 1;
        }
        cadena.push(i);
      }
      const rango = document.createRange();
      rango.selectNodeContents(n);
      const cajas = [...rango.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map((r) => ({ x1: r.left, y1: r.top, x2: r.right, y2: r.bottom }));
      if (cajas.length) textos.push({ texto, cajas, cadena, propios: new Set(cadena) });
    }
    const cortar = (c: Caja, cadena: number[], delOtro: Set<number>) => {
      for (const i of cadena) {
        const corte = cortes[i];
        if (!corte || (delOtro.has(i) && corte.desplaza)) break;
        const k = corte.caja;
        c = { x1: Math.max(c.x1, k.x1), y1: Math.max(c.y1, k.y1), x2: Math.min(c.x2, k.x2), y2: Math.min(c.y2, k.y2) };
      }
      return c;
    };
    // encimados: al menos 4 px a lo ancho y un 30 % del alto del más bajo (dos renglones apretados no cuentan)
    const pisa = (a: Caja, b: Caja) =>
      Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) >= 4 && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) >= 0.3 * Math.min(a.y2 - a.y1, b.y2 - b.y1);
    const encimados = new Set<string>();
    for (const [i, t] of textos.entries())
      for (const u of textos.slice(i + 1))
        for (const a of t.cajas)
          for (const b of u.cajas)
            if (pisa(a, b) && pisa(cortar(a, t.cadena, u.propios), cortar(b, u.cadena, t.propios)))
              encimados.add(`«${t.texto.slice(0, 48)}» con «${u.texto.slice(0, 48)}»`);
    return {
      ancho: document.documentElement.scrollWidth,
      ventana: window.innerWidth,
      minimo,
      salen: salen.slice(0, 5),
      revisados: raiz ? textos.length : null,
      encimados: [...encimados].slice(0, 5),
    };
  }, opciones.encimados ?? null);
  const detalle = [m.salen.length ? `se salen: ${m.salen.join(" · ")}` : "", m.encimados.length ? `encimados: ${m.encimados.join(" · ")}` : ""];
  exigir(
    m.ancho <= m.ventana && m.minimo >= 11 && m.encimados.length === 0 && m.revisados !== 0,
    `${donde}: sin desborde (${m.ancho} de ${m.ventana} px) y letra mínima de ${m.minimo} px` +
      (m.revisados === null ? "" : `, sin textos encimados (${m.revisados} textos)`),
    detalle.filter(Boolean).join(" · ") || (m.revisados === 0 ? `no encontré textos en ${opciones.encimados}` : ""),
  );
}
