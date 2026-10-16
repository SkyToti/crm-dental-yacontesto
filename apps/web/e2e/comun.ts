/**
 * Lo que comparten las pruebas de punta a punta: cómo se anota cada comprobación, cómo entra una persona e inscribe su
 * factor como lo haría con la app de su celular, las capturas, las medidas (sin desborde a lo ancho, nada escrito bajo
 * 11 px y sin textos encimados) y cómo se mueve una persona por la agenda (de 1.4; también en el guion del día, 1.7).
 * Cada prueba corre en su proceso. Lo del bot de WhatsApp está en bot.ts.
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

/** Firma con el ratón en un lienzo: un trazo ondulado de izquierda a derecha (el expediente, 1.6) */
export async function firmarEn(p: Page, lienzo: Locator) {
  await lienzo.scrollIntoViewIfNeeded();
  const caja = (await lienzo.boundingBox())!;
  const y = caja.y + caja.height * 0.55;
  await p.mouse.move(caja.x + 24, y);
  await p.mouse.down();
  for (let i = 1; i <= 16; i++) await p.mouse.move(caja.x + 24 + i * 16, y + Math.sin(i * 0.9) * 22, { steps: 2 });
  await p.mouse.up();
}

/** La agenda (1.4) es lo primero que se ve adentro: su título, y lo que pidió a la base ya cargado */
export async function esperarAgenda(pagina: Page) {
  await pagina.getByRole("heading", { name: "Agenda", exact: true }).waitFor();
  await pagina.locator(".agenda-pagina [aria-busy='true']").waitFor({ state: "detached" });
}

/** Abre «Clínica» (F2.1, solo el dueño) en una pestaña; desde F2.2 también la usa e2e:whatsapp */
export async function enClinica(p: Page, pestana: string) {
  const dialogo = p.getByRole("dialog", { name: "Clínica", exact: true });
  if (!(await dialogo.isVisible())) {
    await p.getByRole("button", { name: "Clínica", exact: true }).click();
    await dialogo.waitFor();
  }
  await dialogo.getByRole("tab", { name: pestana, exact: true }).click();
  await dialogo.locator(".conf-panel").waitFor();
  return dialogo;
}
export async function salirDeClinica(p: Page) {
  await p.getByRole("dialog", { name: "Clínica", exact: true }).getByRole("button", { name: "Regresar (Esc)" }).click();
  await p.getByRole("dialog", { name: "Clínica", exact: true }).waitFor({ state: "detached" });
  await esperarAgenda(p);
}

/**
 * Sin desborde a lo ancho, nada escrito bajo 11 px ni en vertical (DISENO.md §3, regla 10) y sin dos textos visibles
 * uno encima del otro. Si algo se sale, dice qué.
 *
 * Los textos encimados se revisan en toda la pantalla desde 1.7 (en 1.6, solo dentro del expediente); `encimados`
 * (un selector) lo limita a un contenedor. La medida de ancho no los ve: así se escaparon dos en 1.6 (la nota al pie
 * en 390 y la lista de «Quién lo abrió»). Lo que corta un contenedor no se ve y no cuenta, salvo que los dos textos
 * se desplacen juntos dentro de él: entonces se comparan donde de verdad quedan. Tampoco cuenta lo que tapa otra capa
 * (la agenda debajo de una pantalla abierta): se cuenta solo si lo que se ve en ese punto es uno de los dos textos. El
 * aviso flotante se encima a propósito y no cuenta.
 *
 * Tampoco se corta nada en el borde de la ventana (1.7): un texto, un campo o un botón que se ve y se sale por un lado
 * sin que haya cómo desplazarse hasta él. La página recorta lo que se sale (`overflow-x: clip` en `.inicio`), así que
 * su ancho no lo ve: así se escapó la bitácora en el teléfono, con los filtros y los renglones cortados a la derecha y
 * «sin desborde» en verde.
 *
 * Y en la PC y la tableta, la fecha de la navegación va en un renglón (la holgura, CRM-H1).
 */
export async function medidas(pagina: Page, donde: string, opciones: { encimados?: string } = {}) {
  const m = await pagina.evaluate((raiz) => {
    let minimo = Infinity;
    const salen: string[] = [];
    const verticales: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const visible = (el as HTMLElement).offsetParent !== null;
      const derecha = el.getBoundingClientRect().right;
      if (visible && derecha > window.innerWidth + 1) salen.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")} hasta ${Math.round(derecha)} px`);
      const texto = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (!texto || !visible || el.closest(".sr-only")) continue;
      const estilo = getComputedStyle(el);
      minimo = Math.min(minimo, parseFloat(estilo.fontSize));
      // nunca en vertical (DISENO.md): ni con writing-mode ni girado un cuarto de vuelta
      if (!el.closest("svg") && (estilo.writingMode.startsWith("vertical") || /rotate\((90|-90|270)/.test(estilo.transform)))
        verticales.push(el.textContent?.trim().slice(0, 30) ?? "");
    }

    // Lo que se corta en el borde de la ventana: textos (por sus renglones) y campos o botones (por su caja) que se ven
    // en parte. En la app nada se desplaza a lo ancho a propósito (lo que se desplaza, se desplaza a lo alto), así que
    // no hay excepción. Y ningún contenedor que se desplaza es más angosto que lo que lleva: con `overflow-y: auto` el
    // navegador también deja desplazar a lo ancho (`visible` se vuelve `auto`), y ahí se escondía la bitácora
    const cortados: string[] = [];
    const corta = (r: { left: number; right: number }) => (r.right > innerWidth + 1 && r.left < innerWidth - 1) || (r.left < -1 && r.right > 1);
    // lo que tapa otra capa no se ve (la ficha de Pacientes debajo del expediente, con su botón «Expediente» proyectado
    // a pantalla completa mientras el expediente está abierto): se mira qué hay encima en el centro de lo que se ve de él
    const tapado = (e: Element) => {
      const r = e.getBoundingClientRect();
      const x = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2;
      const y = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2;
      const arriba = document.elementFromPoint(x, y);
      return !!arriba && !e.contains(arriba) && !arriba.contains(e);
    };
    for (const el of document.querySelectorAll("body *")) {
      if (el.closest("svg, .sr-only, .agenda-aviso") || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const estilo = getComputedStyle(el);
      if (/auto|scroll/.test(`${estilo.overflowX} ${estilo.overflowY}`) && el.scrollWidth > el.clientWidth + 1 && !tapado(el)) {
        // y quién se sale: lo más adentro que pasa de su borde
        const caja = el.getBoundingClientRect();
        const borde = caja.left + el.clientLeft + el.clientWidth;
        const salidos = [...el.querySelectorAll("*")].filter((d) => d.getBoundingClientRect().right > borde + 1 || d.getBoundingClientRect().left < caja.left + el.clientLeft - 1);
        const culpables = salidos.filter((d) => !salidos.some((o) => o !== d && d.contains(o))).slice(0, 2);
        const nombre = (e: Element) => `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join("")}`;
        cortados.push(
          `${nombre(el)} se desplaza a lo ancho (${el.scrollWidth} de ${el.clientWidth} px${culpables.length ? `; se sale ${culpables.map((d) => `${nombre(d)} de ${Math.round(d.getBoundingClientRect().left)} a ${Math.round(d.getBoundingClientRect().right)}`).join(" y ")}, con el borde en ${Math.round(borde)}` : ""})`,
        );
      }
      const control = el.matches("select, input:not([type='hidden']), textarea, button");
      const propios = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (!control && propios.length === 0) continue;
      const cajas = control
        ? [el.getBoundingClientRect()]
        : propios.flatMap((n) => {
            const rango = document.createRange();
            rango.selectNodeContents(n);
            return [...rango.getClientRects()];
          });
      const fuera = cajas.find((r) => r.width > 1 && corta(r));
      if (fuera && !tapado(el))
        cortados.push(`${control ? el.tagName.toLowerCase() : `«${el.textContent?.trim().slice(0, 40)}»`} de ${Math.round(fuera.left)} a ${Math.round(fuera.right)} px`);
    }

    // Los textos encimados: cada texto con sus cajas (una por renglón) y los contenedores que lo cortan, del más cercano
    // al más lejano. Dos textos se comparan cortados por lo que no comparten; lo que comparten y se desplaza los mueve
    // juntos, así que ahí se deja de cortar.
    type Caja = { x1: number; y1: number; x2: number; y2: number };
    const contenedor = document.querySelector(raiz);
    const cortes: { el: Element; caja: Caja; desplaza: boolean }[] = [];
    // la capa de cada texto: la ventana abierta en que vive (una ficha, una pantalla completa) o la página
    const textos: { texto: string; el: Element; capa: Element | null; cajas: Caja[]; cadena: number[]; propios: Set<number> }[] = [];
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
      if (cajas.length) textos.push({ texto, el: padre, capa: padre.closest("[role='dialog']"), cajas, cadena, propios: new Set(cadena) });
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
    // lo que se ve en el centro de lo que se pisan: si es otra cosa (una pantalla encima), ninguno de los dos se ve ahí
    const seVe = (a: Caja, b: Caja, t: Element, u: Element) => {
      const x = (Math.max(a.x1, b.x1) + Math.min(a.x2, b.x2)) / 2;
      const y = (Math.max(a.y1, b.y1) + Math.min(a.y2, b.y2)) / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true; // fuera de la ventana no se puede saber: cuenta
      const arriba = document.elementFromPoint(x, y);
      return !arriba || [t, u].some((e) => e.contains(arriba) || arriba.contains(e));
    };
    const encimados = new Set<string>();
    for (const [i, t] of textos.entries())
      for (const u of textos.slice(i + 1)) {
        // una ventana abierta tapa a propósito lo de abajo: solo se comparan textos de la misma capa
        if (t.capa !== u.capa) continue;
        for (const a of t.cajas)
          for (const b of u.cajas) {
            if (!pisa(a, b)) continue;
            const ca = cortar(a, t.cadena, u.propios);
            const cb = cortar(b, u.cadena, t.propios);
            if (pisa(ca, cb) && seVe(ca, cb, t.el, u.el)) encimados.add(`«${t.texto.slice(0, 48)}» con «${u.texto.slice(0, 48)}»`);
          }
      }
    // La fecha de la navegación va en un renglón en la PC y la tableta (la holgura, CRM-H1): en el iPad vertical, la de la
    // bitácora se partía en «martes 13 de» y «octubre». En el teléfono puede bajar de renglón
    const partidas =
      innerWidth > 640
        ? [...document.querySelectorAll(".agenda-fecha")].flatMap((el) => {
            if (!el.checkVisibility()) return [];
            const rango = document.createRange();
            rango.selectNodeContents(el);
            const renglones = new Set([...rango.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top)));
            return renglones.size > 1 ? [`«${el.textContent?.trim()}» en ${renglones.size} renglones`] : [];
          })
        : [];
    return {
      ancho: document.documentElement.scrollWidth,
      ventana: window.innerWidth,
      minimo,
      salen: salen.slice(0, 5),
      cortados: cortados.slice(0, 5),
      verticales: verticales.slice(0, 5),
      partidas,
      revisados: textos.length,
      encimados: [...encimados].slice(0, 5),
    };
  }, opciones.encimados ?? "body");
  const detalle = [
    m.salen.length ? `se salen: ${m.salen.join(" · ")}` : "",
    m.cortados.length ? `cortados en el borde: ${m.cortados.join(" · ")}` : "",
    m.encimados.length ? `encimados: ${m.encimados.join(" · ")}` : "",
    m.verticales.length ? `en vertical: ${m.verticales.join(" · ")}` : "",
    m.partidas.length ? `fecha partida: ${m.partidas.join(" · ")}` : "",
  ];
  exigir(
    m.ancho <= m.ventana &&
      m.cortados.length === 0 &&
      m.minimo >= 11 &&
      m.encimados.length === 0 &&
      m.verticales.length === 0 &&
      m.partidas.length === 0 &&
      m.revisados !== 0,
    `${donde}: sin desborde (${m.ancho} de ${m.ventana} px) ni nada cortado en el borde, letra mínima de ${m.minimo} px y sin textos encimados (${m.revisados} textos)`,
    detalle.filter(Boolean).join(" · ") || (m.revisados === 0 ? `no encontré textos en ${opciones.encimados ?? "la pantalla"}` : ""),
  );
}

/**
 * El aviso flotante no tapa ningún botón, enlace ni campo que se vea (la holgura, CRM-H1). La revisión de 1.7 lo vio en
 * 1280 × 800: tapaba a medias «Agendar cita» después del alta y «Cerrar la nota…» después de guardar el borrador; Diego
 * decidió que va abajo a la derecha (las acciones de la app van a la izquierda). Se llama con el aviso a la vista. Lo
 * que tapa otra capa (la agenda debajo de una pantalla abierta) no cuenta: se esconde el aviso un instante y se mira qué
 * se ve en el centro de lo que se pisan.
 */
export async function avisoSinTapar(pagina: Page, donde: string) {
  // Como las capturas: cuando ya terminó lo que se mueve. Sin esperar, la ficha todavía crecía desde su renglón y sus
  // botones no estaban en su lugar: la primera versión de esta medida dio verde con «Agendar cita» tapado
  await pagina.waitForTimeout(700);
  const tapa = await pagina.evaluate(() => {
    const aviso = document.querySelector<HTMLElement>(".agenda-aviso");
    if (!aviso) return null;
    const a = aviso.getBoundingClientRect();
    const controles = [...document.querySelectorAll("button, a[href], input:not([type='hidden']), select, textarea, [role='button'], [role='tab']")].filter(
      (el) => !aviso.contains(el) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    );
    const visibilidad = aviso.style.visibility;
    aviso.style.visibility = "hidden";
    try {
      return controles.flatMap((el) => {
        const r = el.getBoundingClientRect();
        const x1 = Math.max(a.left, r.left);
        const x2 = Math.min(a.right, r.right);
        const y1 = Math.max(a.top, r.top);
        const y2 = Math.min(a.bottom, r.bottom);
        if (x2 - x1 <= 1 || y2 - y1 <= 1) return [];
        const arriba = document.elementFromPoint((x1 + x2) / 2, (y1 + y2) / 2);
        if (!arriba || !(el === arriba || el.contains(arriba))) return [];
        const nombre = el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 40) || el.tagName.toLowerCase();
        return [`«${nombre}» (${Math.round(x2 - x1)} × ${Math.round(y2 - y1)} px)`];
      });
    } finally {
      aviso.style.visibility = visibilidad;
    }
  });
  exigir(
    tapa !== null && tapa.length === 0,
    `${donde}: el aviso no tapa ningún botón ni campo`,
    tapa === null ? "no hay ningún aviso a la vista" : `tapa ${tapa.slice(0, 4).join(" · ")}`,
  );
}

/** Elige la opción de un campo cuyo texto empieza así («Limpieza · 45 min»): desde F2.1, el servicio sigue con su precio */
export async function elegirPorInicio(campo: Locator, inicio: string) {
  const valor = await campo
    .locator("option")
    .evaluateAll((os, i) => (os as HTMLOptionElement[]).find((o) => (o.textContent ?? "").startsWith(i))?.value ?? null, inicio);
  if (valor === null) throw new Error(`no hay ninguna opción que empiece con «${inicio}»`);
  await campo.selectOption(valor);
}

// ── La agenda en pantalla ────────────────────────────────────────────────────────────────────────────
// (de agenda.e2e.ts, 1.4; también los usan asistente.e2e.ts, whatsapp.e2e.ts y el guion del día, 1.7)

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** El título del Mes («noviembre de 2026») de un mes contado como año × 12 + (mes − 1) */
const tituloDelMes = (n: number) => `${MESES[n % 12]} de ${Math.floor(n / 12)}`;

/**
 * Al Mes de esa fecha y a su celda, sin adivinar (F2.1): lee el mes que se ve en el título, pasa justo los meses que faltan
 * esperando el título de cada uno, y espera la celda. Antes contaba celdas y avanzaba si no veía el día: al cambiar de mes,
 * `useCitas` vacía las citas para leer las del mes nuevo y la agenda pasa un instante por «Cargando la agenda…»; si contaba
 * justo ahí, seguía de largo hasta enero o febrero (3 de 4 corridas de e2e:clinica y, en la cadena de F2.1, e2e:agenda).
 * El locator que devuelve se vuelve a buscar en cada uso, y un clic espera a que la celda llegue y se quede quieta.
 */
export async function alMesDe(p: Page, fecha: string) {
  await p.getByRole("tab", { name: "Mes" }).click();
  const titulo = p.locator(".agenda-navega .agenda-fecha");
  const forma = /^\s*([a-z]+) de (\d{4})\s*$/;
  await titulo.filter({ hasText: forma }).waitFor();
  const [, mes = "", ano = ""] = forma.exec((await titulo.textContent()) ?? "") ?? [];
  if (!MESES.includes(mes)) throw new Error(`alMesDe: no entendí el título del Mes («${mes} de ${ano}»)`);
  const meta = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1;
  let n = Number(ano) * 12 + MESES.indexOf(mes);
  while (n !== meta) {
    const adelante = meta > n;
    await p.getByRole("button", { name: adelante ? "Siguiente" : "Anterior" }).click();
    n += adelante ? 1 : -1;
    await titulo.filter({ hasText: tituloDelMes(n) }).waitFor();
  }
  const celda = p.locator(`.agenda-mes-celda[data-fecha="${fecha}"]:not([data-fuera])`);
  await celda.waitFor();
  return celda;
}

/** Del Mes al día que se pide, con su rejilla (o la lista del teléfono) */
export async function irAlDia(p: Page, fecha: string) {
  await (await alMesDe(p, fecha)).click();
  await p.locator(".agenda-dia .agenda-lienzo, .agenda-dia .agenda-lista").first().waitFor();
}

/** La x de un minuto del día, con las etiquetas de las horas (cada una centrada en su hora) */
export async function xDe(p: Page, minuto: number): Promise<number> {
  const horas = await p.locator(".agenda-hora").evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      const [h] = (e.textContent ?? "0").split(":");
      return { min: Number(h) * 60, x: r.x + r.width / 2 };
    }),
  );
  const pxPorMin = (horas[1]!.x - horas[0]!.x) / 60;
  return horas[0]!.x + (minuto - horas[0]!.min) * pxPorMin;
}

export const carril = (p: Page, sillon: string | null) => p.locator(`.agenda-carril[data-carril="${sillon ?? "sin"}"]`);
export const bloque = (p: Page, id: string) => p.locator(`.agenda-cita[data-cita="${id}"]`);

/** Un clic en el hueco de un sillón a un minuto (arriba del carril, donde no hay citas) */
export async function clicEnHueco(p: Page, sillon: string, minuto: number) {
  // si se acaba de cerrar una ficha, su velo se desvanece 0.25 s y se traga el clic
  await p.locator(".agenda-velo").waitFor({ state: "detached" });
  const caja = (await carril(p, sillon).boundingBox())!;
  await p.mouse.click((await xDe(p, minuto)) + 4, caja.y + 18);
}

/** Espera a que un elemento deje de moverse (la ficha regresa a su bloque en 0.55 s): dos lecturas iguales seguidas */
export async function quieto(p: Page, selector: string) {
  await p.locator(".agenda-velo").waitFor({ state: "detached" });
  let antes = "";
  for (let i = 0; i < 30; i++) {
    const caja = await p.locator(selector).boundingBox();
    const ahora = caja ? `${Math.round(caja.x)},${Math.round(caja.y)},${Math.round(caja.width)}` : "";
    if (ahora && ahora === antes) return;
    antes = ahora;
    await p.waitForTimeout(120);
  }
}

/** Abre la ficha de una cita y toca uno de sus botones */
export async function enLaFicha(p: Page, id: string, boton: string) {
  await quieto(p, `.agenda-cita[data-cita="${id}"]`);
  await bloque(p, id).click();
  const ficha = p.locator(`.agenda-ficha[data-ficha="${id}"]`);
  await ficha.waitFor();
  await ficha.getByRole("button", { name: boton, exact: true }).click();
}
