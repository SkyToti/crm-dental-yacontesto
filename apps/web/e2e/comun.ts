/**
 * Lo que comparten las pruebas de punta a punta (accesos.e2e.ts, de 1.2, y pacientes.e2e.ts, de 1.3): cómo se
 * anota cada comprobación, cómo entra una persona e inscribe su factor como lo haría con la app de su celular, las
 * capturas y las medidas (sin desborde a lo ancho y nada escrito bajo 11 px). Cada prueba corre en su proceso.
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

/** Sin desborde a lo ancho y nada escrito bajo 11 px (DISENO.md §3, regla 10). Si algo se sale, dice qué. */
export async function medidas(pagina: Page, donde: string) {
  const m = await pagina.evaluate(() => {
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
    return { ancho: document.documentElement.scrollWidth, ventana: window.innerWidth, minimo, salen: salen.slice(0, 5) };
  });
  exigir(
    m.ancho <= m.ventana && m.minimo >= 11,
    `${donde}: sin desborde (${m.ancho} de ${m.ventana} px) y letra mínima de ${m.minimo} px`,
    m.salen.length ? `se salen: ${m.salen.join(" · ")}` : "",
  );
}
