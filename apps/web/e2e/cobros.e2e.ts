/**
 * La prueba de punta a punta de F2.4 (presupuestos y cobros; docs/decisiones/0017, con D6), contra el proyecto de la nube,
 * en la Clínica Dental Ejemplo (datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e:cobros
 *
 * 1. La Dra. Ferrer (PC, 1280 × 800) arma en Norte el presupuesto del paciente de la prueba: una resina en el 16 con 10 %
 *    de descuento y una limpieza. El precio lo pone la base (el del catálogo) y el total cuadra. No ve «Caja» ni
 *    «Cobrar», y por la API la base no la deja cobrar (D6).
 * 2. Recepción de Norte (PC) recoge la firma del paciente con el ratón: queda aceptado, con su huella. Cobra 500 en
 *    efectivo y 300 con tarjeta, y 50 en efectivo que cancela con su motivo: cada recibo lo dice, el saldo de la pantalla es
 *    el de la base y el cancelado ya no cuenta.
 * 3. El recibo como sale en el papel (el CSS de imprimir: solo el recibo, sin botones).
 * 4. En «Caja», lo del corte abierto es la suma de sus cobros vigentes; recepción cuenta el efectivo y cierra: cuadra.
 *    Cerrado, un cobro suyo ya no se cancela (la base contesta 55000) y el siguiente cobro abre otro corte.
 * 5. Las medidas (sin desborde, nada cortado ni encimado) de la cuenta, el presupuesto, armar, cobrar, el recibo y la caja
 *    en 1280, 1194 y 390, con capturas.
 *
 * No va dentro de `pnpm check`: necesita la nube y la llave secreta. Lo del dinero no se borra (un cobro y un corte no
 * cambian, ni con la llave secreta): el paciente de la prueba junta sus presupuestos y sus cobros de corrida en corrida, y
 * solo el reinicio de la demo (`semilla/reiniciar.ts`) los quita. Por eso todo se mide contra lo que había antes.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { createServer } from "vite";
import { aTexto, centavosDeLaBase, pesos } from "@crm/dominio/dinero";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import { saldoEnPalabras } from "../src/cobros/logica.ts";
import { bien, capturas, clienteDeLaApi, codigoDe, entrar, esperarAgenda, exigir, fallas, firmarEn, inscribir as inscribirCon, medidas, type ClienteApi } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/2.4/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const PUBLICABLE = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const PACIENTE = "Paciente de cobros (ficticio)";
const MOTIVO = "Se cobró de más (ejemplo)";

const claves: Record<string, string> = {};
async function sesionAal2(c: Credencial): Promise<ClienteApi> {
  const cliente = clienteDeLaApi(n.url, PUBLICABLE);
  const { error } = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
  if (error) throw new Error(`${c.clave} no entra: ${error.message}`);
  const { data: f } = await cliente.auth.mfa.listFactors();
  const v = await cliente.auth.mfa.challengeAndVerify({ factorId: f?.totp[0]?.id ?? "", code: await codigoDe(claves[c.clave]!, c.clave) });
  if (v.error) throw new Error(`${c.clave} no pasa su código: ${v.error.message}`);
  return cliente;
}

/** Lo que dice la base del paciente, con la llave secreta: lo aceptado, lo pagado vigente y el saldo, en centavos */
async function saldoEnLaBase(paciente: string) {
  const aceptados = await n.leer<{ id: string }>("presupuestos", `select=id&paciente_id=eq.${paciente}&estado=eq.aceptado`);
  const partidas = aceptados.length
    ? await n.leer<{ precio: number; descuento: number }>("partidas", `select=precio,descuento&presupuesto_id=in.(${aceptados.map((a) => a.id).join(",")})`)
    : [];
  const pagos = await n.leer<{ monto: number }>("pagos", `select=monto&paciente_id=eq.${paciente}&cancelado_en=is.null`);
  const aceptado = partidas.reduce((s, x) => s + centavosDeLaBase(x.precio) - centavosDeLaBase(x.descuento), 0);
  const pagado = pagos.reduce((s, x) => s + centavosDeLaBase(x.monto), 0);
  return { aceptado, pagado, saldo: aceptado - pagado };
}

/** Desde la agenda: Pacientes → el paciente de la prueba → su ficha → «Cuenta» */
async function abrirCuenta(p: Page) {
  await p.getByRole("button", { name: /^Pacientes/ }).first().click();
  await p.getByRole("combobox", { name: /Buscar paciente/ }).fill("Paciente de cobros");
  await p.locator(".pac-fila", { hasText: PACIENTE }).first().click();
  await p.locator(".pac-ficha", { hasText: PACIENTE }).waitFor();
  await p.getByRole("button", { name: "Cuenta", exact: true }).click();
  const cuenta = p.getByRole("dialog", { name: PACIENTE });
  await cuenta.waitFor();
  await cuenta.locator("[aria-busy='true']").waitFor({ state: "detached" });
  return cuenta;
}

/** Cierra las pantallas abiertas (la de más arriba primero) hasta volver a la agenda */
async function aLaAgenda(p: Page) {
  while ((await p.getByRole("dialog").count()) > 0) {
    await p.keyboard.press("Escape");
    await p.waitForTimeout(450);
  }
  await esperarAgenda(p);
}

async function main() {
  console.log("0. Preparando los usuarios de ejemplo y el paciente de la prueba…");
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  let [paciente] = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&nombre=eq.${encodeURIComponent(PACIENTE)}`);
  if (!paciente) {
    await n.insertar("pacientes", [{ empresa_id: EMPRESA_EJEMPLO, nombre: PACIENTE, telefono: "+520000002424", fecha_nacimiento: "1988-03-09" }]);
    [paciente] = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&nombre=eq.${encodeURIComponent(PACIENTE)}`);
  }
  const P = paciente!.id;
  const [norte] = await n.leer<{ id: string }>("sucursales", `select=id&${EMPRESA}&nombre=eq.Norte`);
  const NORTE = norte!.id;
  const catalogo = await n.leer<{ id: string; nombre: string; precio: number }>("servicios", `select=id,nombre,precio&${EMPRESA}&activo=eq.true`);
  const resina = catalogo.find((s) => s.nombre === "Resina")!;
  const limpieza = catalogo.find((s) => s.nombre === "Limpieza")!;
  const precioResina = centavosDeLaBase(resina.precio);
  const precioLimpieza = centavosDeLaBase(limpieza.precio);
  const descuentoResina = Math.round(precioResina * 0.1);
  const totalEsperado = precioResina - descuentoResina + precioLimpieza;
  const antes = await saldoEnLaBase(P);
  bien(`el paciente de la prueba: ${PACIENTE}; su saldo antes: ${pesos(antes.saldo)} (sus cobros se quedan de corrida en corrida)`);

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5190 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5190/";
  let navegador: Browser | null = null;
  const erroresDeConsola: string[] = [];
  try {
    navegador = await chromium.launch();

    // ── 1. La doctora arma el presupuesto ──
    console.log(`\n1. La Dra. Ferrer, en la PC (${base}), arma el presupuesto en Norte:`);
    const pF = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pF);
    pF.on("pageerror", (e) => erroresDeConsola.push(`doctora: ${e.message}`));
    await pF.goto(base);
    await entrar(pF, de("ferrer").correo, de("ferrer").contrasena);
    claves.ferrer = await inscribir(pF, "ferrer");
    await pF.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor(); // atiende en Centro y en Norte
    await pF.getByRole("button", { name: /^Norte/ }).click();
    await esperarAgenda(pF);
    exigir((await pF.getByRole("button", { name: "Caja", exact: true }).count()) === 0, "la doctora no ve «Caja» en la barra (D6)");
    let cuenta = await abrirCuenta(pF);
    exigir((await cuenta.getByRole("button", { name: "Cobrar", exact: true }).count()) === 0, "en la cuenta del paciente no ve «Cobrar»");
    await cuenta.getByRole("button", { name: "Nuevo presupuesto", exact: true }).click();
    const armar = cuenta.getByRole("form", { name: "Nuevo presupuesto" });
    await armar.getByLabel("Servicio 1").selectOption({ label: `Resina · ${pesos(precioResina)}` });
    await armar.getByLabel("Pieza").first().fill("16");
    await armar.getByLabel("Descuento").first().fill("10%");
    await armar.getByRole("button", { name: "Agregar otro servicio" }).click();
    await armar.getByLabel("Servicio 2").selectOption({ label: `Limpieza · ${pesos(precioLimpieza)}` });
    exigir((await armar.locator(".presupuesto-gran-total dd").textContent()) === pesos(totalEsperado), `mientras se arma, el total dice ${pesos(totalEsperado)}`);
    await medidas(pF, "Armar un presupuesto, en 1280");
    await captura(pF, "1-armar.png");
    await armar.getByRole("button", { name: "Guardar el presupuesto" }).click();
    await cuenta.locator(".presupuesto-estado[data-estado='propuesto']").waitFor();
    const [nuevo] = await n.leer<{ id: string; estado: string; doctor_id: string; version: number }>(
      "presupuestos",
      `select=id,estado,doctor_id,version&paciente_id=eq.${P}&order=creado_en.desc&limit=1`,
    );
    const PR = nuevo!.id;
    const partidas = await n.leer<{ orden: number; servicio: string; pieza: number | null; precio: number; descuento: number }>(
      "partidas",
      `select=orden,servicio,pieza,precio,descuento&presupuesto_id=eq.${PR}&order=orden`,
    );
    exigir(
      partidas.length === 2 && partidas[0]!.servicio === "Resina" && partidas[0]!.pieza === 16 && centavosDeLaBase(partidas[0]!.precio) === precioResina
        && centavosDeLaBase(partidas[0]!.descuento) === descuentoResina && partidas[1]!.servicio === "Limpieza" && partidas[1]!.pieza === null,
      "la base guardó las dos partidas con el precio del catálogo y el 10 % en pesos",
      JSON.stringify(partidas),
    );
    exigir(nuevo?.estado === "propuesto" && nuevo.version === 1, "y el presupuesto nace propuesto, en su versión 1");
    exigir((await cuenta.locator(".presupuesto-gran-total dd").textContent()) === pesos(totalEsperado), `la hoja del presupuesto dice el total de la base: ${pesos(totalEsperado)}`);
    await medidas(pF, "El presupuesto propuesto, en 1280");
    await captura(pF, "2-presupuesto-propuesto.png");
    const apiF = await sesionAal2(de("ferrer"));
    const cobroDeLaDoctora = await apiF.rpc("registrar_pago", { p_paciente: P, p_sucursal: NORTE, p_monto: "10.00", p_metodo: "efectivo" });
    exigir(cobroDeLaDoctora.error?.code === "42501", `por la API, la base no deja cobrar a la doctora (${cobroDeLaDoctora.error?.code ?? "entró"})`);
    await pF.close();

    // ── 2. Recepción recoge la firma y cobra ──
    console.log("\n2. Recepción de Norte, en la PC, recoge la firma del paciente y cobra:");
    const pN = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pN);
    pN.on("pageerror", (e) => erroresDeConsola.push(`recepción: ${e.message}`));
    await pN.goto(base);
    await entrar(pN, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pN, "norte");
    await esperarAgenda(pN);
    exigir(await pN.getByRole("button", { name: "Caja", exact: true }).isVisible(), "recepción ve «Caja» en la barra");
    cuenta = await abrirCuenta(pN);
    exigir((await cuenta.getByRole("button", { name: "Nuevo presupuesto", exact: true }).count()) === 0, "recepción no arma presupuestos (D6)");
    await cuenta.locator(".exp-fila", { hasText: "Propuesto" }).first().click();
    const aceptar = cuenta.getByRole("form", { name: "Aceptar el presupuesto" });
    await aceptar.waitFor();
    exigir((await aceptar.getByLabel("Nombre completo").inputValue()) === PACIENTE, "la firma empieza con el nombre del paciente");
    await firmarEn(pN, aceptar.locator(".firma-lienzo"));
    await captura(pN, "3-firma-del-paciente.png");
    await aceptar.getByRole("button", { name: "Guardar la aceptación" }).click();
    await cuenta.locator(".presupuesto-estado[data-estado='aceptado']").waitFor();
    const [aceptado] = await n.leer<{ estado: string; aceptado_por: string }>("presupuestos", `select=estado,aceptado_por&id=eq.${PR}`);
    const [firma] = await n.leer<{ quien: string; nombre: string; huella: string; recogida_por: string }>(
      "presupuesto_firmas",
      `select=quien,nombre,huella,recogida_por&presupuesto_id=eq.${PR}`,
    );
    exigir(aceptado?.estado === "aceptado" && aceptado.aceptado_por === de("norte").usuario_id, "queda aceptado, y la base anota que recepción recogió la firma");
    exigir(firma?.quien === "paciente" && firma.nombre === PACIENTE && /^[0-9a-f]{64}$/.test(firma.huella) && firma.recogida_por === de("norte").usuario_id, "la firma, con su huella SHA-256 que calculó la base");
    await cuenta.locator(".presupuesto-firma img").waitFor();
    exigir(await cuenta.locator(".presupuesto-firma img").isVisible(), "y la hoja enseña la firma");
    await medidas(pN, "El presupuesto aceptado, en 1280");
    await captura(pN, "4-presupuesto-aceptado.png");

    const cobrar = async (monto: string, metodo: "Efectivo" | "Tarjeta", referencia?: string) => {
      await cuenta.getByRole("button", { name: /^(Cobrar|Cobrar un abono)$/ }).first().click();
      const forma = cuenta.getByRole("form", { name: "Cobrar" });
      await forma.waitFor();
      await forma.getByLabel("Cuánto paga").fill(monto);
      await forma.getByRole("radio", { name: metodo }).check();
      if (referencia) await forma.getByLabel(/Autorización/).fill(referencia);
      exigir((await forma.getByLabel("A qué presupuesto se abona").inputValue()) === PR, `el cobro de ${monto} va de entrada al presupuesto recién aceptado`);
      await forma.getByRole("button", { name: "Cobrar", exact: true }).click();
      await cuenta.locator(".recibo").waitFor();
      return cuenta.locator(".recibo");
    };
    let recibo = await cobrar("500", "Efectivo");
    exigir((await recibo.locator(".recibo-monto").textContent()) === "$500.00", "el recibo dice $500.00");
    await medidas(pN, "El recibo, en 1280");
    await captura(pN, "5-recibo.png");
    recibo = await cobrar("300", "Tarjeta", "Aut. 112233 (ejemplo)");
    exigir((await recibo.textContent())?.includes("Tarjeta · Aut. 112233 (ejemplo)") === true, "el de tarjeta, con su autorización");
    recibo = await cobrar("50", "Efectivo");
    await recibo.getByRole("button", { name: "Cancelar este cobro" }).click();
    await recibo.getByLabel("¿Por qué se cancela?").fill(MOTIVO);
    await recibo.getByRole("button", { name: "Cancelar el cobro", exact: true }).click();
    await cuenta.locator(".recibo[data-cancelado]").waitFor();
    exigir((await cuenta.locator(".recibo-cancelado").textContent())?.includes(MOTIVO) === true, "el de 50 se cancela con su motivo, y su recibo lo dice");
    await captura(pN, "6-recibo-cancelado.png");
    const cobros = await n.leer<{ id: string; folio: number; monto: number; metodo: string; corte_id: string; cancelado_en: string | null; motivo_cancelacion: string | null; recibio: string }>(
      "pagos",
      `select=id,folio,monto,metodo,corte_id,cancelado_en,motivo_cancelacion,recibio&presupuesto_id=eq.${PR}&order=folio`,
    );
    exigir(
      cobros.length === 3 && cobros[1]!.folio === cobros[0]!.folio + 1 && cobros[2]!.folio === cobros[1]!.folio + 1 && cobros.every((c) => c.recibio === "Recepción Norte (ficticia)"),
      `los tres cobros, con folios seguidos de Norte (${cobros.map((c) => c.folio).join(", ")}) y quién los recibió`,
    );
    exigir(cobros[2]?.cancelado_en !== null && cobros[2]?.motivo_cancelacion === MOTIVO, "el cancelado se queda en la base, con su motivo");
    const despues = await saldoEnLaBase(P);
    exigir(despues.saldo === antes.saldo + totalEsperado - 80000, `el saldo sube lo aceptado y baja lo vigente: ${pesos(antes.saldo)} + ${pesos(totalEsperado)} − $800.00 = ${pesos(despues.saldo)}`);
    exigir((await cuenta.locator(".cuenta-saldo .agenda-cifra-valor").textContent()) === saldoEnPalabras(despues.saldo).texto, `y la pantalla dice el de la base: «${saldoEnPalabras(despues.saldo).texto}»`);

    // ── 4. El recibo en el papel ──
    console.log("\n3. El recibo, como sale al imprimir:");
    await cuenta.locator(".exp-fila", { hasText: "$500.00" }).first().click();
    await cuenta.locator(".recibo .recibo-monto", { hasText: "$500.00" }).waitFor();
    await pN.emulateMedia({ media: "print" });
    const visibles = await pN.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".agenda-barra, .recibo-acciones, .exp-lista-col, .recibo-monto")].map((e) => ({
        clase: e.className,
        ve: getComputedStyle(e).visibility === "visible" && getComputedStyle(e).display !== "none",
      })),
    );
    exigir(
      visibles.filter((v) => v.clase.includes("recibo-monto")).every((v) => v.ve) && visibles.filter((v) => !v.clase.includes("recibo-monto")).every((v) => !v.ve),
      "al imprimir, en el papel va solo el recibo: sin la barra, la lista ni los botones",
      JSON.stringify(visibles),
    );
    await captura(pN, "7-recibo-impreso.png");
    await pN.emulateMedia({ media: "screen" });

    // ── 3. La caja: el corte cuadra ──
    console.log("\n4. Recepción abre «Caja» y cierra el corte de Norte:");
    await aLaAgenda(pN);
    await pN.getByRole("button", { name: "Caja", exact: true }).click();
    const caja = pN.getByRole("dialog", { name: "Caja de Norte" });
    await caja.waitFor();
    await caja.locator("[aria-busy='true']").waitFor({ state: "detached" });
    const CORTE = cobros[0]!.corte_id;
    const delCorte = await n.leer<{ monto: number; metodo: string; cancelado_en: string | null }>("pagos", `select=monto,metodo,cancelado_en&corte_id=eq.${CORTE}`);
    const suma = (m: string) => delCorte.filter((c) => c.metodo === m && !c.cancelado_en).reduce((s, c) => s + centavosDeLaBase(c.monto), 0);
    const cifra = async (etiqueta: string) => (await caja.locator(".agenda-cifra", { hasText: etiqueta }).locator(".agenda-cifra-valor").textContent()) ?? "";
    exigir(
      (await cifra("en efectivo")) === pesos(suma("efectivo")) && (await cifra("con tarjeta")) === pesos(suma("tarjeta")) && (await cifra("por transferencia")) === pesos(suma("transferencia")),
      `las cifras del corte abierto son la suma de sus cobros vigentes: ${pesos(suma("efectivo"))} en efectivo, ${pesos(suma("tarjeta"))} con tarjeta`,
    );
    exigir((await caja.locator(".exp-fila[data-cancelado]").count()) >= 1, "el cobro cancelado se queda a la vista, tachado");
    await medidas(pN, "La caja con el corte abierto, en 1280");
    await captura(pN, "8-caja.png");
    await caja.getByLabel("Efectivo que contaste").fill(aTexto(suma("efectivo")));
    await caja.getByRole("button", { name: "Cerrar el corte", exact: true }).click();
    await caja.locator(".corte-resultado").waitFor();
    exigir((await caja.locator(".corte-resultado").textContent()) === "Cuadra", "contando justo lo cobrado en efectivo, el corte cuadra");
    const [cerrado] = await n.leer<{ cerrado_en: string | null; efectivo: number; tarjeta: number; diferencia: number; cerro: string }>(
      "cortes",
      `select=cerrado_en,efectivo,tarjeta,diferencia,cerro&id=eq.${CORTE}`,
    );
    exigir(
      !!cerrado?.cerrado_en && centavosDeLaBase(cerrado.efectivo) === suma("efectivo") && centavosDeLaBase(cerrado.tarjeta) === suma("tarjeta") && centavosDeLaBase(cerrado.diferencia) === 0
        && cerrado.cerro === "Recepción Norte (ficticia)",
      "la base lo cerró con sus sumas, la diferencia en cero y quién lo cerró",
      JSON.stringify(cerrado ?? null),
    );
    await medidas(pN, "El corte cerrado, en 1280");
    await captura(pN, "9-corte-cerrado.png");
    const apiN = await sesionAal2(de("norte"));
    const tarde = await apiN.rpc("cancelar_pago", { p_pago: cobros[0]!.id, p_motivo: "Tarde (ejemplo)" });
    exigir(tarde.error?.code === "55000", `cerrado el corte, sus cobros ya no se cancelan (${tarde.error?.code ?? "se canceló"})`);
    const otro = await apiN.rpc("registrar_pago", { p_paciente: P, p_sucursal: NORTE, p_monto: "1.00", p_metodo: "efectivo" });
    exigir(!!otro.data?.[0] && otro.data[0].corte_id !== CORTE && otro.data[0].folio === cobros[2]!.folio + 1, "el siguiente cobro abre otro corte, y el folio de Norte sigue");

    // ── 5. Las medidas en la tableta y el teléfono ──
    console.log("\n5. Las medidas en la tableta y el teléfono:");
    await aLaAgenda(pN);
    for (const [ancho, alto] of [[1194, 834], [390, 844]] as const) {
      await pN.setViewportSize({ width: ancho, height: alto });
      await pN.waitForTimeout(400);
      await pN.getByRole("button", { name: "Caja", exact: true }).click();
      await pN.getByRole("dialog", { name: "Caja de Norte" }).locator("[aria-busy='true']").waitFor({ state: "detached" });
      await medidas(pN, `La caja, en ${ancho} × ${alto}`);
      await captura(pN, `10-${ancho}-caja.png`);
      await aLaAgenda(pN);
      cuenta = await abrirCuenta(pN);
      await medidas(pN, `La cuenta, en ${ancho} × ${alto}`);
      await captura(pN, `11-${ancho}-cuenta.png`);
      await cuenta.locator(".exp-fila", { hasText: "Aceptado" }).first().click();
      await cuenta.locator(".presupuesto").waitFor();
      await medidas(pN, `El presupuesto aceptado, en ${ancho} × ${alto}`);
      await captura(pN, `12-${ancho}-presupuesto.png`);
      await cuenta.getByRole("button", { name: "Cobrar un abono" }).click();
      await cuenta.getByRole("form", { name: "Cobrar" }).waitFor();
      await medidas(pN, `Cobrar, en ${ancho} × ${alto}`);
      await captura(pN, `13-${ancho}-cobrar.png`);
      await cuenta.getByRole("form", { name: "Cobrar" }).getByRole("button", { name: "Cancelar", exact: true }).click();
      await cuenta.locator(".exp-fila", { hasText: "cancelado" }).first().click();
      await cuenta.locator(".recibo").waitFor();
      await medidas(pN, `El recibo cancelado, en ${ancho} × ${alto}`);
      await captura(pN, `14-${ancho}-recibo.png`);
      await aLaAgenda(pN);
    }

    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en las páginas", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
  }

  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)}. Lo del dinero no se borra: se queda en el paciente de la prueba hasta el reinicio de la demo.`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
