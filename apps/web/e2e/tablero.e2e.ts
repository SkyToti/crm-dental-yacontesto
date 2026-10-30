/**
 * La prueba de punta a punta de F2.5 (el tablero del dueño), contra el proyecto de la nube, en la Clínica Dental Ejemplo
 * (datos ficticios). Va en la cadena de `e2e` justo después de cobros, para que haya dinero:
 *
 *   corepack pnpm --filter @crm/web e2e:tablero
 *
 * 1. Por la API, con el segundo factor (aal2): la dueña recibe las tres funciones del tablero (8 semanas, la última la de
 *    este lunes; una sola fila de dinero), y un día que no es lunes da 22023. Recepción, la doctora y el asistente reciben
 *    42501 en las tres.
 * 2. En pantalla (PC, 1280 × 800): la dueña abre «Tablero» y lo que se ve (las citas, cuántos no llegaron, el % de
 *    WhatsApp, los pacientes nuevos, la ocupación, lo cobrado y lo que falta por cobrar) es lo que la API le da para esa
 *    misma semana y todas las sucursales, dicho con la misma lógica de la pantalla (src/tablero/logica.ts). Recepción no
 *    ve el botón.
 * 3. Las medidas (sin desborde, nada cortado ni encimado, nada bajo 11 px) del tablero en los 4 tamaños de
 *    scripts/perfiles.ts, con capturas.
 *
 * No va dentro de `pnpm check`: necesita la nube y la llave secreta. Solo lee: no deja nada en la base.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { createServer } from "vite";
import { masDias } from "@crm/dominio/agenda";
import { pesos } from "@crm/dominio/dinero";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import type { DatosDelTablero, FilaDinero, FilaOcupacion, FilaSemana } from "../src/tablero/tipos.ts";
import { lunesDeHoy, porcentaje, resumir, SEMANAS } from "../src/tablero/logica.ts";
import { bien, capturas, clienteDeLaApi, codigoDe, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, medidas, type ClienteApi } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/2.5/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const PUBLICABLE = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const ZONA = "America/Mexico_City";
const LUNES = lunesDeHoy(ZONA);
const DOMINGO = masDias(LUNES, 6);

const claves: Record<string, string> = {};
/** Una sesión de la API con el segundo factor (aal2), con el factor que ya inscribió en pantalla si lo hay */
async function sesionAal2(c: Credencial): Promise<ClienteApi> {
  const cliente = clienteDeLaApi(n.url, PUBLICABLE);
  const { error } = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
  if (error) throw new Error(`${c.clave} no entra: ${error.message}`);
  if (!claves[c.clave]) {
    const { data, error: e } = await cliente.auth.mfa.enroll({ factorType: "totp", issuer: "CRM YaContesto", friendlyName: "Prueba de punta a punta" });
    if (e || !data) throw new Error(`${c.clave} no inscribe su factor: ${e?.message}`);
    claves[c.clave] = data.totp.secret;
    const v = await cliente.auth.mfa.challengeAndVerify({ factorId: data.id, code: await codigoDe(data.totp.secret, c.clave) });
    if (v.error) throw new Error(`${c.clave} no verifica su factor: ${v.error.message}`);
  } else {
    const { data: f } = await cliente.auth.mfa.listFactors();
    const v = await cliente.auth.mfa.challengeAndVerify({ factorId: f?.totp[0]?.id ?? "", code: await codigoDe(claves[c.clave]!, c.clave) });
    if (v.error) throw new Error(`${c.clave} no pasa su código: ${v.error.message}`);
  }
  return cliente;
}

// TODO(F2.5): con las funciones en packages/db/tipos.ts, estas llamadas van con sus tipos (como en src/tablero/datos.ts)
type Respuesta = { data: unknown; error: { code?: string; message: string } | null };
const rpc = (c: ClienteApi, funcion: string, argumentos: Record<string, unknown>) =>
  (c.rpc.bind(c) as unknown as (f: string, a: Record<string, unknown>) => PromiseLike<Respuesta>)(funcion, argumentos);

/** Las tres funciones del tablero, para una semana y todas las sucursales */
const LLAMADAS = (empresa: string) =>
  [
    ["tablero_semanas", { p_empresa: empresa, p_lunes: LUNES, p_semanas: SEMANAS, p_sucursal: null }],
    ["tablero_ocupacion", { p_empresa: empresa, p_desde: LUNES, p_hasta: DOMINGO, p_sucursal: null }],
    ["tablero_dinero", { p_empresa: empresa, p_desde: LUNES, p_hasta: DOMINGO, p_sucursal: null }],
  ] as const;

/** Las cifras del tablero, desde la pantalla: el texto de cada mosaico, ya quieto */
async function cifrasEnPantalla(p: Page) {
  const texto = (selector: string) => p.locator(selector).first().innerText().then((t) => t.replace(/\s+/g, " ").trim());
  return {
    citas: await texto("[data-tesela='citas'] .tab-cifra"),
    noLlegaron: await texto("[data-tesela='citas'] .tab-estado"),
    whatsapp: await texto("[data-tesela='origen'] .tab-cifra"),
    nuevos: await texto("[data-tesela='nuevos'] .tab-cifra"),
    ocupacion: await texto("[data-tesela='ocupacion'] .tab-cifra"),
    cobrado: await texto("[data-tesela='dinero'] .tab-cabeza .tab-cifra"),
    porCobrar: (await p.locator(".tab-cifra-segunda").textContent())?.replace(/\s+/g, " ").trim() ?? "",
  };
}

/** Desde la agenda: «Tablero» y, ya leído, quieto (las cifras cuentan hasta su número en ~1 s) */
async function abrirTablero(p: Page) {
  await p.getByRole("button", { name: /^Tablero/ }).first().click();
  const dialogo = p.getByRole("dialog", { name: "Tablero" });
  await dialogo.waitFor();
  await dialogo.locator(".tablero[aria-busy='false'] .tab-mosaico").waitFor();
  await p.waitForTimeout(1600);
  return dialogo;
}

async function aLaAgenda(p: Page) {
  while ((await p.getByRole("dialog").count()) > 0) {
    await p.keyboard.press("Escape");
    await p.waitForTimeout(450);
  }
  await esperarAgenda(p);
}

async function main() {
  console.log(`0. Preparando los usuarios de ejemplo (la semana del tablero: ${LUNES} al ${DOMINGO})…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5190 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5190/";
  let navegador: Browser | null = null;
  const erroresDeConsola: string[] = [];
  try {
    navegador = await chromium.launch();

    // La dueña entra primero en pantalla: ahí inscribe su factor, y la API usa ese mismo
    const pD = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pD);
    pD.on("pageerror", (e) => erroresDeConsola.push(`dueña: ${e.message}`));
    await pD.goto(base);
    await entrar(pD, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pD, "duena");
    await pD.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pD.getByRole("button", { name: /^Norte/ }).click();
    await esperarAgenda(pD);
    // y recepción de Norte, por lo mismo (solo tiene Norte: entra directo a la agenda)
    const pN = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pN);
    pN.on("pageerror", (e) => erroresDeConsola.push(`recepción: ${e.message}`));
    await pN.goto(base);
    await entrar(pN, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pN, "norte");
    await esperarAgenda(pN);
    seguir(pD);

    // ── 1. Por la API ──
    console.log("\n1. Por la API (aal2): quién recibe el tablero");
    const apiD = await sesionAal2(de("duena"));
    const r: Record<string, Respuesta> = {};
    for (const [f, a] of LLAMADAS(EMPRESA_EJEMPLO)) r[f] = await rpc(apiD, f, a);
    for (const [f] of LLAMADAS(EMPRESA_EJEMPLO)) exigir(!r[f]!.error, `la dueña recibe ${f}`, r[f]!.error?.message ?? "");
    const semanas = (r.tablero_semanas!.data ?? []) as FilaSemana[];
    const ocupacion = (r.tablero_ocupacion!.data ?? []) as FilaOcupacion[];
    const filasDinero = r.tablero_dinero!.data;
    const dinero = (Array.isArray(filasDinero) ? filasDinero : [filasDinero]) as FilaDinero[];
    exigir(semanas.length === SEMANAS && semanas.at(-1)?.semana === LUNES, `tablero_semanas da ${SEMANAS} semanas y la última es la de este lunes`, JSON.stringify(semanas.map((s) => s.semana)));
    exigir(semanas.every((s, i) => i === 0 || s.semana === masDias(semanas[i - 1]!.semana, 7)), "las semanas van seguidas, de la más vieja a la más nueva");
    exigir(dinero.length === 1, "tablero_dinero da una sola fila");
    exigir(ocupacion.some((o) => o.tipo === "doctor") && ocupacion.every((o) => o.tipo === "doctor" || o.tipo === "sillon"), "tablero_ocupacion trae a los doctores (y solo doctores y sillones)");
    exigir(semanas.reduce((s, x) => s + x.citas, 0) > 0, "la demo tiene citas en esas 8 semanas (si no, las cifras no dirían nada)");
    const martes = await rpc(apiD, "tablero_semanas", { p_empresa: EMPRESA_EJEMPLO, p_lunes: masDias(LUNES, 1), p_semanas: SEMANAS, p_sucursal: null });
    exigir(martes.error?.code === "22023", `un día que no es lunes da 22023 (${martes.error?.code ?? "contestó"})`);

    for (const quien of ["norte", "ferrer", "asistente"]) {
      const api = await sesionAal2(de(quien));
      const codigos = [];
      for (const [f, a] of LLAMADAS(EMPRESA_EJEMPLO)) codigos.push((await rpc(api, f, a)).error?.code ?? "contestó");
      exigir(codigos.every((c) => c === "42501"), `${de(quien).nombre} (${de(quien).puesto}) recibe 42501 en las tres`, codigos.join(", "));
    }

    // ── 2. En pantalla ──
    console.log(`\n2. La dueña abre «Tablero» en la PC (${base}):`);
    exigir(await pD.getByRole("button", { name: "Tablero", exact: true }).isVisible(), "la dueña ve «Tablero» en la barra");
    const dialogo = await abrirTablero(pD);
    exigir((await dialogo.getByLabel("Sucursal").inputValue()) === "", "abre con todas las sucursales");
    // otra lectura, ya con la pantalla quieta: lo que la pantalla pidió es lo de este momento
    const ahora: Record<string, Respuesta> = {};
    for (const [f, a] of LLAMADAS(EMPRESA_EJEMPLO)) ahora[f] = await rpc(apiD, f, a);
    const fd = ahora.tablero_dinero!.data;
    const datos: DatosDelTablero = {
      semanas: ahora.tablero_semanas!.data as FilaSemana[],
      ocupacion: ahora.tablero_ocupacion!.data as FilaOcupacion[],
      dinero: (Array.isArray(fd) ? fd[0] : fd) as FilaDinero,
    };
    const e = resumir(datos);
    const ocupados = e.doctores.reduce((s, d) => s + (d.disponibles === null ? 0 : d.ocupados), 0);
    const disponibles = e.doctores.reduce((s, d) => s + (d.disponibles ?? 0), 0);
    const pctOcupacion = porcentaje(ocupados, disponibles);
    const esperado = {
      citas: String(e.citas.n),
      noLlegaron: e.citas.noLlego === 0 ? "Todos llegaron" : `${e.citas.noLlego} ${e.citas.noLlego === 1 ? "no llegó" : "no llegaron"}`,
      whatsapp: e.origen.pctWhatsapp === null ? "—" : `${e.origen.pctWhatsapp} %`,
      nuevos: String(e.nuevos.n),
      ocupacion: pctOcupacion === null ? "—" : `${pctOcupacion} %`,
      cobrado: pesos(e.dinero.cobrado),
      porCobrar: `Por cobrar hoy: ${pesos(e.dinero.porCobrar)}`,
    };
    const visto = await cifrasEnPantalla(pD);
    for (const k of Object.keys(esperado) as (keyof typeof esperado)[]) {
      exigir(visto[k] === esperado[k], `${k}: la pantalla dice «${visto[k]}», como la API`, `la API: «${esperado[k]}»`);
    }
    exigir(e.dinero.porCobrar > 0, `la demo tiene algo por cobrar (${pesos(e.dinero.porCobrar)}): cobros corrió antes`);
    bien(`la semana: ${e.citas.n} citas, ${e.citas.noLlego} no llegaron, ${e.origen.whatsapp} por WhatsApp, ${e.nuevos.n} nuevos, ${pesos(e.dinero.cobrado)} cobrado`);

    // ── 3. Las medidas en los 4 tamaños ──
    console.log("\n3. Las medidas del tablero:");
    for (const [ancho, alto] of [[1280, 800], [1194, 834], [834, 1194], [390, 844]] as const) {
      await aLaAgenda(pD);
      await pD.setViewportSize({ width: ancho, height: alto });
      await pD.waitForTimeout(400);
      await abrirTablero(pD);
      await medidas(pD, `El tablero, en ${ancho} × ${alto}`);
      await captura(pD, `1-${ancho}-tablero.png`);
      // lo de abajo (la ocupación): la hoja del teléfono se desplaza entera; en la PC, el cuerpo del tablero
      await pD.evaluate(() => {
        const t = document.querySelector<HTMLElement>(".agenda[data-telefono]") ?? document.querySelector<HTMLElement>(".tablero");
        if (t) t.scrollTop = t.scrollHeight;
      });
      await medidas(pD, `El tablero, abajo, en ${ancho} × ${alto}`);
      await captura(pD, `2-${ancho}-tablero-abajo.png`);
    }

    // ── Recepción no lo ve ──
    console.log("\n4. Recepción de Norte, en la PC:");
    seguir(pN);
    exigir((await pN.getByRole("button", { name: "Tablero", exact: true }).count()) === 0, "recepción no ve «Tablero» en la barra");

    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en las páginas", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
  }

  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)}. No deja nada en la base: solo lee.`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
