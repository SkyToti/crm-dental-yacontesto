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
 *    WhatsApp, los pacientes nuevos, la ocupación, lo cobrado y lo que falta por cobrar) es lo que debe decir según las
 *    filas crudas de la API, con fórmulas de esta prueba: no importa src/tablero/logica.ts, así que si la pantalla
 *    cuenta mal, aquí sale (la revisión de fe). La semana visible no viene vacía. Lo mismo con el filtro en Norte, una
 *    semana antes («‹») y de vuelta con «Hoy». Con «Todas», cada sillón dice su sucursal. Recepción no ve el botón.
 * 3. Las medidas (sin desborde, nada cortado ni encimado, nada bajo 11 px) del tablero en los 4 tamaños de
 *    scripts/perfiles.ts, con capturas.
 *
 * No va dentro de `pnpm check`: necesita la nube y la llave secreta. Solo lee: no deja nada en la base.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { createServer } from "vite";
import { lunesDe, masDias } from "@crm/dominio/agenda";
import { centavosDeLaBase, pesos } from "@crm/dominio/dinero";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import type { Database } from "@crm/db/tipos";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import { bien, capturas, clienteDeLaApi, codigoDe, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, medidas, type ClienteApi } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/2.5/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const PUBLICABLE = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const ZONA = "America/Mexico_City";
// las sucursales de la demo están todas en la hora del centro: el lunes de hoy es el mismo para «Todas» y para cada una
const LUNES = lunesDe(fechaLocalYMD(new Date(), ZONA));
const SEMANAS = 8;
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

/** Las tres funciones del tablero para una semana; sin sucursal, todas (sin p_sucursal: su nulo de fábrica) */
const NOMBRES = ["tablero_semanas", "tablero_ocupacion", "tablero_dinero"] as const;
const lasTres = (c: ClienteApi, lunes = LUNES, sucursal?: string) => {
  const donde = sucursal ? { p_sucursal: sucursal } : {};
  const rango = { p_empresa: EMPRESA_EJEMPLO, p_desde: lunes, p_hasta: masDias(lunes, 6), ...donde };
  return Promise.all([
    c.rpc("tablero_semanas", { p_empresa: EMPRESA_EJEMPLO, p_lunes: lunes, p_semanas: SEMANAS, ...donde }),
    c.rpc("tablero_ocupacion", rango),
    c.rpc("tablero_dinero", rango),
  ]);
};

type Funciones = Database["public"]["Functions"];
type Filas<F extends keyof Funciones> = Funciones[F]["Returns"];

const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const redondo = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);

/**
 * Lo que la pantalla debe decir, con fórmulas de esta prueba sobre las filas crudas (no las de src/tablero/logica.ts):
 * la semana es la última fila; lo de «no llegaron», solo con alguna atendida o marcada; la ocupación, de cada doctor con
 * horario a lo más su disponible, entre la suma de lo disponible; el dinero, en centavos.
 */
function loQueDebeDecir(semanas: Filas<"tablero_semanas">, ocupacion: Filas<"tablero_ocupacion">, dinero: Filas<"tablero_dinero">) {
  const s = semanas.at(-1)!;
  const conHorario = ocupacion.filter((o) => o.tipo === "doctor" && (o.minutos_disponibles ?? 0) > 0);
  const disponibles = conHorario.reduce((t, d) => t + d.minutos_disponibles, 0);
  const dentro = conHorario.reduce((t, d) => t + Math.min(d.minutos_ocupados, d.minutos_disponibles), 0);
  const whatsapp = redondo(s.por_whatsapp, s.citas);
  const ocupado = redondo(dentro, disponibles);
  const d = dinero[0] ?? { cobrado: 0, cobros: 0, por_cobrar: 0 };
  return {
    numeros: { citas: s.citas, doctores: ocupacion.filter((o) => o.tipo === "doctor").length, ocupado, porCobrar: centavosDeLaBase(d.por_cobrar) },
    textos: {
      citas: String(s.citas),
      noLlegaron: s.atendidas + s.no_llego === 0 ? null : s.no_llego === 0 ? "Todos llegaron" : `${s.no_llego} ${s.no_llego === 1 ? "no llegó" : "no llegaron"}`,
      whatsapp: whatsapp === null ? "—" : `${whatsapp} %`,
      nuevos: String(s.pacientes_nuevos),
      ocupacion: ocupado === null ? "—" : `${ocupado} %`,
      cobrado: pesos(centavosDeLaBase(d.cobrado)),
      porCobrar: `Por cobrar hoy: ${pesos(centavosDeLaBase(d.por_cobrar))}`,
    },
  };
}

/**
 * Las cifras del tablero, desde su pantalla: el texto de cada mosaico, ya quieto. Todo se busca DENTRO del diálogo del
 * tablero: la agenda sigue montada detrás, tapada, y comparte clases (`.agenda-fecha`; 31, al correrla contra la nube)
 */
async function cifrasEnPantalla(t: Locator) {
  const texto = (selector: string) => t.locator(selector).first().innerText().then((x) => x.replace(/\s+/g, " ").trim());
  const estado = t.locator("[data-tesela='citas'] .tab-estado");
  return {
    citas: await texto("[data-tesela='citas'] .tab-cifra"),
    noLlegaron: (await estado.count()) ? await texto("[data-tesela='citas'] .tab-estado") : null,
    whatsapp: await texto("[data-tesela='origen'] .tab-cifra"),
    nuevos: await texto("[data-tesela='nuevos'] .tab-cifra"),
    ocupacion: await texto("[data-tesela='ocupacion'] .tab-cifra"),
    cobrado: await texto("[data-tesela='dinero'] .tab-cabeza .tab-cifra"),
    porCobrar: (await t.locator(".tab-cifra-segunda").textContent())?.replace(/\s+/g, " ").trim() ?? "",
  };
}

/** Lo que se ve contra lo que la API le da a la dueña para esa semana y esa sucursal; también el título de la semana */
async function compararConLaApi(t: Locator, api: ClienteApi, donde: string, lunes: string, sucursal?: string) {
  const [s, o, d] = await lasTres(api, lunes, sucursal);
  const debe = loQueDebeDecir(s.data ?? [], o.data ?? [], d.data ?? []);
  const visto = await cifrasEnPantalla(t);
  for (const k of Object.keys(debe.textos) as (keyof typeof debe.textos)[]) {
    exigir(visto[k] === debe.textos[k], `${donde}, ${k}: la pantalla dice «${visto[k] ?? "(nada)"}»`, `según la API: «${debe.textos[k] ?? "(nada)"}»`);
  }
  const titulo = await t.locator(".agenda-fecha").innerText();
  const domingo = masDias(lunes, 6);
  exigir(
    titulo.startsWith(`semana del ${Number(lunes.slice(8))}`) && titulo.endsWith(`al ${Number(domingo.slice(8))} de ${MES[Number(domingo.slice(5, 7)) - 1]}`),
    `${donde}: el título es la semana del ${lunes}`,
    titulo,
  );
  return debe;
}

/** Después de tocar algo: que la pantalla vuelva a pedir y ya esté quieta */
async function quietoOtraVez(t: Locator) {
  await t.page().waitForTimeout(300);
  await t.locator(".tablero[aria-busy='false'] .tab-mosaico").waitFor();
  await t.page().waitForTimeout(1600);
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
  const [norte] = await n.leer<{ id: string }>("sucursales", `select=id&empresa_id=eq.${EMPRESA_EJEMPLO}&nombre=eq.Norte`);
  const NORTE = norte!.id;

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
    const [s1, o1, d1] = await lasTres(apiD);
    [s1, o1, d1].forEach((r, i) => exigir(!r.error, `la dueña recibe ${NOMBRES[i]}`, r.error?.message ?? ""));
    const semanas = s1.data ?? [];
    const ocupacion = o1.data ?? [];
    const dinero = d1.data ?? [];
    exigir(semanas.length === SEMANAS && semanas.at(-1)?.semana === LUNES, `tablero_semanas da ${SEMANAS} semanas y la última es la de este lunes`, JSON.stringify(semanas.map((s) => s.semana)));
    exigir(semanas.every((s, i) => i === 0 || s.semana === masDias(semanas[i - 1]!.semana, 7)), "las semanas van seguidas, de la más vieja a la más nueva");
    exigir(dinero.length === 1, "tablero_dinero da una sola fila");
    exigir(ocupacion.some((o) => o.tipo === "doctor") && ocupacion.every((o) => o.tipo === "doctor" || o.tipo === "sillon"), "tablero_ocupacion trae a los doctores (y solo doctores y sillones)");
    // los tipos generados no saben de estos nulos (src/tablero/tipos.ts los corrige a mano): que sigan siendo nulos
    const nulos = (v: unknown) => v === null;
    exigir(ocupacion.every((o) => (o.tipo === "doctor" ? nulos(o.sucursal_id) : nulos(o.minutos_disponibles))), "el doctor llega sin sucursal y el sillón sin minutos disponibles (nulos)");
    exigir(semanas.reduce((s, x) => s + x.citas, 0) > 0, "la demo tiene citas en esas 8 semanas (si no, las cifras no dirían nada)");
    const martes = await apiD.rpc("tablero_semanas", { p_empresa: EMPRESA_EJEMPLO, p_lunes: masDias(LUNES, 1), p_semanas: SEMANAS });
    exigir(martes.error?.code === "22023", `un día que no es lunes da 22023 (${martes.error?.code ?? "contestó"})`);

    for (const quien of ["norte", "ferrer", "asistente"]) {
      const api = await sesionAal2(de(quien));
      const codigos = (await lasTres(api)).map((r) => r.error?.code ?? "contestó");
      exigir(codigos.every((c) => c === "42501"), `${de(quien).nombre} (${de(quien).puesto}) recibe 42501 en las tres`, codigos.join(", "));
    }

    // ── 2. En pantalla ──
    console.log(`\n2. La dueña abre «Tablero» en la PC (${base}):`);
    exigir(await pD.getByRole("button", { name: "Tablero", exact: true }).isVisible(), "la dueña ve «Tablero» en la barra");
    const dialogo = await abrirTablero(pD);
    exigir((await dialogo.getByLabel("Sucursal").inputValue()) === "", "abre con todas las sucursales");
    const todas = await compararConLaApi(dialogo, apiD, "Todas, esta semana", LUNES);
    // que la semana visible no venga vacía: si no, las comparaciones de arriba no dirían nada (31 reinició la demo)
    exigir(todas.numeros.citas > 0, `la semana visible trae citas (${todas.numeros.citas})`);
    exigir(todas.numeros.doctores > 0 && todas.numeros.ocupado !== null, `trae al menos un doctor con horario (${todas.numeros.doctores}; ${todas.numeros.ocupado ?? "sin"} %)`);
    exigir(todas.numeros.porCobrar > 0, `la demo tiene algo por cobrar (${pesos(todas.numeros.porCobrar)}): cobros corrió antes`);
    const sillones = await dialogo.locator(".tab-grupo", { hasText: "Sillones" }).locator(".tab-fila-nombre").allInnerTexts();
    exigir(sillones.length > 0 && sillones.every((x) => / · (Centro|Norte)$/.test(x)), "con «Todas», cada sillón dice su sucursal", sillones.join(", "));
    bien(`esta semana, todas: ${Object.values(todas.textos).join(" · ")}`);

    await dialogo.getByLabel("Sucursal").selectOption({ label: "Norte" });
    await quietoOtraVez(dialogo);
    const norte = await compararConLaApi(dialogo, apiD, "Norte, esta semana", LUNES, NORTE);
    // si la pantalla ignorara el filtro, lo de Norte coincidiría con lo de todas por sí solo (fe)
    exigir(norte.numeros.citas > 0 && norte.numeros.citas < todas.numeros.citas, `con Norte, menos citas que con todas y más de cero (${norte.numeros.citas} de ${todas.numeros.citas})`);
    exigir(norte.textos.porCobrar === todas.textos.porCobrar, "lo por cobrar no cambia con la sucursal (es de hoy y de todas)");
    const sillonesNorte = await dialogo.locator(".tab-grupo", { hasText: "Sillones" }).locator(".tab-fila-nombre").allInnerTexts();
    exigir(sillonesNorte.every((x) => !x.includes(" · ")), "con una sucursal, los sillones van sin el agregado", sillonesNorte.join(", "));

    await dialogo.getByRole("button", { name: "Semana anterior" }).click();
    await quietoOtraVez(dialogo);
    // con la semilla de dos semanas, la anterior suele venir en ceros: aquí se prueba el título y que no se queden las
    // cifras de esta semana, no la cuenta (fe)
    await compararConLaApi(dialogo, apiD, "Norte, la semana anterior", masDias(LUNES, -7), NORTE);
    exigir(await dialogo.getByRole("button", { name: "Semana siguiente" }).isEnabled(), "una semana antes, «›» se puede tocar");

    await dialogo.getByRole("button", { name: "Hoy", exact: true }).click();
    await quietoOtraVez(dialogo);
    await compararConLaApi(dialogo, apiD, "Norte, de vuelta con «Hoy»", LUNES, NORTE);
    exigir(await dialogo.getByRole("button", { name: "Semana siguiente" }).isDisabled(), "en la semana de hoy, «›» no avanza al futuro");

    // ── 3. Las medidas en los 4 tamaños ──
    console.log("\n3. Las medidas del tablero:");
    for (const [ancho, alto] of [[1280, 800], [1194, 834], [834, 1194], [390, 844]] as const) {
      await aLaAgenda(pD);
      await pD.setViewportSize({ width: ancho, height: alto });
      await pD.waitForTimeout(400);
      const tablero = await abrirTablero(pD);
      await medidas(pD, `El tablero, en ${ancho} × ${alto}`);
      await captura(pD, `1-${ancho}-tablero.png`);
      // lo de abajo (la ocupación): la hoja del teléfono se desplaza entera; en la PC, el cuerpo del tablero
      await tablero.evaluate((el) => {
        const t = el.hasAttribute("data-telefono") ? el : el.querySelector<HTMLElement>(".tablero");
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
