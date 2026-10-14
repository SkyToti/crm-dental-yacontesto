/**
 * La prueba de punta a punta de la subfase 1.6, contra el proyecto de la nube (CRM-DENTAL, datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e:expediente
 *
 * 1. En pantalla (Playwright, 1280 × 800, la PC de la clínica), la Dra. Ruiz abre el expediente desde la ficha del
 *    paciente de la prueba: guarda una sección de la historia, anota la 16 en el odontograma (caries por tratar y luego
 *    restaurada), escribe una nota y la cierra con la firma del paciente (el ratón de Playwright firma en el lienzo) y su
 *    código recién tecleado; guarda un consentimiento con la firma del paciente y la de un testigo. Ya cerrada, la nota
 *    no se edita ni por la API.
 * 2. Las medidas (sin desborde y letra de 11 px o más) de cada pestaña en 1280, 1194 y 390. Van enseguida: la sesión se
 *    cierra sola a los 5 minutos sin uso, y lo que sigue tarda más.
 * 3. Lo que solo se prueba en la nube: que volver a teclear el código renueva su hora en el token («amr»); que con un
 *    código de hace más de 2 minutos la base no cierra; que Storage no deja subir a recepción, ni sobrescribir, ni
 *    bajar a quien no abrió el expediente, y que ni la llave secreta borra una firma.
 * 4. La dueña, en otro navegador, ve en «Quién lo abrió» la visita de la doctora con las cuatro partes (y sus medidas en
 *    los tres anchos). Recepción no ve el botón «Expediente», y la API le dice que no.
 *
 * Lo del expediente en la nube ya no se borra (por diseño): el paciente de la prueba, «Paciente del expediente
 * (ficticio)», junta una nota, un consentimiento y unas marcas por corrida. Lo da de alta la llave secreta (sin autor),
 * así ninguna limpieza de las otras pruebas lo toca. No va dentro de `pnpm check`: necesita la nube y la llave secreta.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { createServer } from "vite";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { guardarCredenciales, prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import { rutaDeFirma } from "@crm/dominio/expediente";
import { avisoSinTapar, bien, capturas, clienteDeLaApi, codigoDe, entrar, esperarAgenda, exigir, fallas, firmarEn, inscribir as inscribirCon, medidas, type ClienteApi } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.6/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const nuevoCliente = () => clienteDeLaApi(n.url, process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const PACIENTE = "Paciente del expediente (ficticio)";
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const claves: Record<string, string> = {};

/** El momento en que cada sesión de la API tecleó su código por última vez */
const ultimoCodigo: Record<string, number> = {};

/** El «amr» del token: cada forma de entrar con su hora (segundos) */
function amrDe(token: string): { method: string; timestamp: number }[] {
  return JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()).amr ?? [];
}

/** Una sesión de la API con el segundo factor, con el factor que ya inscribió en pantalla si lo hay */
async function sesionAal2(c: Credencial, nombre = c.clave): Promise<ClienteApi> {
  const cliente = nuevoCliente();
  const { error } = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
  if (error) throw new Error(`${c.clave} no entra: ${error.message}`);
  if (!claves[c.clave]) {
    const { data, error: e } = await cliente.auth.mfa.enroll({ factorType: "totp", issuer: "CRM YaContesto", friendlyName: "Prueba de punta a punta" });
    if (e || !data) throw new Error(`${c.clave} no inscribe su factor: ${e?.message}`);
    claves[c.clave] = data.totp.secret;
    const v = await cliente.auth.mfa.challengeAndVerify({ factorId: data.id, code: await codigoDe(data.totp.secret, c.clave) });
    if (v.error) throw new Error(`${c.clave} no verifica su factor: ${v.error.message}`);
  } else {
    await volverAIdentificarse(cliente, c.clave);
  }
  ultimoCodigo[nombre] = Date.now();
  return cliente;
}

async function volverAIdentificarse(cliente: ClienteApi, clave: string) {
  const { data: f } = await cliente.auth.mfa.listFactors();
  const v = await cliente.auth.mfa.challengeAndVerify({ factorId: f?.totp[0]?.id ?? "", code: await codigoDe(claves[clave]!, clave) });
  if (v.error) throw new Error(`${clave} no pasa su código: ${v.error.message}`);
}

/** Un código que vale al menos 10 s más (si su paso de 30 s está por acabar, espera al siguiente) */
async function codigoQueDura(clave: string, quien: string): Promise<string> {
  const resta = 30 - ((Date.now() / 1000) % 30);
  if (resta < 10) await espera(resta * 1000 + 200);
  return codigoDe(clave, quien);
}

const tokenDe = async (cliente: ClienteApi) => (await cliente.auth.getSession()).data.session!.access_token;

/** Un PNG de 1 × 1 (una firma de mentira para las pruebas de Storage por la API) */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const blobPng = () => new Blob([PNG], { type: "image/png" });

/** Desde la agenda: Pacientes → buscar al paciente de la prueba → su ficha */
async function abrirFicha(p: Page) {
  await p.getByRole("button", { name: /^Pacientes/ }).first().click();
  await p.getByRole("combobox", { name: /Buscar paciente/ }).fill("Paciente del expediente");
  await p.locator(".pac-fila", { hasText: PACIENTE }).first().click();
  await p.locator(".pac-ficha", { hasText: PACIENTE }).waitFor();
}

async function main() {
  const inicio = new Date();
  console.log("0. Preparando los usuarios de ejemplo y el paciente de la prueba…");
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  let [paciente] = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&nombre=eq.${encodeURIComponent(PACIENTE)}`);
  if (!paciente) {
    await n.insertar("pacientes", [{ empresa_id: EMPRESA_EJEMPLO, nombre: PACIENTE, telefono: "+520000001616", fecha_nacimiento: "1990-05-17" }]);
    [paciente] = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&nombre=eq.${encodeURIComponent(PACIENTE)}`);
  }
  const P = paciente!.id;
  const [centro] = await n.leer<{ id: string }>("sucursales", `select=id&${EMPRESA}&nombre=eq.Centro`);
  const CENTRO = centro!.id;
  bien(`el paciente de la prueba: ${PACIENTE} (su expediente se queda de corrida en corrida)`);

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5197 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5197/";
  let navegador: Browser | null = null;
  const erroresDeConsola: string[] = [];
  try {
    navegador = await chromium.launch();

    // ── 1. La doctora, en pantalla ──
    console.log(`\n1. En pantalla (${base}), la Dra. Ruiz en la PC (1280 × 800):`);
    const pR = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pR);
    pR.on("pageerror", (e) => erroresDeConsola.push(`ruiz: ${e.message}`));
    await pR.goto(base);
    await entrar(pR, de("ruiz").correo, de("ruiz").contrasena);
    claves.ruiz = await inscribir(pR, "ruiz");
    await esperarAgenda(pR);
    await abrirFicha(pR);
    await pR.getByRole("button", { name: "Expediente", exact: true }).click();
    await pR.getByRole("heading", { name: PACIENTE, level: 1 }).waitFor();
    exigir(await pR.getByRole("tab", { name: "Notas" }).isVisible(), "el expediente crece desde su ficha, con sus pestañas: Notas, Historia clínica, Odontograma y Consentimientos");
    exigir((await pR.getByRole("tab", { name: "Quién lo abrió" }).count()) === 0, "la doctora no ve «Quién lo abrió»: es del dueño");
    await pR.locator(".exp-cuenta").first().filter({ hasNotText: "Abriendo" }).waitFor();
    await captura(pR, "1-notas-1280.png");

    // Historia: una sección
    await pR.getByRole("tab", { name: "Historia clínica" }).click();
    await pR.locator(".exp-secciones").waitFor();
    const versionAntes = await pR.locator(".exp-seccion", { hasText: "Motivo de la consulta" }).locator(".exp-seccion-meta").textContent().catch(() => null);
    await pR.getByRole("button", { name: /^(Llenar|Corregir): Motivo de la consulta/ }).click();
    const motivo = `Le duele al masticar del lado derecho (ficticio, corrida ${inicio.toISOString().slice(11, 19)})`;
    await pR.getByLabel("Motivo de la consulta", { exact: true }).fill(motivo);
    await pR.getByRole("button", { name: "Guardar la sección" }).click();
    await pR.locator(".agenda-aviso", { hasText: "Se guardó «Motivo de la consulta y padecimiento actual»" }).waitFor();
    const seccion = pR.locator(".exp-seccion", { hasText: "Motivo de la consulta" });
    await seccion.locator(".exp-seccion-resumen", { hasText: motivo }).waitFor();
    exigir(true, `guarda «Motivo de la consulta»: ${(await seccion.locator(".exp-seccion-meta").textContent())?.split(" · ")[0]} (antes: ${versionAntes?.split(" · ")[0] ?? "sin guardar"})`);
    await captura(pR, "2-historia-1280.png");

    // Odontograma: la 16
    await pR.getByRole("tab", { name: "Odontograma" }).click();
    await pR.locator(".odontograma svg").waitFor();
    exigir((await pR.locator(".odo-pieza").count()) === 32, "el odontograma de un adulto empieza en la dentición permanente: 32 piezas");
    await pR.getByRole("tab", { name: "Mixta" }).click();
    exigir((await pR.locator(".odo-pieza").count()) === 52, "en la mixta, las 52: permanentes y temporales (51 a 85)");
    await pR.getByRole("tab", { name: "Permanente" }).click();
    await pR.locator('.odo-pieza[data-pieza="16"]').click();
    const oclusal16 = pR.locator('.odo-pieza[data-pieza="16"] [data-cara="oclusal"]');
    const anotar = async (hallazgo: string, estado: string) => {
      await pR.getByLabel("Hallazgo").selectOption({ label: hallazgo });
      await pR.getByLabel("Dónde").selectOption({ label: "oclusal" });
      await pR.locator(".exp-estado .opcion", { hasText: estado }).click();
      await pR.getByRole("button", { name: "Anotar en la 16" }).click();
      await pR.locator(".agenda-aviso", { hasText: `Se anotó ${hallazgo}` }).waitFor();
    };
    await anotar("caries", "por tratar");
    exigir((await oclusal16.getAttribute("fill")) === "#c4412f", "anota caries por tratar en la 16 oclusal: se pinta de rojo");
    await anotar("restauración", "realizado");
    exigir((await oclusal16.getAttribute("fill")) === "#2f5fb3", "la restaura: la misma cara, ahora en azul");
    await captura(pR, "3-odontograma-1280.png");

    // Notas: escribir, guardar el borrador, cerrar con la firma del paciente y el código
    await pR.getByRole("tab", { name: "Notas" }).click();
    await pR.getByRole("button", { name: "Nueva nota" }).click();
    const actividad = `Revisión y restauración de la 16 (ficticia, ${inicio.toISOString().slice(11, 19)})`;
    await pR.getByLabel("Actividad realizada (9.3.1)").fill(actividad);
    await pR.getByLabel("Evolución y actualización del cuadro clínico (9.3.2)").fill("Sin dolor después de la restauración. Control en seis meses (ficticio).");
    await pR.getByLabel("Tensión arterial (9.3.3)").fill("120/80");
    // Después de guardar, la lista de notas tarda en llegar (en el iPad, con la red de la clínica). Aquí la respuesta de la
    // lectura que sigue a un guardado se entrega tarde a propósito (el servidor contesta enseguida) y la doctora no la
    // espera:
    //  - si llega con el panel de cerrar abierto, el panel y la firma a medio trazo se quedan (hasta 1.7, el editor de la
    //    nota nueva se cambiaba por el del borrador y se los llevaba);
    //  - si llega cuando la nota ya se cerró, no la revive como borrador: solo vale la lectura más reciente.
    let frenada = null as { ms: number; llego: () => void } | null;
    const frenarLaSiguiente = (ms: number) => new Promise<void>((llego) => (frenada = { ms, llego }));
    const lecturaDeNotas = "**/rest/v1/rpc/leer_notas*";
    await pR.route(lecturaDeNotas, async (r) => {
      const f = frenada;
      frenada = null;
      if (!f) return r.continue();
      const respuesta = await r.fetch();
      await espera(f.ms);
      await r.fulfill({ response: respuesta });
      f.llego();
    });
    const primera = frenarLaSiguiente(1500);
    await pR.getByRole("button", { name: "Guardar borrador" }).click();
    await pR.locator(".agenda-aviso", { hasText: "Se guardó el borrador" }).waitFor();
    await avisoSinTapar(pR, "El aviso del borrador, en 1280 × 800"); // no tapa «Cerrar la nota…» (la holgura, CRM-H1)
    await pR.getByRole("button", { name: "Cerrar la nota…" }).click();
    exigir((await pR.getByLabel("Nombre completo").inputValue()) === PACIENTE, "para cerrarla propone que firme el paciente, con su nombre");
    await firmarEn(pR, pR.locator(".exp-cerrar .firma-lienzo"));
    await primera;
    await pR.locator(".exp-fila", { hasText: actividad }).waitFor();
    await pR.waitForTimeout(500);
    exigir(
      await pR.locator(".exp-cerrar .firma-caja:not([data-vacia])").isVisible(),
      "guarda el borrador y, sin esperar la lista (llega 1.5 s tarde), abre «Cerrar la nota…» y el paciente firma: cuando la lista llega, el panel y la firma siguen ahí",
    );
    // Sigue escribiendo, guarda otra vez (esa respuesta llega 8 s tarde) y cierra sin esperarla. El código se saca antes,
    // con tiempo de sobra en su paso de 30 s, para que el cierre quepa en esos 8 s
    await pR.getByRole("button", { name: "Seguir escribiendo" }).click();
    await pR.getByLabel("Tensión arterial (9.3.3)").fill("118/76");
    const codigo = await codigoQueDura(claves.ruiz!, "ruiz");
    const segunda = frenarLaSiguiente(8000);
    await pR.getByRole("button", { name: "Guardar borrador" }).click();
    await pR.getByRole("button", { name: "Cerrar la nota…" }).click();
    await firmarEn(pR, pR.locator(".exp-cerrar .firma-lienzo"));
    await pR.getByLabel("Tu código, para cerrar la nota").fill(codigo);
    await captura(pR, "4-cerrar-nota-1280.png", { mask: [pR.locator(".campo-codigo")] });
    await pR.getByRole("button", { name: "Cerrar la nota", exact: true }).click();
    await pR.locator(".agenda-aviso", { hasText: "Se cerró la nota" }).waitFor({ timeout: 20_000 });
    await avisoSinTapar(pR, "El aviso de la nota cerrada, en 1280 × 800");
    const hoja = pR.locator("article.exp-hoja", { hasText: actividad });
    await hoja.locator(".exp-cierre", { hasText: "se identificó con su código" }).waitFor();
    await hoja.locator(".exp-firma-huella", { hasText: "huella comprobada" }).waitFor({ timeout: 15_000 });
    exigir((await hoja.locator("input, textarea").count()) === 0, "cerrada, la nota ya no tiene dónde escribir: trae la firma del paciente con su huella comprobada");
    await segunda;
    await pR.waitForTimeout(800);
    exigir(
      (await hoja.locator(".exp-cierre").isVisible()) && (await pR.locator("form.exp-editor").count()) === 0,
      "y la lectura de antes de cerrar, que llega 8 s tarde, no la revive como borrador",
    );
    await captura(pR, "5-nota-cerrada-1280.png");

    // Una nota que se guarda y se descarta enseguida: la lectura de su guardado, que llega 5 s tarde, no la revive
    await pR.getByRole("button", { name: "Nueva nota" }).click();
    await pR.getByLabel("Actividad realizada (9.3.1)").fill(`Para descartar enseguida (ficticia, ${inicio.toISOString().slice(11, 19)})`);
    await pR.getByLabel("Evolución y actualización del cuadro clínico (9.3.2)").fill("Se descarta sin esperar la lista (ficticio).");
    const tercera = frenarLaSiguiente(5000);
    await pR.getByRole("button", { name: "Guardar borrador" }).click();
    await pR.getByRole("button", { name: "Descartar el borrador" }).click();
    await pR.locator(".agenda-aviso", { hasText: "Se descartó el borrador" }).waitFor();
    await tercera;
    await pR.waitForTimeout(800);
    await pR.unroute(lecturaDeNotas);
    exigir(
      (await pR.locator("form.exp-editor").count()) === 0 && (await pR.locator(".exp-fila", { hasText: "Para descartar enseguida" }).count()) === 0,
      "un borrador guardado y descartado enseguida no regresa cuando llega tarde (5 s) la lectura de su guardado",
    );

    // Consentimiento: el paciente y un testigo firman; el doctor, con su código
    await pR.getByRole("tab", { name: "Consentimientos" }).click();
    await pR.getByRole("button", { name: "Nuevo consentimiento" }).click();
    const tratamiento = `Restauración de la 16 (ficticia, ${inicio.toISOString().slice(11, 19)})`;
    const formulario = pR.locator("form[aria-label='Nuevo consentimiento']");
    await formulario.getByLabel("Tratamiento que se autoriza").fill(tratamiento);
    await formulario.getByLabel(/^En qué consiste y para qué/).fill("Quitar la caries de la muela y rellenarla (ficticio).");
    await formulario.getByLabel(/^Molestias y riesgos/).fill("Sensibilidad unos días (ficticio).");
    await formulario.getByLabel(/^Beneficios esperados/).fill("Que deje de doler; casi siempre funciona (ficticio).");
    await formulario.getByLabel(/^Otras alternativas/).fill("Extraer la pieza (ficticio).");
    await formulario.getByLabel(/^Qué pasa sin tratamiento/).fill("La caries crece y puede llegar al nervio (ficticio).");
    await firmarEn(pR, formulario.locator(".exp-firmante").nth(0).locator(".firma-lienzo"));
    const testigo = formulario.locator(".exp-firmante").nth(1);
    await testigo.getByLabel("Nombre completo").fill("Testigo de la prueba (ficticio)");
    await firmarEn(pR, testigo.locator(".firma-lienzo"));
    await formulario.getByLabel("Tu código, para guardar el consentimiento").fill(await codigoDe(claves.ruiz, "ruiz"));
    await formulario.getByRole("button", { name: "Guardar el consentimiento" }).click();
    await pR.locator(".agenda-aviso", { hasText: "Se guardó el consentimiento" }).waitFor({ timeout: 20_000 });
    const carta = pR.locator("article.exp-carta", { hasText: tratamiento });
    await carta.waitFor();
    await carta.locator(".exp-firma-huella", { hasText: "huella comprobada" }).nth(1).waitFor({ timeout: 15_000 });
    // la base las da en el orden de su id, al azar: la pantalla pone primero al paciente (firmasEnOrden)
    const firmantes = await carta.locator(".exp-firma-nombre").allInnerTexts();
    exigir(
      firmantes.length === 2 && firmantes[0] === PACIENTE && firmantes[1] === "Testigo de la prueba (ficticio)",
      "guarda el consentimiento: la carta trae las cláusulas y las dos firmas, con su huella comprobada, primero la del paciente",
      `las firmas, en este orden: ${firmantes.join(" · ")}`,
    );
    await captura(pR, "6-consentimiento-1280.png");

    // ── Las medidas de cada pestaña, ya con lo de esta corrida (y antes de los 5 minutos sin uso que cierran la sesión) ──
    console.log("\n2. Las medidas de cada pestaña de la doctora:");
    for (const [ancho, alto] of [
      [1280, 800],
      [1194, 834],
      [390, 844],
    ] as const) {
      await pR.setViewportSize({ width: ancho, height: alto });
      await pR.waitForTimeout(400);
      for (const [pestana, archivo] of [
        ["Notas", "notas"],
        ["Historia clínica", "historia"],
        ["Odontograma", "odontograma"],
        ["Consentimientos", "consentimientos"],
      ] as const) {
        await pR.getByRole("tab", { name: pestana }).click();
        await pR.waitForTimeout(300);
        await medidas(pR, `${pestana} en ${ancho}`, { encimados: ".pantalla.expediente" });
        if (ancho !== 1280) await captura(pR, `8-${archivo}-${ancho}.png`);
      }
    }

    // ── Lo que solo se prueba en la nube ──
    console.log("\n3. Por la API, contra la nube:");
    const apiR = await sesionAal2(de("ruiz"), "ruiz-api");
    const t1 = amrDe(await tokenDe(apiR)).find((a) => a.method === "totp")!.timestamp;
    exigir(Math.abs(Date.now() / 1000 - t1) < 15, `el token trae en «amr» la hora del código recién tecleado (hace ${Math.round(Date.now() / 1000 - t1)} s)`);
    await espera(2000);
    await volverAIdentificarse(apiR, "ruiz");
    ultimoCodigo["ruiz-api"] = Date.now();
    const t2 = amrDe(await tokenDe(apiR)).find((a) => a.method === "totp")!.timestamp;
    exigir(t2 > t1, `volver a teclear el código renueva esa hora en el token (de ${t1} a ${t2})`);

    const notas = (await apiR.rpc("leer_notas", { p_paciente: P })).data ?? [];
    // el borrador de la prueba del código vencido que dejó una corrida que se cayó antes de descartarlo
    for (const sobra of notas.filter((x) => x.estado === "borrador" && x.texto.startsWith("Para probar el código vencido"))) {
      await apiR.rpc("descartar_nota", { p_nota: sobra.id });
    }
    const cerrada = notas.find((x) => (x.datos as Record<string, string>).actividad === actividad);
    exigir(!!cerrada && cerrada.estado === "cerrada" && (cerrada.firmas as unknown[]).length === 1, "en la base, la nota quedó cerrada con su firma");
    const edicion = await apiR.rpc("editar_nota", { p_nota: cerrada!.id, p_texto: "Otro texto" });
    exigir(edicion.error?.code === "P0001", "ni su autora la cambia por la API: «la nota está cerrada»", edicion.error?.message ?? "sin error");
    const odonto = (await apiR.rpc("leer_odontograma", { p_paciente: P })).data ?? [];
    const de16 = odonto.filter((e) => e.pieza === 16 && e.cara === "oclusal").sort((a, b) => a.orden - b.orden).slice(-2);
    const antes = de16[1] ? new Date(new Date(de16[1].registrado_en).getTime() - 1).toISOString() : null;
    const enLaFecha = antes ? (await apiR.rpc("leer_odontograma", { p_paciente: P, p_hasta: antes })).data ?? [] : [];
    exigir(
      de16[0]?.hallazgo === "caries" && de16[1]?.hallazgo === "restauracion" && enLaFecha.filter((e) => e.pieza === 16 && e.cara === "oclusal").at(-1)?.hallazgo === "caries",
      "el odontograma de un instante antes de la restauración trae la caries: se reconstruye en una fecha",
    );

    // Storage
    const borrador = (await apiR.rpc("escribir_nota", { p_paciente: P, p_sucursal: CENTRO, p_texto: "Para probar el código vencido (ficticio)." })).data!;
    const ruta = rutaDeFirma(EMPRESA_EJEMPLO, P, crypto.randomUUID());
    const subida = await apiR.storage.from("expediente").upload(ruta, blobPng(), { contentType: "image/png", upsert: false });
    exigir(!subida.error, "la doctora sube una imagen de firma a la carpeta del paciente", subida.error?.message);
    const encima = await apiR.storage.from("expediente").upload(ruta, blobPng(), { contentType: "image/png", upsert: true });
    exigir(!!encima.error, "pero no la sobrescribe", encima.error ? "" : "¡la sobrescribió!");
    // La Dra. Ferrer no debe haber abierto este expediente en los últimos 10 minutos (lo abre abajo, en cada corrida)
    const [suya] = await n.leer<{ en: string }>(
      "consultas",
      `select=en&paciente_id=eq.${P}&usuario_id=eq.${de("ferrer").usuario_id}&order=en.desc&limit=1`,
    );
    const hace = suya ? Date.now() - new Date(suya.en).getTime() : Infinity;
    if (hace < 600_000) {
      console.log(`   (la Dra. Ferrer abrió este expediente hace ${Math.round(hace / 1000)} s, en la corrida anterior: se espera a que pasen 10 minutos)`);
      await espera(600_000 - hace + 2000);
    }
    const apiF = await sesionAal2(de("ferrer"));
    const sinConsulta = await apiF.storage.from("expediente").download(ruta);
    exigir(!!sinConsulta.error, "otra doctora no la baja si no ha abierto ese expediente");
    await apiF.rpc("leer_notas", { p_paciente: P });
    const conConsulta = await apiF.storage.from("expediente").download(ruta);
    exigir(!conConsulta.error && !!conConsulta.data, "en cuanto abre las notas (su renglón en consultas), sí");
    const apiN = await sesionAal2(de("norte"));
    const deRecepcion = await apiN.storage.from("expediente").upload(rutaDeFirma(EMPRESA_EJEMPLO, P, crypto.randomUUID()), blobPng(), { contentType: "image/png" });
    exigir(!!deRecepcion.error, "recepción no sube al expediente");
    const leerRecepcion = await apiN.rpc("leer_notas", { p_paciente: P });
    exigir(leerRecepcion.error?.code === "42501", "ni lo lee: la API le contesta que no (42501)");
    const borrar = await fetch(`${n.url}/storage/v1/object/expediente`, {
      method: "DELETE",
      headers: { apikey: process.env.SUPABASE_SECRET_KEY!.trim(), "content-type": "application/json" },
      body: JSON.stringify({ prefixes: [ruta] }),
    });
    const sigue = await apiF.storage.from("expediente").download(ruta);
    exigir(!sigue.error, `ni la llave secreta borra una firma (Storage contestó ${borrar.status}) y la imagen sigue ahí`);

    // ── La dueña y recepción, en pantalla ──
    console.log("\n4. La dueña y recepción, en pantalla:");
    const pD = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pD);
    pD.on("pageerror", (e) => erroresDeConsola.push(`dueña: ${e.message}`));
    await pD.goto(base);
    await entrar(pD, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pD, "duena");
    await pD.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pD.getByRole("button", { name: /^Centro/ }).click();
    await esperarAgenda(pD);
    await abrirFicha(pD);
    await pD.getByRole("button", { name: "Expediente", exact: true }).click();
    await pD.getByRole("heading", { name: PACIENTE, level: 1 }).waitFor();
    await pD.locator(".exp-fila", { hasText: actividad }).waitFor();
    exigir((await pD.getByRole("button", { name: "Nueva nota" }).count()) === 0, "la dueña lee la nota cerrada, pero sin ficha de doctor no escribe");
    await pD.getByRole("tab", { name: "Quién lo abrió" }).click();
    const visita = pD.locator(".exp-visita", { hasText: "Dra. Elena Ruiz (ficticia)" }).first();
    await visita.waitFor();
    const texto = await visita.innerText();
    exigir(
      ["notas", "historia clínica", "odontograma", "consentimientos"].every((x) => texto.includes(x)),
      `ve quién abrió el expediente: «${texto.replace(/\s+/g, " ").trim()}»`,
    );
    await medidas(pD, "«Quién lo abrió» en 1280", { encimados: ".pantalla.expediente" });
    await captura(pD, "7-quien-lo-abrio-1280.png");
    for (const [ancho, alto] of [
      [1194, 834],
      [390, 844],
    ] as const) {
      await pD.setViewportSize({ width: ancho, height: alto });
      await pD.waitForTimeout(400);
      await medidas(pD, `«Quién lo abrió» en ${ancho}`, { encimados: ".pantalla.expediente" });
      await captura(pD, `7-quien-lo-abrio-${ancho}.png`);
    }

    const pN = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    pN.on("pageerror", (e) => erroresDeConsola.push(`norte: ${e.message}`));
    await pN.goto(base);
    await entrar(pN, de("norte").correo, de("norte").contrasena);
    if (claves.norte) {
      // ya inscribió su factor por la API (arriba): ahora solo su código
      await pN.getByRole("heading", { name: "Tu código" }).waitFor();
      await pN.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(claves.norte, "norte"));
      await pN.getByRole("button", { name: "Entrar", exact: true }).click();
    } else claves.norte = await inscribir(pN, "norte");
    await esperarAgenda(pN);
    await abrirFicha(pN);
    exigir((await pN.getByRole("button", { name: "Expediente", exact: true }).count()) === 0, "recepción ve la ficha del paciente, sin el botón «Expediente»");

    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en las páginas", erroresDeConsola.join(" | "));

    // El código de hace más de 2 minutos ya no cierra (la sesión de la API tecleó el suyo arriba)
    const falta = 125_000 - (Date.now() - ultimoCodigo["ruiz-api"]!);
    if (falta > 0) {
      console.log(`   (esperando ${Math.ceil(falta / 1000)} s a que el código de la sesión de la API cumpla 2 minutos)`);
      await espera(falta);
    }
    const tarde = await apiR.rpc("cerrar_nota", { p_nota: borrador });
    exigir(tarde.error?.code === "28000", "con el código de hace más de 2 minutos, la base no cierra la nota (28000)", tarde.error?.message ?? "¡la cerró!");
    await apiR.rpc("descartar_nota", { p_nota: borrador });
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
  }

  // ── Al final: lo que quedó en la base ──
  console.log("\n5. En la base, con la llave secreta:");
  const consultas = await n.leer<{ que: string }>("consultas", `select=que&paciente_id=eq.${P}&usuario_id=eq.${de("ruiz").usuario_id}&en=gte.${encodeURIComponent(inicio.toISOString())}`);
  exigir(
    ["historia", "notas", "odontograma", "consentimientos"].every((q) => consultas.some((c) => c.que === q)),
    `cada lectura de la doctora dejó su renglón en consultas: ${consultas.length} en esta corrida`,
  );
  const bitacora = await n.leer<{ tabla: string; antes: unknown; despues: unknown }>(
    "bitacora",
    `select=tabla,antes,despues&${EMPRESA}&tabla=like.clinico.*&en=gte.${encodeURIComponent(inicio.toISOString())}`,
  );
  exigir(
    bitacora.length > 0 && bitacora.every((b) => b.antes === null && b.despues === null),
    `lo clínico quedó en la bitácora sin su contenido: ${bitacora.length} renglones de ${[...new Set(bitacora.map((b) => b.tabla))].join(", ")}`,
  );

  guardarCredenciales({ preparados: new Date().toISOString(), usuarios: credenciales.map((c) => ({ ...c, totp: claves[c.clave] ?? null })) });
  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)}. El expediente de «${PACIENTE}» se queda: no se borra, por diseño.`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
