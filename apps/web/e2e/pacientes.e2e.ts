/**
 * La prueba de punta a punta de la subfase 1.3, contra el proyecto de la nube (CRM-DENTAL, datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e:pacientes
 *
 * 1. Sin el segundo factor (aal1), la búsqueda y los duplicados no dan nada, para ningún puesto.
 * 2. En pantalla, con Playwright (Chromium, 1280 × 800, como la PC de la clínica), recepción de Norte:
 *    abre «Pacientes», busca con errores y encuentra; abre una ficha y ve solo las citas de su sucursal; da de alta
 *    a un paciente pasando por el aviso de duplicado (teléfono) y por el error de la CURP; lo encuentra buscándolo
 *    con un error; lo edita y deshace; y la CURP repetida no se guarda. Después, las medidas en 1194 y en 390.
 * 3. El asistente de WhatsApp, con su factor: la API no le da la lista ni buscando, y en pantalla no ve «Pacientes».
 * 4. La dueña importa el archivo de ejemplo (semilla/importacion.ts: 562 renglones ficticios) como .xlsx: el ensayo
 *    dice 500 nuevos, 20 ya existían, 30 repetidos y 10 con errores, y cuadra; entran los 500, el reporte cuadra contra
 *    la base y la bitácora anota las 500 altas. El mismo archivo como CSV, otra vez: solo saldrían los 2 sin llave.
 *
 * No va dentro de `pnpm check`: necesita la nube y la llave secreta de .env.local. Prepara los usuarios de ejemplo
 * (contraseñas nuevas, sin factor) y antes de empezar borra lo que dejó la corrida anterior: los pacientes que dieron de
 * alta recepción de Norte y la dueña (los de la semilla no tienen autor), menos los que tienen expediente, que no se
 * borran (el del guion del día, 1.7). Al final se quedan, para verlos en la app.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page, type Route } from "playwright";
import { createServer } from "vite";
import { curpValida, normalizarNombre } from "@crm/dominio/pacientes";
import { archivoDeImportacion, comoCsv, comoXlsx } from "@crm/db/semilla/importacion";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { guardarCredenciales, prepararUsuariosDeEjemplo } from "@crm/db/semilla/usuarios";
import { avisoSinTapar, bien, capturas, clienteDeLaApi, codigoDe, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, medidas } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.3/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const nuevoCliente = () => clienteDeLaApi(n.url, process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;

/** Una CURP ficticia (armada con X) con su verificador: se prueba cada dígito hasta que cuadra */
function conVerificador(diecisiete: string): string {
  for (let d = 0; d <= 9; d++) if (curpValida(`${diecisiete}${d}`)) return `${diecisiete}${d}`;
  throw new Error(`no hay verificador para ${diecisiete}`);
}

interface Fila {
  id: string;
  nombre: string;
  telefono: string | null;
}

// Las tablas del expediente que apuntan a pacientes: lo suyo no se borra (1.6)
const TABLAS_DEL_EXPEDIENTE = new Set(["notas", "historia_clinica", "odontograma", "consentimientos", "firmas"]);

/**
 * Borra los pacientes del filtro, menos los que tienen expediente: lo del expediente no se borra (1.6), así que la base
 * no deja borrar a su paciente y dice cuál (23503: «Key (empresa_id, id)=(…, <paciente>) is still referenced from table
 * "notas"»), uno por vez. Esos se quedan. Es el paciente que el guion del día (1.7) da de alta como recepción de Norte,
 * con su nota cerrada. Devuelve cuántos se quedaron.
 */
async function borrarPacientesSinExpediente(filtro: string): Promise<number> {
  const seQuedan: string[] = [];
  for (;;) {
    const menos = seQuedan.length > 0 ? `&id=not.in.(${seQuedan.join(",")})` : "";
    try {
      await n.borrar("pacientes", `${filtro}${menos}`);
      return seQuedan.length;
    } catch (e) {
      const m = /\(empresa_id, id\)=\([^,]+, ([0-9a-f-]{36})\) is still referenced from table\W+(\w+)/.exec(String(e));
      if (!m || !TABLAS_DEL_EXPEDIENTE.has(m[2]!) || seQuedan.includes(m[1]!)) throw e;
      seQuedan.push(m[1]!);
    }
  }
}

/** Lo que muestra la lista de la pantalla ahora: sus nombres */
const nombresEnLista = (pagina: Page) => pagina.locator("#pac-lista .pac-fila-nombre").allTextContents();

/** Escribe en la búsqueda y espera a que la base conteste (la cuenta de arriba cambia) */
async function buscarEnPantalla(pagina: Page, texto: string) {
  const campo = pagina.getByRole("combobox", { name: /Buscar paciente/ });
  await campo.fill(texto);
  await pagina.locator(".pac-cuenta", { hasText: `«${texto.trim()}»` }).waitFor();
  await pagina.locator("#pac-lista[aria-busy='false']").waitFor();
  return nombresEnLista(pagina);
}

async function main() {
  console.log("0. Preparando los usuarios de ejemplo y quitando lo que dejó la corrida anterior…");
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  // Primero las citas de los usuarios de ejemplo: la prueba de la agenda (1.4) agenda a un paciente que da de alta recepción
  await n.borrar("citas", `${EMPRESA}&creada_por=in.(${credenciales.map((c) => c.usuario_id).join(",")})`);
  const conExpediente = await borrarPacientesSinExpediente(`${EMPRESA}&creado_por=in.(${de("norte").usuario_id},${de("duena").usuario_id})`);
  if (conExpediente > 0) console.log(`   Se quedan ${conExpediente} que dio de alta recepción y tienen expediente (los del guion del día).`);
  const claves: Record<string, string> = {};

  // Lo que la llave secreta ve de la empresa de ejemplo: contra esto se cuadra lo que ve cada puesto
  const pacientes = await n.leer<Fila>("pacientes", `select=id,nombre,telefono&${EMPRESA}&order=nombre_busqueda`);
  const sucursales = await n.leer<{ id: string; nombre: string }>("sucursales", `select=id,nombre&${EMPRESA}`);
  const norte = sucursales.find((s) => s.nombre === "Norte")!.id;
  const citas = await n.leer<{ paciente_id: string; sucursal_id: string }>("citas", `select=paciente_id,sucursal_id&${EMPRESA}`);
  // Alguien con citas en las dos sucursales: recepción de Norte debe ver solo las de Norte
  const conAmbas = pacientes.find((p) => {
    const suyas = citas.filter((c) => c.paciente_id === p.id);
    return suyas.some((c) => c.sucursal_id === norte) && suyas.some((c) => c.sucursal_id !== norte);
  })!;
  const citasEnNorte = citas.filter((c) => c.paciente_id === conAmbas.id && c.sucursal_id === norte).length;
  const citasEnTodas = citas.filter((c) => c.paciente_id === conAmbas.id).length;
  const conTelefono = pacientes.find((p) => p.telefono)!;
  console.log(`   La empresa de ejemplo tiene ${pacientes.length} pacientes; ${conAmbas.nombre} tiene ${citasEnTodas} citas, ${citasEnNorte} en Norte.`);

  // ── 1. Sin el segundo factor ──
  console.log("\n1. Con solo la contraseña (aal1), la búsqueda y los duplicados no dan nada:");
  for (const c of credenciales) {
    const cliente = nuevoCliente();
    const { error } = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
    if (error) {
      exigir(false, `${c.clave} entra con su contraseña`, error.message);
      continue;
    }
    const b = await cliente.rpc("buscar_pacientes", { p_empresa: EMPRESA_EJEMPLO, p_texto: "Gonzales" });
    const d = await cliente.rpc("posibles_duplicados", { p_empresa: EMPRESA_EJEMPLO, p_candidatos: [{ n: 1, nombre: "x", telefono: conTelefono.telefono }] });
    exigir(!b.error && b.data?.length === 0 && !d.error && d.data?.length === 0, `${c.nombre} (${c.puesto}), aal1: 0 en la búsqueda y 0 duplicados`, b.error?.message ?? d.error?.message ?? `${b.data?.length} y ${d.data?.length}`);
  }

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5198 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5198/";
  let navegador: Browser | null = null;
  try {
    navegador = await chromium.launch();
    const erroresDeConsola: string[] = [];

    // ── 2. Recepción de Norte, en la PC de la clínica ──
    console.log(`\n2. En pantalla (${base}), recepción de Norte en la PC (1280 × 800):`);
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: "America/Mexico_City" });
    const pagina = await contexto.newPage();
    seguir(pagina);
    pagina.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await pagina.goto(base);
    await entrar(pagina, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pagina, "norte");
    await esperarAgenda(pagina);

    await pagina.getByRole("button", { name: "Pacientes" }).click();
    const dialogo = pagina.getByRole("dialog", { name: "Pacientes" });
    await dialogo.waitFor();
    await pagina.locator("#pac-lista[aria-busy='false']").waitFor();
    exigir(!(await pagina.getByRole("button", { name: "Importar" }).isVisible()), "recepción no ve «Importar»: es del dueño");
    const cifra = await pagina.locator(".pac-lado .agenda-cifra-valor").textContent();
    exigir(cifra === pacientes.length.toLocaleString("es-MX"), `la cifra dice cuántos pacientes tiene la empresa: ${cifra}`, `debía ${pacientes.length}`);
    const primeros = await nombresEnLista(pagina);
    exigir(primeros.length === 50 && primeros.join() === pacientes.slice(0, 50).map((p) => p.nombre).join(), "la lista: los primeros 50, de la A a la Z (sin acentos: «Álvarez» va con la A)");
    exigir(await pagina.getByRole("combobox", { name: /Buscar paciente/ }).evaluate((e) => e === document.activeElement), "en la PC, el foco empieza en la búsqueda");
    await medidas(pagina, "Pacientes en 1280");
    await captura(pagina, "1-lista-1280.png");

    // La búsqueda que perdona errores: la hace la base
    const gonzalez = pacientes.filter((p) => normalizarNombre(p.nombre).includes("gonzalez")).length;
    let vistos = await buscarEnPantalla(pagina, "Gonzales");
    exigir(vistos.length === gonzalez && vistos.every((x) => normalizarNombre(x).includes("gonzalez")), `«Gonzales» encuentra a los ${gonzalez} González, y solo a ellos`, vistos.join(", "));
    await captura(pagina, "2-busca-gonzales.png");
    const hernandez = pacientes.filter((p) => normalizarNombre(p.nombre).includes("hernandez")).length;
    vistos = await buscarEnPantalla(pagina, "hernandes");
    exigir(vistos.length === hernandez && vistos.every((x) => normalizarNombre(x).includes("hernandez")), `«hernandes» encuentra a los ${hernandez} Hernández`, vistos.join(", "));
    const digitos = conTelefono.telefono!.slice(3);
    vistos = await buscarEnPantalla(pagina, `${digitos.slice(0, 3)} ${digitos.slice(3, 6)} ${digitos.slice(6)}`);
    exigir(vistos.join() === conTelefono.nombre, `por teléfono, escrito con espacios, encuentra a ${conTelefono.nombre}`, vistos.join(", "));

    // La ficha: sus citas, solo las de Norte
    const palabras = normalizarNombre(conAmbas.nombre).split(" ");
    vistos = await buscarEnPantalla(pagina, `${palabras.at(-1)} ${palabras[0]}`);
    const fila = vistos.indexOf(conAmbas.nombre);
    exigir(fila >= 0, `buscando «apellido nombre» al revés encuentra a ${conAmbas.nombre}`, vistos.join(", "));
    const campo = pagina.getByRole("combobox", { name: /Buscar paciente/ });
    for (let i = 0; i < fila; i++) await campo.press("ArrowDown");
    await campo.press("Enter");
    const ficha = pagina.getByRole("region", { name: `Ficha de ${conAmbas.nombre}` });
    await ficha.waitFor();
    await pagina.locator(".pac-ficha[aria-busy='false']").waitFor();
    const enFicha = await ficha.locator(".pac-cita").count();
    exigir(enFicha === citasEnNorte, `con las flechas y Enter abre su ficha: ${enFicha} citas, las de Norte (tiene ${citasEnTodas} en total)`);
    exigir(await ficha.getByText("Ves las citas de tus sucursales.").isVisible(), "y la ficha dice que solo ve las de sus sucursales");
    await captura(pagina, "3-ficha.png");

    // El alta: el aviso de duplicado por teléfono y el error de la CURP
    console.log("\n   El alta, con el aviso de duplicado:");
    await pagina.getByRole("button", { name: "Nuevo paciente" }).click();
    const formulario = pagina.getByRole("form", { name: "Nuevo paciente" });
    await formulario.waitFor();
    const nuevo = { nombre: "Valentina Ríos Prueba (ficticia)", telefono: "000 900 0001", curp: conVerificador("XIXX991231MNEXXX0") };
    await formulario.getByLabel("Nombre completo").fill(nuevo.nombre);
    const tel = formulario.getByLabel("Teléfono (celular)");
    await tel.fill(conTelefono.telefono!.slice(3));
    await tel.blur();
    await formulario.getByText(`${conTelefono.nombre} ya tiene este teléfono.`).waitFor();
    bien(`con el teléfono de ${conTelefono.nombre}, avisa que ya lo tiene`);
    await formulario.getByRole("button", { name: "Dar de alta" }).click();
    await formulario.getByText("Confirma que es otra persona").waitFor();
    bien("y no la da de alta hasta confirmar que es otra persona");
    await captura(pagina, "4-alta-duplicado.png");
    // La respuesta de la base llega 1.5 s tarde a propósito (en el iPad, con la red de la clínica): el aviso viejo se
    // queda hasta que llega, y entonces se quita. Antes la prueba esperaba 800 ms fijos y, con la base lenta, lo
    // encontraba todavía (la cadena del 13-oct: 53 de 54, y sola 54 de 54)
    const revisionDeDuplicados = "**/rest/v1/rpc/posibles_duplicados*";
    let llego: Promise<void> = Promise.resolve();
    const tarde = async (r: Route) => {
      llego = (async () => {
        const respuesta = await r.fetch();
        await new Promise((listo) => setTimeout(listo, 1500));
        await r.fulfill({ response: respuesta });
      })();
      await llego;
    };
    await pagina.route(revisionDeDuplicados, tarde);
    await tel.fill(nuevo.telefono);
    await tel.blur();
    const seQuito = await formulario
      .getByText("ya tiene este teléfono")
      .waitFor({ state: "hidden", timeout: 5_000 })
      .then(() => true, () => false);
    exigir(seQuito, "con un teléfono que nadie tiene, el aviso se quita (cuando contesta la base, aunque tarde 1.5 s)");
    await llego;
    await pagina.unroute(revisionDeDuplicados, tarde);
    await formulario.getByLabel("Fecha de nacimiento").fill("1999-12-31");
    const curp = formulario.getByLabel("CURP");
    await curp.fill(`${nuevo.curp.slice(0, 17)}${(Number(nuevo.curp[17]) + 1) % 10}`);
    await formulario.getByRole("button", { name: "Dar de alta" }).click();
    await formulario.getByText("El último dígito de la CURP no cuadra").waitFor();
    bien("con el dígito verificador equivocado, la CURP no pasa y dice por qué");
    await curp.fill(nuevo.curp.toLowerCase());
    await formulario.getByRole("button", { name: "Dar de alta" }).click();
    await pagina.getByRole("region", { name: `Ficha de ${nuevo.nombre}` }).waitFor();
    exigir(await pagina.getByText(`Se dio de alta a ${nuevo.nombre}.`).isVisible(), "la da de alta y abre su ficha, con el aviso");
    // El aviso no tapa «Agendar cita» ni nada más (la holgura, CRM-H1): en la PC, la tableta y el teléfono, en sus 6 s
    await avisoSinTapar(pagina, "El aviso del alta, en 1280 × 800");
    await captura(pagina, "5-alta-hecha.png");
    for (const [ancho, alto] of [[1194, 834], [390, 844]] as const) {
      await pagina.setViewportSize({ width: ancho, height: alto });
      await pagina.waitForTimeout(300);
      await avisoSinTapar(pagina, `El aviso del alta, en ${ancho} × ${alto}`);
    }
    await pagina.setViewportSize({ width: 1280, height: 800 });
    const [guardada] = await n.leer<{ id: string; telefono: string; curp: string; creado_por: string }>(
      "pacientes",
      `select=id,telefono,curp,creado_por&${EMPRESA}&nombre=eq.${encodeURIComponent(nuevo.nombre)}`,
    );
    exigir(
      guardada?.telefono === "+520009000001" && guardada.curp === nuevo.curp && guardada.creado_por === de("norte").usuario_id,
      "en la base: el teléfono en E.164, la CURP en mayúsculas y quién la dio de alta",
      JSON.stringify(guardada),
    );
    const enBitacora = await n.leer<{ usuario_id: string }>("bitacora", `select=usuario_id&${EMPRESA}&tabla=eq.public.pacientes&operacion=eq.alta&fila_id=eq.${guardada?.id}`);
    exigir(enBitacora.length === 1 && enBitacora[0]!.usuario_id === de("norte").usuario_id, "y la bitácora anota que la dio de alta recepción de Norte");

    vistos = await buscarEnPantalla(pagina, "balentina rios");
    exigir(vistos[0] === nuevo.nombre, "«balentina rios», con b, la encuentra primero", vistos.join(", "));

    // La edición, con Deshacer
    await pagina.getByRole("region", { name: `Ficha de ${nuevo.nombre}` }).getByRole("button", { name: "Editar sus datos" }).click();
    const edicion = pagina.getByRole("form", { name: `Editar a ${nuevo.nombre}` });
    await edicion.getByLabel("Teléfono (celular)").fill("000 900 0002");
    await edicion.getByRole("button", { name: "Guardar los cambios" }).click();
    await pagina.getByText(`Se guardaron los cambios de ${nuevo.nombre}.`).waitFor();
    const cambiado = await n.leer<{ telefono: string }>("pacientes", `select=telefono&id=eq.${guardada?.id}`);
    exigir(cambiado[0]?.telefono === "+520009000002", "la edición se guarda");
    await pagina.getByRole("button", { name: "Deshacer" }).click();
    await pagina.getByText("Se deshizo el cambio").waitFor();
    const deshecho = await n.leer<{ telefono: string }>("pacientes", `select=telefono&id=eq.${guardada?.id}`);
    exigir(deshecho[0]?.telefono === "+520009000001", "y «Deshacer» la deja como estaba");

    // La CURP repetida no se guarda
    await pagina.getByRole("button", { name: "Nuevo paciente" }).click();
    const otra = pagina.getByRole("form", { name: "Nuevo paciente" });
    await otra.getByLabel("Nombre completo").fill("Otra Persona Prueba (ficticia)");
    await otra.getByLabel("CURP").fill(nuevo.curp);
    await otra.getByLabel("CURP").blur();
    await otra.getByText(`Esta CURP ya es de ${nuevo.nombre}.`).waitFor();
    await otra.getByRole("button", { name: "Dar de alta" }).click();
    await pagina.waitForTimeout(1000);
    const repetidas = await n.contar("pacientes", `${EMPRESA}&curp=eq.${nuevo.curp}`);
    exigir(repetidas === 1, "la CURP repetida avisa de quién es y no se guarda");
    await captura(pagina, "6-curp-repetida.png");
    await otra.getByRole("button", { name: "Cancelar" }).click();

    // La tableta y el teléfono: la misma pantalla, medida
    await pagina.getByRole("combobox", { name: /Buscar paciente/ }).fill("");
    await pagina.setViewportSize({ width: 1194, height: 834 });
    await pagina.locator("#pac-lista[aria-busy='false']").waitFor();
    await medidas(pagina, "Pacientes en 1194 (la tableta)");
    await captura(pagina, "7-tableta-1194.png");
    await pagina.setViewportSize({ width: 390, height: 844 });
    await pagina.waitForTimeout(800);
    await medidas(pagina, "Pacientes en 390 (el teléfono)");
    await captura(pagina, "8-telefono-390.png");
    await pagina.locator("#pac-lista .pac-fila").first().click();
    await pagina.locator(".pac-ficha[aria-busy='false']").waitFor();
    exigir(!(await pagina.locator(".pac-lista-col").isVisible()), "en el teléfono, la ficha reemplaza a la lista");
    await medidas(pagina, "La ficha en 390");
    await captura(pagina, "9-ficha-390.png");
    await pagina.getByRole("button", { name: "‹ Todos" }).click();
    exigir(await pagina.locator(".pac-lista-col").isVisible(), "y «‹ Todos» regresa a la lista");
    await pagina.setViewportSize({ width: 1280, height: 800 });

    // ── 3. El asistente de WhatsApp ──
    console.log("\n3. El asistente de WhatsApp, con su factor:");
    const pAsistente = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX" })).newPage();
    seguir(pAsistente);
    pAsistente.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await pAsistente.goto(base);
    await entrar(pAsistente, de("asistente").correo, de("asistente").contrasena);
    claves.asistente = await inscribir(pAsistente, "asistente");
    await esperarAgenda(pAsistente);
    exigir(!(await pAsistente.getByRole("button", { name: "Pacientes" }).isVisible()), "en pantalla no ve «Pacientes»");
    await pAsistente.keyboard.press("/");
    await pAsistente.waitForTimeout(800);
    exigir(!(await pAsistente.getByRole("dialog", { name: "Pacientes" }).isVisible()), "y «/» no le abre nada");
    const api = nuevoCliente();
    await api.auth.signInWithPassword({ email: de("asistente").correo, password: de("asistente").contrasena });
    const { data: factores } = await api.auth.mfa.listFactors();
    const v = await api.auth.mfa.challengeAndVerify({ factorId: factores?.totp[0]?.id ?? "", code: await codigoDe(claves.asistente, "asistente") });
    const aal = (await api.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel;
    const lista = await api.from("pacientes").select("*", { count: "exact", head: true });
    const b = await api.rpc("buscar_pacientes", { p_empresa: EMPRESA_EJEMPLO, p_texto: "Gonzales" });
    const t = await api.rpc("buscar_pacientes", { p_empresa: EMPRESA_EJEMPLO, p_texto: conTelefono.telefono!.slice(3) });
    const d = await api.rpc("posibles_duplicados", { p_empresa: EMPRESA_EJEMPLO, p_candidatos: [{ n: 1, nombre: "x", telefono: conTelefono.telefono }] });
    exigir(!v.error && aal === "aal2", "entra a la API con su segundo factor (aal2)", v.error?.message ?? String(aal));
    exigir(lista.count === 0 && b.data?.length === 0 && t.data?.length === 0 && d.data?.length === 0,
      "y aun así: 0 pacientes en la lista, 0 buscando por nombre o por teléfono, y 0 duplicados",
      `${lista.count}, ${b.data?.length}, ${t.data?.length}, ${d.data?.length}`);

    // ── 4. La dueña importa la hoja de la clínica ──
    console.log("\n4. La dueña importa 562 renglones ficticios (500 nuevos), como .xlsx y después como CSV:");
    const archivo = archivoDeImportacion();
    const rutaXlsx = fileURLToPath(new URL("../../../.pruebas/importacion.xlsx", import.meta.url));
    const rutaCsv = fileURLToPath(new URL("../../../.pruebas/importacion.csv", import.meta.url));
    writeFileSync(rutaXlsx, await comoXlsx(archivo));
    writeFileSync(rutaCsv, comoCsv(archivo));
    // Un sistema configurado a la gringa: las fechas vienen mes/día y ninguna lo dice (día y mes de 12 o menos)
    const rutaAmbiguo = fileURLToPath(new URL("../../../.pruebas/fechas-ambiguas.csv", import.meta.url));
    writeFileSync(
      rutaAmbiguo,
      ["Paciente,Celular,Nacimiento", "Prueba Fechas Uno (ficticia),000 800 0001,03/05/1985", "Prueba Fechas Dos (ficticia),000 800 0002,01/02/1990", ""].join(
        String.fromCharCode(13, 10),
      ),
    );
    const pDuena = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: "America/Mexico_City" })).newPage();
    seguir(pDuena);
    pDuena.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await pDuena.goto(base);
    await entrar(pDuena, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pDuena, "duena");
    await pDuena.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pDuena.getByRole("button", { name: /^Centro/ }).click();
    await esperarAgenda(pDuena);
    await pDuena.getByRole("button", { name: "Pacientes" }).click();
    await pDuena.getByRole("dialog", { name: "Pacientes" }).waitFor();
    exigir(await pDuena.getByRole("button", { name: "Importar" }).isVisible(), "la dueña sí ve «Importar»");
    await pDuena.getByRole("button", { name: "Importar" }).click();
    const imp = pDuena.getByRole("dialog", { name: "Importar pacientes" });
    await imp.waitFor();
    await imp.getByLabel("Elegir el archivo de pacientes").setInputFiles(rutaXlsx);
    await imp.getByRole("heading", { name: "2. Las columnas de «importacion.xlsx»" }).waitFor();
    exigir(await imp.getByText("562 renglones.", { exact: false }).isVisible(), "lee el .xlsx: 562 renglones debajo de los encabezados");
    const columna = (campo: string) => imp.getByLabel(campo, { exact: true }).inputValue();
    exigir(
      (await columna("Nombre(s)")) === "0" && (await columna("Teléfono")) === "3" && (await columna("Nombre completo")) === "",
      "adivina las columnas por su encabezado (Nombre(s) en la A, el teléfono en la D)",
    );
    const ordenDeFechas = imp.getByRole("group", { name: "¿Cómo vienen las fechas de nacimiento?" });
    exigir(!(await ordenDeFechas.isVisible()), "en el .xlsx las fechas vienen como número de Excel: no pregunta su orden");
    await captura(pDuena, "10-importar-columnas.png");

    const conteos = async () => {
      const de = async (clave: string) => Number((await imp.locator(`[data-conteo="${clave}"] .agenda-cifra-valor`).textContent())?.replace(/,/g, ""));
      return { nuevas: await de("nuevas"), existentes: await de("existentes"), repetidas: await de("repetidas"), errores: await de("errores") };
    };
    const antes = await n.contar("pacientes", EMPRESA);
    const inicio = new Date().toISOString();
    await imp.getByRole("button", { name: "Hacer el ensayo, sin guardar" }).click();
    await imp.getByRole("heading", { name: /^3\. El ensayo/ }).waitFor();
    const e = archivo.esperado;
    const vio = await conteos();
    exigir(
      JSON.stringify(vio) === JSON.stringify({ nuevas: e.nuevas, existentes: e.existentes, repetidas: e.repetidas, errores: e.errores }),
      `el ensayo: ${vio.nuevas} nuevos, ${vio.existentes} ya existían, ${vio.repetidas} repetidos en el archivo y ${vio.errores} con errores`,
      JSON.stringify(vio),
    );
    const cuadre = (await imp.locator(".imp-cuadre").textContent()) ?? "";
    exigir(/= 560 de 560 renglones con datos: cuadra\./.test(cuadre) && /2 renglones vacíos no cuentan/.test(cuadre), "y cuadra: 500 + 20 + 30 + 10 = 560 (los 2 vacíos no cuentan)", cuadre);
    exigir((await n.contar("pacientes", EMPRESA)) === antes, "el ensayo no guardó nada");
    await medidas(pDuena, "El ensayo en 1280");
    await captura(pDuena, "11-importar-ensayo.png");

    await imp.getByRole("button", { name: "Importar 500 pacientes" }).click();
    await imp.getByRole("heading", { name: "4. Se importaron 500 pacientes" }).waitFor({ timeout: 60_000 });
    const despues = await n.contar("pacientes", EMPRESA);
    const reporte = (await imp.locator("[data-reporte]").textContent()) ?? "";
    exigir(despues === antes + 500 && /cuadra con la base/.test(reporte), `entran los 500 y el reporte cuadra con la base: ${antes} + 500 = ${despues}`, reporte);
    const altas = await n.contar("bitacora", `${EMPRESA}&tabla=eq.public.pacientes&operacion=eq.alta&usuario_id=eq.${de("duena").usuario_id}&en=gte.${encodeURIComponent(inicio)}`);
    exigir(altas === 500, "la bitácora anota las 500 altas con el nombre de la dueña", String(altas));
    await captura(pDuena, "12-importar-reporte.png");

    // El mismo archivo otra vez, ahora como CSV: ya están todos, menos los 2 sin teléfono ni CURP
    await imp.getByRole("button", { name: "Importar otro archivo" }).click();
    await imp.getByLabel("Elegir el archivo de pacientes").setInputFiles(rutaCsv);
    await imp.getByRole("heading", { name: "2. Las columnas de «importacion.csv»" }).waitFor();
    exigir(
      (await ordenDeFechas.getByRole("radio", { name: /^Día\/mes\/año/ }).isChecked()) &&
        (await ordenDeFechas.getByText("solo puede ser día/mes/año", { exact: false }).isVisible()),
      "en el CSV, el archivo dice solo que sus fechas van día/mes/año (y qué renglón lo dice)",
    );
    await imp.getByRole("button", { name: "Hacer el ensayo, sin guardar" }).click();
    await imp.getByRole("heading", { name: /^3\. El ensayo/ }).waitFor();
    const otraVez = await conteos();
    exigir(
      JSON.stringify(otraVez) === JSON.stringify({ nuevas: 2, existentes: 518, repetidas: 30, errores: 10 }),
      "el mismo archivo otra vez, como CSV: 518 ya existían y solo los 2 sin teléfono ni CURP saldrían como nuevos",
      JSON.stringify(otraVez),
    );
    exigir(await imp.getByText("no traen teléfono ni CURP", { exact: false }).isVisible(), "y el ensayo avisa por qué esos 2 entrarían otra vez");

    // Un archivo con las fechas a la gringa y ninguna que lo diga: pregunta, y con «mes/día» lee bien. Desde el ensayo,
    // otro archivo es «Cambiar las columnas» y luego «Elegir otro archivo».
    await imp.getByRole("button", { name: "Cambiar las columnas" }).click();
    await imp.getByRole("button", { name: "Elegir otro archivo" }).click();
    await imp.getByLabel("Elegir el archivo de pacientes").setInputFiles(rutaAmbiguo);
    await imp.getByRole("heading", { name: "2. Las columnas de «fechas-ambiguas.csv»" }).waitFor();
    exigir(
      (await ordenDeFechas.isVisible()) &&
        !(await ordenDeFechas.getByRole("radio", { name: /^Día\/mes\/año/ }).isChecked()) &&
        !(await ordenDeFechas.getByRole("radio", { name: /^Mes\/día\/año/ }).isChecked()) &&
        (await ordenDeFechas.getByText("Ninguna fecha lo dice", { exact: false }).isVisible()),
      "con fechas que no dicen su orden (03/05/1985), no adivina: pregunta, sin nada elegido",
    );
    await imp.getByRole("button", { name: "Hacer el ensayo, sin guardar" }).click();
    await imp.getByText("Elige cómo vienen las fechas de nacimiento", { exact: false }).waitFor();
    exigir(!(await imp.getByRole("heading", { name: /^3\. El ensayo/ }).isVisible()), "y sin elegir no deja hacer el ensayo");
    await ordenDeFechas.getByRole("radio", { name: /^Mes\/día\/año/ }).check();
    exigir(
      await imp.getByText("Por ejemplo: 03/05/1985 → 5 mar 1985", { exact: false }).isVisible(),
      "con «mes/día/año», el ejemplo enseña cómo se va a leer: 03/05/1985 → 5 de marzo",
    );
    await captura(pDuena, "13-importar-fechas.png");
    await imp.getByRole("button", { name: "Hacer el ensayo, sin guardar" }).click();
    await imp.getByRole("heading", { name: /^3\. El ensayo/ }).waitFor();
    exigir(
      (await conteos()).nuevas === 2 && (await imp.getByText("Las fechas escritas se leyeron como mes/día/año.").isVisible()),
      "el ensayo dice en qué orden leyó las fechas (y no se importa: es solo la prueba)",
    );
    await imp.getByRole("button", { name: "Regresar (Esc)" }).click();

    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en la página", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
  }

  guardarCredenciales({ preparados: new Date().toISOString(), usuarios: credenciales.map((c) => ({ ...c, totp: claves[c.clave] ?? null })) });
  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)} (los códigos QR van tapados).`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
