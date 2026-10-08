/**
 * La prueba de punta a punta de la subfase 1.2, contra el proyecto de la nube (CRM-DENTAL, datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e
 *
 * 1. Sin el segundo factor (aal1), la API da 0 filas en las 12 tablas, para cada puesto, y las funciones de
 *    Vercel dicen que no.
 * 2. En pantalla, con Playwright (Chromium, como una PC de la clínica): la dueña entra e inscribe su factor,
 *    elige sucursal, ve las dos y «Personal», y da de alta a una recepcionista. La recepcionista entra con la
 *    contraseña temporal, inscribe su factor, elige la suya y ve solo su sucursal, sin «Personal». Recepción
 *    de Norte entra, ve solo Norte, y la sesión se cierra sola a los 5 minutos sin uso (reloj de Playwright).
 * 3. Con el segundo factor (aal2), cada puesto ve por la API justo lo suyo, contado contra la llave secreta.
 * 4. El build de producción no lleva el valor de la llave secreta.
 *
 * No va dentro de `pnpm check`: necesita la nube y la llave secreta de .env.local. Cada corrida prepara los
 * usuarios de ejemplo (contraseñas nuevas, sin factor) y al final borra a la recepcionista que dio de alta.
 * Las contraseñas y las claves de los factores quedan en CRM-DENTAL/.pruebas/usuarios.json, que git ignora.
 */
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { build, createServer } from "vite";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { guardarCredenciales, prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import type { Database } from "@crm/db/tipos";
import { pasoDe, totp } from "./totp.ts";

const TABLAS = [
  "empresas", "sucursales", "miembros", "miembro_sucursales", "doctores", "servicios",
  "sillones", "horarios_doctor", "pacientes", "citas", "bitacora", "consultas",
] as const;
type Tabla = (typeof TABLAS)[number];
type Conteos = Record<Tabla, number>;

const CAPTURAS = new URL("../../../capturas/1.2/", import.meta.url);
const fallas: string[] = [];
/** La última página abierta: si la prueba truena, se guarda lo que mostraba */
let ultimaPagina: Page | null = null;
const bien = (texto: string) => console.log(`   ✓ ${texto}`);
function exigir(condicion: boolean, texto: string, detalle = "") {
  if (condicion) bien(texto);
  else {
    console.log(`   ✗ ${texto}${detalle ? ` — ${detalle}` : ""}`);
    fallas.push(texto);
  }
}

const n = nube(); // carga .env.local
const URL_SUPABASE = n.url;
const PUBLICABLE = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const nuevoCliente = () =>
  createClient<Database>(URL_SUPABASE, PUBLICABLE, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
type ClienteApi = ReturnType<typeof nuevoCliente>;

async function contarTodo(cliente: ClienteApi): Promise<Conteos> {
  const conteos = {} as Conteos;
  for (const t of TABLAS) {
    const { count, error } = await cliente.from(t).select("*", { count: "exact", head: true });
    conteos[t] = error ? -1 : (count ?? -1);
  }
  return conteos;
}

/** Los códigos de un mismo paso de 30 s no se reusan: si ya se usó el de ahora, se espera al siguiente */
const pasoUsado: Record<string, number> = {};
async function codigoDe(clave: string, quien: string): Promise<string> {
  while (pasoUsado[quien] === pasoDe()) await new Promise((r) => setTimeout(r, 1000));
  pasoUsado[quien] = pasoDe();
  return totp(clave);
}

/** Una captura cuando ya terminó lo que se mueve: el crecimiento de Motion (0.55 s) y los fundidos de CSS */
async function captura(pagina: Page, nombre: string, opciones: { mask?: Locator[] } = {}) {
  await pagina.waitForTimeout(700);
  await pagina.screenshot({ path: fileURLToPath(new URL(nombre, CAPTURAS)), animations: "disabled", ...opciones });
}

// ── En pantalla ──────────────────────────────────────────────────────────────────────────────────────

async function entrar(pagina: Page, correo: string, contrasena: string) {
  await pagina.getByRole("heading", { name: /¿Quién eres\?|Entrar/ }).waitFor();
  if (await pagina.getByRole("button", { name: /Otra persona/ }).isVisible()) await pagina.getByRole("button", { name: /Otra persona/ }).click();
  await pagina.getByLabel("Correo").fill(correo);
  await pagina.getByLabel("Contraseña").fill(contrasena);
  await pagina.getByRole("button", { name: "Entrar", exact: true }).click();
}

/** Inscribe el factor como lo haría una persona con la app de su celular; devuelve la clave */
async function inscribir(pagina: Page, quien: string): Promise<string> {
  await pagina.getByRole("heading", { name: "Tu código de acceso" }).waitFor();
  const clave = (await pagina.locator(".factor-clave-texto").getAttribute("data-clave")) ?? "";
  await captura(pagina, `${quien}-1-inscribir.png`, { mask: [pagina.locator(".factor")] });
  await pagina.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(clave, quien));
  await pagina.getByRole("button", { name: "Listo, ya lo tengo" }).click();
  return clave;
}

/** Sin desborde a lo ancho y nada escrito bajo 11 px (DISENO.md §3, regla 10) */
async function medidas(pagina: Page, donde: string) {
  const m = await pagina.evaluate(() => {
    let minimo = Infinity;
    for (const el of document.querySelectorAll("body *")) {
      const texto = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (!texto || (el as HTMLElement).offsetParent === null || el.closest(".sr-only")) continue;
      minimo = Math.min(minimo, parseFloat(getComputedStyle(el).fontSize));
    }
    return { ancho: document.documentElement.scrollWidth, ventana: window.innerWidth, minimo };
  });
  exigir(m.ancho <= m.ventana && m.minimo >= 11, `${donde}: sin desborde (${m.ancho} de ${m.ventana} px) y letra mínima de ${m.minimo} px`);
}

async function main() {
  mkdirSync(CAPTURAS, { recursive: true });
  console.log("0. Preparando los 5 usuarios de ejemplo (contraseñas nuevas, sin factor)…");
  // Si una corrida anterior tronó a la mitad, su recepcionista de prueba se quedó: fuera
  for (const u of await n.auth.usuarios()) if (u.email?.startsWith("recepcion.nueva.")) await n.auth.borrar(u.id);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  const claves: Record<string, string> = {};
  /** La recepcionista que da de alta la dueña en la prueba: se revisa con las demás y al final se borra */
  let nueva: Credencial | null = null;

  // Lo que la llave secreta ve de la empresa de ejemplo: contra esto se cuadra lo de cada puesto
  const sucursales = await n.leer<{ id: string; nombre: string }>("sucursales", `select=id,nombre&empresa_id=eq.${EMPRESA_EJEMPLO}`);
  const idDe = (nombre: string) => sucursales.find((s) => s.nombre === nombre)!.id;

  // ── 1. Sin el segundo factor ──
  console.log("\n1. Con solo la contraseña (aal1), la API da 0 filas en las 12 tablas:");
  const tokensAal1: Record<string, string> = {};
  for (const c of credenciales) {
    const cliente = nuevoCliente();
    const { data, error } = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
    if (error || !data.session) {
      exigir(false, `${c.clave} entra con su contraseña`, error?.message);
      continue;
    }
    tokensAal1[c.clave] = data.session.access_token;
    const conteos = await contarTodo(cliente);
    const conFilas = TABLAS.filter((t) => conteos[t] !== 0);
    exigir(conFilas.length === 0, `${c.nombre} (${c.puesto}), aal1: 0 filas en las 12`, conFilas.map((t) => `${t}=${conteos[t]}`).join(" "));
  }

  // El servidor de desarrollo, con las funciones de Vercel adentro (el mismo código que irá a Vercel)
  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5197 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5197/";
  let navegador: Browser | null = null;
  try {
    const llamar = (ruta: string, token?: string) =>
      fetch(new URL(ruta, base), {
        method: "POST",
        headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
        body: "{}",
      }).then((r) => r.status);
    exigir((await llamar("api/personal")) === 401, "las funciones sin sesión: 401");
    exigir((await llamar("api/personal", tokensAal1.duena)) === 403, "el alta con el token aal1 de la dueña: 403");
    exigir((await llamar("api/contrasena", tokensAal1.norte)) === 403, "cambiar contraseña con aal1: 403");

    // ── 2. En pantalla ──
    navegador = await chromium.launch();
    console.log(`\n2. En pantalla (${base}), como en la PC de la clínica (1280 × 800):`);
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: "America/Mexico_City" });
    const pagina = await contexto.newPage();
    ultimaPagina = pagina;
    const erroresDeConsola: string[] = [];
    pagina.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await pagina.goto(base);
    await captura(pagina, "0-entrar.png");

    await entrar(pagina, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pagina, "duena");
    bien("la dueña entró e inscribió su factor");
    await pagina.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await captura(pagina, "duena-2-donde.png");
    const opciones = await pagina.locator(".donde .reciente-nombre").allTextContents();
    exigir(opciones.join(",") === "Centro,Norte", "la dueña elige entre sus dos sucursales", opciones.join(","));
    await pagina.getByRole("button", { name: /^Centro/ }).click();
    await pagina.getByRole("heading", { name: "Hoy" }).waitFor();
    await pagina.locator(".hoy[aria-busy='false']").waitFor();
    exigir(await pagina.getByRole("button", { name: "Personal" }).isVisible(), "la dueña ve «Personal»");
    await medidas(pagina, "Hoy de la dueña en 1280");
    await captura(pagina, "duena-3-hoy.png");

    // El alta de una recepcionista para Centro
    await pagina.getByRole("button", { name: "Personal" }).click();
    await pagina.getByRole("dialog", { name: "Personal" }).waitFor();
    await pagina.locator(".equipo[aria-busy='false']").waitFor();
    exigir((await pagina.locator(".persona").count()) === 5, "en «Personal» ve a su equipo de 5");
    await medidas(pagina, "Personal en 1280");
    await captura(pagina, "duena-4-personal.png");
    const alta = { correo: `recepcion.nueva.${Date.now()}@ejemplo.test`, nombre: "Recepción Nueva (ficticia)" };
    await pagina.getByLabel("Nombre").fill(alta.nombre);
    await pagina.getByLabel("Correo con el que entrará").fill(alta.correo);
    await pagina.getByRole("checkbox", { name: "Centro" }).check();
    await pagina.getByRole("button", { name: "Dar de alta", exact: true }).click();
    await pagina.getByRole("heading", { name: /ya puede entrar/ }).waitFor();
    const temporal = (await pagina.locator(".entregar-temporal").getAttribute("data-temporal")) ?? "";
    exigir(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(temporal), "el alta muestra una vez la contraseña temporal");
    await pagina.locator(".equipo[aria-busy='false']").waitFor();
    await pagina.waitForFunction(() => document.querySelectorAll(".persona").length === 6);
    bien("y la recepcionista nueva ya aparece en su equipo");
    await pagina.getByRole("button", { name: "Regresar (Esc)" }).click();

    // Cambiar de usuario: la recepcionista nueva entra con la temporal
    await pagina.getByRole("button", { name: "Cambiar de usuario" }).click();
    await pagina.getByRole("heading", { name: "¿Quién eres?" }).waitFor();
    exigir(await pagina.getByRole("button", { name: /^Dueña Ejemplo \(ficticia\) duena@/ }).isVisible(), "«Cambiar de usuario» recuerda a la dueña en esta computadora");
    await captura(pagina, "1-quien-eres.png");
    await entrar(pagina, alta.correo, temporal);
    claves.nueva = await inscribir(pagina, "nueva");
    await pagina.getByRole("heading", { name: "Elige tu contraseña" }).waitFor();
    bien("con la temporal, después del código le pide elegir la suya");
    await captura(pagina, "nueva-2-contrasena.png");
    const propia = `frase de prueba ${Date.now()}`;
    await pagina.getByLabel("Tu contraseña nueva").fill(propia);
    await pagina.getByLabel("Escríbela otra vez").fill(propia);
    await pagina.getByRole("button", { name: "Guardar y entrar" }).click();
    // Supabase cierra la sesión al cambiar la contraseña: la app entra con la nueva y pide el código una vez más
    await pagina.getByRole("heading", { name: "Tu código" }).waitFor();
    const unaVezMas = (await pagina.locator(".acceso-que").first().textContent()) ?? "";
    exigir(/una vez más/.test(unaVezMas), "con su contraseña nueva ya puesta, solo le pide el código una vez más", unaVezMas);
    await pagina.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(claves.nueva, "nueva"));
    await pagina.getByRole("button", { name: "Entrar", exact: true }).click();
    await pagina.getByRole("heading", { name: "Hoy" }).waitFor();
    await pagina.locator(".hoy[aria-busy='false']").waitFor();
    exigir((await pagina.locator(".inicio-clinica").textContent())?.includes("Centro") === true, "la recepcionista nueva entra directo a Centro, su única sucursal");
    exigir(!(await pagina.getByRole("button", { name: "Personal" }).isVisible()), "y no ve «Personal»");
    await captura(pagina, "nueva-3-hoy.png");
    const cuentaNueva = (await n.auth.usuarios()).find((u) => u.email === alta.correo);
    exigir(cuentaNueva?.app_metadata?.contrasena_temporal === false, "Supabase ya no la tiene marcada con contraseña temporal");
    if (cuentaNueva) {
      nueva = { clave: "nueva", correo: alta.correo, contrasena: propia, usuario_id: cuentaNueva.id, puesto: "recepcion", nombre: alta.nombre, sucursales: ["Centro"] };
    }

    // Recepción de Norte, con el reloj de Playwright, para el cierre por falta de uso. En la tableta (iPad Pro 11).
    console.log("\n   Recepción de Norte, en la tableta (1194 × 834), y el cierre por falta de uso:");
    const tableta = await navegador.newContext({ viewport: { width: 1194, height: 834 }, locale: "es-MX", timezoneId: "America/Mexico_City" });
    const pNorte = await tableta.newPage();
    ultimaPagina = pNorte;
    await pNorte.clock.install();
    await pNorte.goto(base);
    await entrar(pNorte, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pNorte, "norte");
    await pNorte.getByRole("heading", { name: "Hoy" }).waitFor();
    await pNorte.locator(".hoy[aria-busy='false']").waitFor();
    exigir((await pNorte.locator(".inicio-clinica").textContent())?.includes("Norte") === true, "recepción de Norte entra directo a Norte");
    exigir(!(await pNorte.getByRole("button", { name: "Personal" }).isVisible()), "y no ve «Personal»");
    await medidas(pNorte, "Hoy de recepción en 1194");
    await captura(pNorte, "norte-hoy-tableta.png");
    await pNorte.clock.fastForward("04:35");
    exigir(await pNorte.locator(".aviso-sin-uso").isVisible(), "a los 4:35 sin uso avisa que se va a cerrar");
    await pNorte.clock.fastForward("00:30");
    await pNorte.getByRole("heading", { name: "¿Quién eres?" }).waitFor({ timeout: 10_000 });
    const motivo = await pNorte.locator(".acceso-que").first().textContent();
    exigir(/5 minutos sin uso/.test(motivo ?? ""), "a los 5 minutos se cierra sola y dice por qué", motivo ?? "");
    const quedo = await pNorte.evaluate(() => localStorage.getItem("crm-sesion"));
    exigir(quedo === null, "y en el navegador no queda la sesión guardada");

    // En el teléfono también se puede entrar: la misma columna
    const telefono = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-MX", isMobile: true, hasTouch: true });
    const pTel = await telefono.newPage();
    await pTel.goto(base);
    await pTel.getByRole("heading", { name: /¿Quién eres\?|Entrar/ }).waitFor();
    await medidas(pTel, "Entrar en 390");
    await captura(pTel, "entrar-telefono.png");
    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en la página", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
  }

  // ── 3. Con el segundo factor, cada quien lo suyo ──
  console.log("\n3. Con el segundo factor (aal2), cada puesto ve por la API justo lo suyo:");
  const total = async (tabla: Tabla, filtro = "") =>
    n.contar(tabla, tabla === "empresas" ? `id=eq.${EMPRESA_EJEMPLO}` : `empresa_id=eq.${EMPRESA_EJEMPLO}${filtro}`);
  const enSucursales = async (tabla: Tabla, nombres: string[] | "todas") =>
    total(tabla, nombres === "todas" ? "" : `&sucursal_id=in.(${nombres.map(idDe).join(",")})`);

  for (const c of nueva ? [...credenciales, nueva] : credenciales) {
    const cliente = nuevoCliente();
    const { error } = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
    if (error) {
      exigir(false, `${c.clave} entra`, error.message);
      continue;
    }
    if (!claves[c.clave]) {
      const { data, error: e } = await cliente.auth.mfa.enroll({ factorType: "totp", issuer: "CRM YaContesto", friendlyName: "Prueba de punta a punta" });
      if (e || !data) {
        exigir(false, `${c.clave} inscribe su factor por la API`, e?.message);
        continue;
      }
      claves[c.clave] = data.totp.secret;
      const v = await cliente.auth.mfa.challengeAndVerify({ factorId: data.id, code: await codigoDe(data.totp.secret, c.clave) });
      if (v.error) exigir(false, `${c.clave} verifica su factor`, v.error.message);
    } else {
      const { data: factores } = await cliente.auth.mfa.listFactors();
      const factor = factores?.totp[0];
      const v = await cliente.auth.mfa.challengeAndVerify({ factorId: factor?.id ?? "", code: await codigoDe(claves[c.clave]!, c.clave) });
      if (v.error) exigir(false, `${c.clave} escribe su código`, v.error.message);
    }
    const vio = await contarTodo(cliente);
    const suyas = c.puesto === "dueno" ? "todas" : c.sucursales;
    const esperado: Conteos = {
      empresas: 1,
      sucursales: sucursales.length,
      miembros: c.puesto === "dueno" ? await total("miembros") : 1,
      miembro_sucursales: c.puesto === "dueno" ? await total("miembro_sucursales") : c.sucursales.length,
      doctores: await total("doctores"),
      servicios: await total("servicios"),
      sillones: await enSucursales("sillones", suyas),
      horarios_doctor: await enSucursales("horarios_doctor", suyas),
      pacientes: c.puesto === "asistente" ? 0 : await total("pacientes"),
      citas: await enSucursales("citas", suyas),
      bitacora: c.puesto === "dueno" ? await total("bitacora") : 0,
      consultas: c.puesto === "dueno" ? await total("consultas") : 0,
    };
    const distintas = TABLAS.filter((t) => vio[t] !== esperado[t]);
    exigir(
      distintas.length === 0,
      `${c.nombre}: citas ${vio.citas}, pacientes ${vio.pacientes}, sillones ${vio.sillones}, miembros ${vio.miembros}, bitácora ${vio.bitacora}`,
      distintas.map((t) => `${t}: vio ${vio[t]}, debía ${esperado[t]}`).join("; "),
    );
  }

  // ── El build de la app no lleva la llave secreta (se busca su valor, sin imprimirlo) ──
  console.log("\n4. El build de producción:");
  const salida = fileURLToPath(new URL("../../../.pruebas/build-e2e/", import.meta.url));
  await build({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", build: { outDir: salida, emptyOutDir: true } });
  const secreta = process.env.SUPABASE_SECRET_KEY ?? "";
  const archivos = readdirSync(salida, { recursive: true, encoding: "utf8" }).filter((a) => /\.(js|html|css)$/.test(a));
  const conLaLlave = archivos.filter((a) => secreta.length > 12 && readFileSync(`${salida}${a}`, "utf8").includes(secreta));
  exigir(archivos.length > 0 && conLaLlave.length === 0, `ninguno de sus ${archivos.length} archivos lleva la llave secreta`, conLaLlave.join(", "));

  // ── Al terminar ──
  if (nueva) await n.auth.borrar(nueva.usuario_id);
  bien("la recepcionista de la prueba se borró (y con ella su alta en la empresa)");
  guardarCredenciales({
    preparados: new Date().toISOString(),
    usuarios: credenciales.map((c: Credencial) => ({ ...c, totp: claves[c.clave] ?? null })),
  });

  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)} (los códigos QR van tapados).`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

/** Si la prueba truena con una página abierta, lo que mostraba esa página: su texto y una captura */
async function dejarConstancia() {
  if (!ultimaPagina || ultimaPagina.isClosed()) return;
  const texto = await ultimaPagina.locator("body").innerText().catch(() => "(sin texto)");
  console.error(`\nLo que mostraba la pantalla:\n${texto.slice(0, 1200)}`);
  await captura(ultimaPagina, "falla.png").catch(() => undefined);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
