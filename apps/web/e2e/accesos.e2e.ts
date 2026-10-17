/**
 * La prueba de punta a punta de la subfase 1.2, contra el proyecto de la nube (CRM-DENTAL, datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e
 *
 * 1. Sin el segundo factor (aal1), la API da 0 filas en sus tablas, para cada puesto, y las funciones de Vercel dicen
 *    que no. Desde F2.4, también en las del dinero (presupuestos, partidas, firmas, cobros y cortes): para que ese 0 diga
 *    algo, la demo tiene que traer dinero, y si no, la prueba lo dice (lo deja e2e:cobros, que en la cadena va antes).
 * 2. En pantalla, con Playwright (Chromium, como una PC de la clínica): la dueña entra e inscribe su factor,
 *    elige sucursal, ve las dos y «Personal», y da de alta a una recepcionista. La recepcionista entra con la
 *    contraseña temporal, inscribe su factor, elige la suya y ve solo su sucursal, sin «Personal». Recepción
 *    de Norte entra, ve solo Norte, y la sesión se cierra sola a los 5 minutos sin uso (reloj de Playwright).
 * 3. Con el segundo factor (aal2), cada puesto ve por la API justo lo suyo, contado contra la llave secreta.
 * 4. El build de producción no lleva el valor de la llave secreta.
 *
 * Desde la holgura (CRM-H1; docs/decisiones/0012), recuperar el acceso sin llamar a YaContesto: en «Personal», la dueña
 * restablece el código de Recepción Norte (que escanea uno nuevo) y le da una contraseña temporal a la Dra. Ruiz (que
 * entra con ella y su código de siempre y elige la suya; su sesión abierta deja de renovarse); da de baja a Recepción
 * Norte con la sesión abierta (0 filas al instante, y su pantalla se lo dice) y la reactiva; la bitácora lo dice todo.
 *
 * No va dentro de `pnpm check`: necesita la nube y la llave secreta de .env.local. Cada corrida prepara los
 * usuarios de ejemplo (contraseñas nuevas, sin factor) y al final borra a la recepcionista que dio de alta.
 * Las contraseñas y las claves de los factores quedan en CRM-DENTAL/.pruebas/usuarios.json, que git ignora.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { build, createServer } from "vite";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { guardarCredenciales, prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import { bien, capturas, clienteDeLaApi, codigoDe, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, medidas, type ClienteApi } from "./comun.ts";

const TABLAS = [
  "empresas", "sucursales", "miembros", "miembro_sucursales", "doctores", "servicios",
  "sillones", "horarios_doctor", "pacientes", "citas", "bitacora", "consultas", "restablecimientos", "cambios_de_sucursal",
  // F2.4: el dinero
  "presupuestos", "partidas", "presupuesto_firmas", "pagos", "cortes",
] as const;
const DEL_DINERO = ["presupuestos", "partidas", "presupuesto_firmas", "pagos", "cortes"] as const;
type Tabla = (typeof TABLAS)[number];
type Conteos = Record<Tabla, number>;

const CAPTURAS = new URL("../../../capturas/1.2/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const nuevoCliente = () => clienteDeLaApi(n.url, process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");

async function contarTodo(cliente: ClienteApi): Promise<Conteos> {
  const conteos = {} as Conteos;
  for (const t of TABLAS) {
    const { count, error } = await cliente.from(t).select("*", { count: "exact", head: true });
    conteos[t] = error ? -1 : (count ?? -1);
  }
  return conteos;
}

async function main() {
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

  // Sin dinero en la demo, el 0 de aal1 de esas tablas no diría nada (lo deja e2e:cobros; el reinicio de la demo lo borra)
  for (const t of DEL_DINERO) {
    const filas = await n.contar(t, `empresa_id=eq.${EMPRESA_EJEMPLO}`);
    exigir(filas > 0, `la demo trae filas en ${t} (${filas}): el 0 sin el segundo factor dice algo`, "corre antes corepack pnpm --filter @crm/web e2e:cobros");
  }

  // ── 1. Sin el segundo factor ──
  console.log(`\n1. Con solo la contraseña (aal1), la API da 0 filas en las ${TABLAS.length} tablas:`);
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
    exigir(conFilas.length === 0, `${c.nombre} (${c.puesto}), aal1: 0 filas en las ${TABLAS.length}`, conFilas.map((t) => `${t}=${conteos[t]}`).join(" "));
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
    exigir((await llamar("api/acceso")) === 401, "restablecer el acceso sin sesión: 401");
    exigir((await llamar("api/acceso", tokensAal1.duena)) === 403, "restablecer con el token aal1 de la dueña: 403");

    // ── 2. En pantalla ──
    navegador = await chromium.launch();
    console.log(`\n2. En pantalla (${base}), como en la PC de la clínica (1280 × 800):`);
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: "America/Mexico_City" });
    const pagina = await contexto.newPage();
    seguir(pagina);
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
    await esperarAgenda(pagina);
    exigir(await pagina.getByRole("button", { name: "Personal" }).isVisible(), "la dueña ve «Personal»");
    await medidas(pagina, "La agenda de la dueña en 1280");
    await captura(pagina, "duena-3-agenda.png");

    // El alta de una recepcionista para Centro
    await pagina.getByRole("button", { name: "Personal" }).click();
    await pagina.getByRole("dialog", { name: "Personal" }).waitFor();
    await pagina.locator(".equipo[aria-busy='false']").waitFor();
    // Todo su equipo, contado con la llave secreta: no siempre son los 5 de ejemplo (Diego ya tiene su cuenta de dueño)
    const equipo = await n.contar("miembros", `empresa_id=eq.${EMPRESA_EJEMPLO}`);
    exigir((await pagina.locator(".persona").count()) === equipo, `en «Personal» ve a todo su equipo (${equipo})`);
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
    await pagina.waitForFunction((n) => document.querySelectorAll(".persona").length === n, equipo + 1);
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
    await esperarAgenda(pagina);
    exigir((await pagina.locator(".inicio-clinica").textContent())?.includes("Centro") === true, "la recepcionista nueva entra directo a Centro, su única sucursal");
    exigir(!(await pagina.getByRole("button", { name: "Personal" }).isVisible()), "y no ve «Personal»");
    await captura(pagina, "nueva-3-agenda.png");
    const cuentaNueva = (await n.auth.usuarios()).find((u) => u.email === alta.correo);
    exigir(cuentaNueva?.app_metadata?.contrasena_temporal === false, "Supabase ya no la tiene marcada con contraseña temporal");
    if (cuentaNueva) {
      nueva = { clave: "nueva", correo: alta.correo, contrasena: propia, usuario_id: cuentaNueva.id, puesto: "recepcion", nombre: alta.nombre, sucursales: ["Centro"] };
    }

    // Recepción de Norte, con el reloj de Playwright, para el cierre por falta de uso. En la tableta (iPad Pro 11).
    console.log("\n   Recepción de Norte, en la tableta (1194 × 834), y el cierre por falta de uso:");
    const tableta = await navegador.newContext({ viewport: { width: 1194, height: 834 }, locale: "es-MX", timezoneId: "America/Mexico_City" });
    const pNorte = await tableta.newPage();
    seguir(pNorte);
    await pNorte.clock.install();
    await pNorte.goto(base);
    await entrar(pNorte, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pNorte, "norte");
    await esperarAgenda(pNorte);
    exigir((await pNorte.locator(".inicio-clinica").textContent())?.includes("Norte") === true, "recepción de Norte entra directo a Norte");
    exigir(!(await pNorte.getByRole("button", { name: "Personal" }).isVisible()), "y no ve «Personal»");
    await medidas(pNorte, "La agenda de recepción en 1194");
    await captura(pNorte, "norte-agenda-tableta.png");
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

    // ── Lo que se escribe en una pantalla que bajó tarde no se pierde al volver a la pestaña (la holgura, CRM-H1) ──
    // Defecto de 1.7 que encontró esta prueba: si «Personal» se abre antes de que termine de bajar, se dibuja por
    // React.lazy; al volver a la pestaña supabase-js avisa SIGNED_IN, la app se vuelve a dibujar y la pantalla se
    // cambiaba a su versión ya bajada, otro árbol: React la desmontaba con el alta a medias. En el iPad, cada vez que
    // se cambia de app.
    console.log("\n   Una pantalla que bajó tarde, al volver a la pestaña:");
    const pc = { viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: "America/Mexico_City" };
    const pL = await (await navegador.newContext(pc)).newPage();
    seguir(pL);
    pL.on("pageerror", (e) => erroresDeConsola.push(e.message));
    let soltar = () => {};
    const bajaTarde = new Promise<void>((r) => (soltar = r));
    await pL.route(/\/src\/clinica\/Personal\.tsx/, async (ruta) => {
      await bajaTarde;
      await ruta.continue();
    });
    await pL.goto(base);
    await entrar(pL, de("duena").correo, de("duena").contrasena);
    await pL.getByRole("heading", { name: "Tu código" }).waitFor();
    await pL.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(claves.duena!, "duena"));
    await pL.getByRole("button", { name: "Entrar", exact: true }).click();
    await pL.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pL.getByRole("button", { name: /^Centro/ }).click();
    await esperarAgenda(pL);
    await pL.getByRole("button", { name: "Personal" }).click();
    soltar();
    await pL.getByRole("dialog", { name: "Personal" }).waitFor();
    await pL.getByLabel("Nombre").fill("Alta a medias (ficticia)");
    await pL.evaluate(() => {
      for (const estado of ["hidden", "visible"]) {
        Object.defineProperty(document, "visibilityState", { value: estado, configurable: true });
        document.dispatchEvent(new Event("visibilitychange", { bubbles: true })); // como el del navegador: sube hasta window, donde escucha supabase-js
      }
    });
    await pL.waitForTimeout(2500); // supabase-js revisa la sesión (con la red) y luego avisa
    exigir((await pL.getByLabel("Nombre").inputValue()) === "Alta a medias (ficticia)", "el alta a medias sigue ahí al volver a la pestaña");
    await pL.context().close();

    // ── 2b. Recuperar el acceso sin llamar a YaContesto (la holgura, CRM-H1) ──
    console.log("\n   Recuperar el acceso: la dueña, en «Personal» (1280 × 800):");
    const pD = await (await navegador.newContext(pc)).newPage();
    seguir(pD);
    pD.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await pD.goto(base);
    await entrar(pD, de("duena").correo, de("duena").contrasena);
    await pD.getByRole("heading", { name: "Tu código" }).waitFor();
    await pD.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(claves.duena!, "duena"));
    await pD.getByRole("button", { name: "Entrar", exact: true }).click();
    await pD.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pD.getByRole("button", { name: /^Centro/ }).click();
    await esperarAgenda(pD);
    const abrirPersonal = async () => {
      await pD.getByRole("button", { name: "Personal" }).click();
      await pD.getByRole("dialog", { name: "Personal" }).waitFor();
      await pD.locator(".equipo[aria-busy='false']").waitFor();
    };
    await abrirPersonal();
    const acceso = (nombre: string) => pD.getByRole("button", { name: `Acceso de ${nombre}`, exact: true });
    exigir(
      (await acceso("Dueña Ejemplo (ficticia)").count()) === 0 && (await acceso("Asistente de WhatsApp (ficticio)").count()) === 0,
      "la dueña no tiene «Acceso» sobre sí misma ni sobre el asistente de WhatsApp",
    );

    // a) Recepción Norte perdió su celular: la dueña restablece su código y ella escanea uno nuevo
    await acceso("Recepción Norte (ficticia)").click();
    await medidas(pD, "«Acceso» abierto, en 1280");
    await captura(pD, "h1-1-acceso.png");
    await pD.setViewportSize({ width: 390, height: 844 });
    await pD.waitForTimeout(400);
    await medidas(pD, "«Acceso» abierto, en 390");
    await captura(pD, "h1-1-acceso-390.png");
    await pD.setViewportSize(pc.viewport);
    await pD.getByRole("button", { name: "Perdió su celular" }).click();
    await pD.getByRole("button", { name: "Sí, restablecerlo" }).click();
    await pD.getByText(/^Listo: la próxima vez que Recepción Norte \(ficticia\) entre/).waitFor();
    exigir((await n.auth.factores(de("norte").usuario_id)).length === 0, "la dueña restablece el código de Recepción Norte: se borró su factor");
    const pN = await (await navegador.newContext(pc)).newPage();
    seguir(pN);
    pN.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await pN.goto(base);
    await entrar(pN, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pN, "norte");
    await esperarAgenda(pN);
    bien("Recepción Norte entra con su contraseña de siempre y escanea un código nuevo");
    seguir(pD);

    // b) La Dra. Ruiz olvidó su contraseña. Ya tenía su código (lo inscribe por la API, como si llevara días entrando) y una
    //    sesión abierta en otro aparato
    const cRuiz = nuevoCliente();
    await cRuiz.auth.signInWithPassword({ email: de("ruiz").correo, password: de("ruiz").contrasena });
    const fRuiz = await cRuiz.auth.mfa.enroll({ factorType: "totp", issuer: "CRM YaContesto", friendlyName: "Prueba de la holgura" });
    if (fRuiz.error || !fRuiz.data) throw new Error(`la Dra. Ruiz no inscribe su factor: ${fRuiz.error?.message}`);
    claves.ruiz = fRuiz.data.totp.secret;
    await cRuiz.auth.mfa.challengeAndVerify({ factorId: fRuiz.data.id, code: await codigoDe(claves.ruiz, "ruiz") });
    await acceso("Dra. Elena Ruiz (ficticia)").click();
    await pD.getByRole("button", { name: "Olvidó su contraseña" }).click();
    await pD.getByRole("button", { name: "Sí, darle una temporal" }).click();
    const enSuRenglon = pD.locator(".persona", { hasText: "Dra. Elena Ruiz (ficticia)" }).locator(".entregar-temporal");
    await enSuRenglon.waitFor();
    const temporalRuiz = (await enSuRenglon.getAttribute("data-temporal")) ?? "";
    exigir(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(temporalRuiz), "le da a la Dra. Ruiz una contraseña temporal, que se ve una vez en su renglón");
    await medidas(pD, "La contraseña temporal en su renglón, en 1280");
    await captura(pD, "h1-2-temporal.png");
    exigir(await pD.getByText(/^Listo: la próxima vez que Recepción Norte \(ficticia\) entre/).isVisible(), "y el aviso de lo de Recepción Norte sigue en su renglón");
    await pD.getByRole("button", { name: "Ya se la di" }).click();
    const renovada = await cRuiz.auth.refreshSession();
    exigir(!!renovada.error, "la sesión que tenía abierta en otro aparato ya no se renueva", renovada.error ? "" : "se renovó");
    const pR = await (await navegador.newContext(pc)).newPage();
    seguir(pR);
    pR.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await pR.goto(base);
    await entrar(pR, de("ruiz").correo, temporalRuiz);
    await pR.getByRole("heading", { name: "Tu código" }).waitFor();
    await pR.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(claves.ruiz, "ruiz"));
    await pR.getByRole("button", { name: "Entrar", exact: true }).click();
    await pR.getByRole("heading", { name: "Elige tu contraseña" }).waitFor();
    bien("la Dra. Ruiz entra con la temporal y su código de siempre, y le pide elegir la suya");
    const propiaRuiz = `frase de la doctora ${Date.now()}`;
    await pR.getByLabel("Tu contraseña nueva").fill(propiaRuiz);
    await pR.getByLabel("Escríbela otra vez").fill(propiaRuiz);
    await pR.getByRole("button", { name: "Guardar y entrar" }).click();
    await pR.getByRole("heading", { name: "Tu código" }).waitFor();
    await pR.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(claves.ruiz, "ruiz"));
    await pR.getByRole("button", { name: "Entrar", exact: true }).click();
    await esperarAgenda(pR);
    de("ruiz").contrasena = propiaRuiz; // la revisión de abajo y usuarios.json, con la suya
    bien("y con la suya ya puesta entra a su agenda");
    seguir(pD);

    // c) La dueña da de baja a Recepción Norte, que tiene la sesión abierta: al instante no ve nada. Y la reactiva
    const cNorte = nuevoCliente();
    await cNorte.auth.signInWithPassword({ email: de("norte").correo, password: de("norte").contrasena });
    const { data: fNorte } = await cNorte.auth.mfa.listFactors();
    await cNorte.auth.mfa.challengeAndVerify({ factorId: fNorte?.totp[0]?.id ?? "", code: await codigoDe(claves.norte!, "norte") });
    const citasDeNorte = async () => (await cNorte.from("citas").select("*", { count: "exact", head: true })).count ?? -1;
    const antes = await citasDeNorte();
    const { data: sesionNorte } = await cNorte.auth.getSession();
    const sobreRuiz = await fetch(new URL("api/acceso", base), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${sesionNorte.session?.access_token ?? ""}` },
      body: JSON.stringify({ empresa: EMPRESA_EJEMPLO, usuario: de("ruiz").usuario_id, que: "codigo" }),
    });
    exigir(sobreRuiz.status === 403 && (await n.auth.factores(de("ruiz").usuario_id)).length === 1, "recepción no le restablece nada a nadie: 403, y el código de la Dra. Ruiz sigue");
    await acceso("Recepción Norte (ficticia)").click();
    await pD.getByRole("button", { name: "Dar de baja" }).click();
    await pD.getByRole("button", { name: "Sí, dar de baja" }).click();
    await pD.getByText("Listo: Recepción Norte (ficticia) ya no tiene acceso. Para que vuelva, «Reactivar».").waitFor();
    const despues = await citasDeNorte();
    exigir(antes > 0 && despues === 0, `dada de baja con la sesión abierta, al instante ve 0 citas por la API (antes ${antes})`);
    await pN.reload();
    await pN.getByText("Ya no tienes acceso a esta clínica.").waitFor();
    await medidas(pN, "«Ya no tienes acceso», en 1280");
    await captura(pN, "h1-3-baja.png");
    bien("y en su pantalla, al volver a abrirla, dice que ya no tiene acceso");
    await pD.getByRole("button", { name: "Reactivar a Recepción Norte (ficticia)" }).click();
    await pD.getByText("Listo: Recepción Norte (ficticia) puede entrar otra vez.").waitFor();
    exigir((await citasDeNorte()) === antes, "la dueña la reactiva y vuelve a ver su agenda");
    await pD.getByRole("button", { name: "Regresar (Esc)" }).click();

    // d) La bitácora lo dice en palabras, con la dueña
    await pD.getByRole("button", { name: "Bitácora", exact: true }).click();
    await pD.getByRole("heading", { name: "Bitácora", level: 1 }).waitFor();
    await pD.locator(".bit-lista[aria-busy='false']").waitFor();
    const renglones = await pD.locator(".bit-fila").evaluateAll((els) =>
      els.map((e) => `${e.querySelector(".bit-que")?.textContent?.trim() ?? ""} · ${e.querySelector(".bit-quien")?.textContent?.trim() ?? ""}`),
    );
    for (const que of [
      "Restableció el código de la app de Recepción Norte (ficticia)",
      "Le dio una contraseña temporal a Dra. Elena Ruiz (ficticia)",
      "Dio de baja a Recepción Norte (ficticia)",
      "Reactivó a Recepción Norte (ficticia)",
    ]) {
      exigir(renglones.some((r) => r.startsWith(`${que} · Dueña Ejemplo (ficticia)`)), `la bitácora dice «${que}», con la dueña`);
    }
    await captura(pD, "h1-4-bitacora.png");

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
      restablecimientos: c.puesto === "dueno" ? await total("restablecimientos") : 0,
      // de qué sucursal salió cada cita (la holgura): lo ve la sucursal de antes; el asistente, nada
      cambios_de_sucursal:
        c.puesto === "asistente"
          ? 0
          : await total("cambios_de_sucursal", suyas === "todas" ? "" : `&de_sucursal=in.(${suyas.map(idDe).join(",")})`),
      // el dinero (F2.4, D6): dueño, doctor y recepción, el de toda la empresa; el asistente, nada. La caja, el dueño y
      // recepción de sus sucursales
      presupuestos: c.puesto === "asistente" ? 0 : await total("presupuestos"),
      partidas: c.puesto === "asistente" ? 0 : await total("partidas"),
      presupuesto_firmas: c.puesto === "asistente" ? 0 : await total("presupuesto_firmas"),
      pagos: c.puesto === "asistente" ? 0 : await total("pagos"),
      cortes: c.puesto === "dueno" || c.puesto === "recepcion" ? await enSucursales("cortes", suyas) : 0,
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

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
