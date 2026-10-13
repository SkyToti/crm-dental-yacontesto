/**
 * El guion del día (subfase 1.7): un día de la clínica con sus cuatro personas, de punta a punta y contra la nube (datos
 * ficticios). Corre contra la vista previa, la que se instala en el iPad, o contra la app en la PC:
 *
 *   corepack pnpm --filter @crm/web e2e:dia --url https://crm-yacontesto.vercel.app
 *   corepack pnpm --filter @crm/web e2e:dia                       (en la PC: Vite, con sus funciones de Vercel)
 *
 * 1. Recepción de Norte da de alta a un paciente nuevo en Pacientes, lo agenda hoy desde su ficha en un hueco libre (con
 *    la Dra. Ferrer si atiende a esa hora; si a esa hora no atiende nadie, «fuera de horario») y lo pasa al sillón.
 * 2. Un WhatsApp simulado agenda: el bot corre en la PC con CRM_URL apuntando a la misma app que se prueba (con la vista
 *    previa, a sus funciones de Vercel), y la cita aparece en vivo en la pantalla de recepción, con su punto.
 * 3. La Dra. Ferrer abre el expediente del paciente nuevo, escribe la nota, el paciente firma (el ratón hace de dedo) y
 *    ella la cierra con su código.
 * 4. La dueña abre la bitácora: cada paso del día dicho en palabras, lo más nuevo primero, con quién lo hizo y de qué
 *    paciente es lo del expediente; y la filtra por persona.
 * Las medidas (sin desborde, nada bajo 11 px y sin textos encimados) de cada pantalla del guion en 1280, 1194 y 390.
 *
 * El WhatsApp va antes que la doctora para que la dueña también lo vea en la bitácora. Cuesta centavos de Anthropic
 * (bot.ts): por eso no va en `e2e`. Lo que deja: el paciente «Paciente del guion … (ficticio)» con su cita de hoy y su
 * nota cerrada (lo del expediente no se borra; el reinicio de la demo sí lo quita), y la cita de WhatsApp del jueves
 * (la quita la siguiente corrida de esta prueba, de e2e:whatsapp o de e2e:asistente).
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";
import { abiertosEn, bloquesDelDia, diaIsoDe, diasEntre, enLaSucursal, masDias, minutoLocal, tramoDelDia } from "@crm/dominio/agenda";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { emitirLlave } from "@crm/db/semilla/llave";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { guardarCredenciales, prepararUsuariosDeEjemplo } from "@crm/db/semilla/usuarios";
import { rangoDe } from "../src/datos/rango.ts";
import { arrancarBot, configDelBot, juevesDelBot, llaveDeAnthropic, quitarAsistentesViejos, type Bot } from "./bot.ts";
import { bien, capturas, clicEnHueco, codigoDe, enLaFicha, entrar, esperarAgenda, exigir, fallas, firmarEn, inscribir as inscribirCon, irAlDia, medidas } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.7/dia/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

/** --url https://… (o --url=https://…): la app que se prueba; sin él, la de la PC */
function argumento(nombre: string): string | undefined {
  const i = process.argv.findIndex((a) => a === nombre || a.startsWith(`${nombre}=`));
  if (i < 0) return undefined;
  const a = process.argv[i]!;
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : process.argv[i + 1];
}
const URL_DE_LA_APP = argumento("--url")?.replace(/\/+$/, "");
const PUERTO_CRM = 5202;
const PUERTO_BOT = 3012;

const n = nube(); // carga .env.local
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const hoy = fechaLocalYMD(new Date(), ZONA);
const { dia: JUEVES, dicho: JUEVES_DICHO } = juevesDelBot(hoy);
const ANCHOS = [
  [1280, 800],
  [1194, 834],
  [390, 844],
] as const;
const PACIENTE = `Paciente del guion ${Date.now().toString(36).slice(-5)} (ficticio)`;
const digitos = String(Date.now()).slice(-7);
const TELEFONO = `000 ${digitos.slice(0, 3)} ${digitos.slice(3)}`;
const hh = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const claves: Record<string, string> = {};
const erroresDeConsola: string[] = [];

// ── El hueco de hoy ──────────────────────────────────────────────────────────────────────────────────

interface Plan {
  minuto: number;
  doctor: string;
  sillon: string;
  fuera: boolean;
}

/**
 * Un hueco de 30 minutos hoy en Norte, libre de verdad: el sillón y el doctor sin otra cita viva que se empalme (el
 * doctor, en cualquier sucursal), dentro del tramo que dibuja la agenda. Primero lo que viene y en horario; si ya no
 * queda, lo que ya pasó hoy (una cita de hoy también se pasa al sillón); y si no, fuera de horario. Con la Dra. Ferrer
 * si atiende a esa hora y está libre, porque ella anota después.
 */
async function huecoDeHoy(norte: string, ferrer: string): Promise<Plan> {
  const medianoche = instanteLocal(`${hoy}T00:00:00`, ZONA);
  const manana = instanteLocal(`${masDias(hoy, 1)}T00:00:00`, ZONA);
  const [horarios, sillones, doctores, citas] = await Promise.all([
    n.leer<{ doctor_id: string; sucursal_id: string; dia: number; abre: string; cierra: string }>("horarios_doctor", `select=doctor_id,sucursal_id,dia,abre,cierra&${EMPRESA}`),
    n.leer<{ id: string }>("sillones", `select=id&${EMPRESA}&sucursal_id=eq.${norte}&activo=eq.true&order=nombre`),
    n.leer<{ id: string }>("doctores", `select=id&${EMPRESA}&activo=eq.true&order=nombre`),
    n.leer<{ rango: string; sucursal_id: string; doctor_id: string; sillon_id: string | null }>(
      "citas",
      `select=rango,sucursal_id,doctor_id,sillon_id&${EMPRESA}&estado=in.(agendada,en_sillon,atendida)` +
        `&inicio=gte.${new Date(medianoche.getTime() - 12 * 3600_000).toISOString()}&inicio=lt.${manana.toISOString()}`,
    ),
  ]);
  const bloques = bloquesDelDia(
    horarios.map((h) => ({ doctor: h.doctor_id, sucursal: h.sucursal_id, dia: h.dia, abre: h.abre, cierra: h.cierra })),
    norte,
    diaIsoDe(hoy),
  );
  // los minutos de cada cita en el día, como los calcula la agenda (minutosEnElDia)
  const enElDia = (i: Date) => {
    const p = enLaSucursal(i, ZONA);
    return diasEntre(hoy, p.fecha) * 1440 + p.ms / 60_000;
  };
  const vivas = citas.map((c) => {
    const r = rangoDe(c.rango)!;
    return { ...c, desde: enElDia(r.inicio), hasta: enElDia(r.fin) };
  });
  // el tramo que dibuja la agenda: los horarios y las citas de Norte que empiezan hoy
  const tramo = tramoDelDia(
    bloques,
    vivas.filter((c) => c.sucursal_id === norte && c.desde >= 0 && c.desde < 1440),
  );
  const libre = (m: number, de: (c: (typeof vivas)[number]) => boolean) => !vivas.some((c) => de(c) && c.desde < m + 30 && m < c.hasta);
  const ahora = minutoLocal(new Date(), ZONA);
  const futuros: number[] = [];
  for (let m = Math.ceil((ahora + 10) / 15) * 15; m + 30 <= tramo.hasta; m += 15) if (m >= tramo.desde) futuros.push(m);
  const pasados: number[] = [];
  for (let m = Math.floor(ahora / 15) * 15; m >= tramo.desde; m -= 15) if (m + 30 <= tramo.hasta) pasados.push(m);

  for (const enHorario of [true, false])
    for (const m of [...futuros, ...pasados]) {
      const abiertos = abiertosEn(bloques, m, m + 30);
      if ((abiertos.length > 0) !== enHorario) continue;
      // en horario se ofrecen los que atienden; fuera de horario, todos los activos
      const ofrecidos = enHorario ? abiertos : doctores.map((d) => d.id);
      const doctor = [ferrer, ...ofrecidos].find((d) => ofrecidos.includes(d) && libre(m, (c) => c.doctor_id === d));
      const sillon = sillones.find((s) => libre(m, (c) => c.sillon_id === s.id));
      if (doctor && sillon) return { minuto: m, doctor, sillon: sillon.id, fuera: !enHorario };
    }
  throw new Error(`No encontré un hueco libre de 30 minutos hoy en Norte (el tramo: ${hh(tramo.desde)} a ${hh(tramo.hasta)})`);
}

// ── En pantalla ──────────────────────────────────────────────────────────────────────────────────────

async function nuevaPagina(navegador: Browser, quien: string): Promise<{ contexto: BrowserContext; pagina: Page }> {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA });
  const pagina = await contexto.newPage();
  pagina.on("pageerror", (e) => erroresDeConsola.push(`${quien}: ${e.message}`));
  seguir(pagina);
  return { contexto, pagina };
}

/** Las medidas de lo que se ve en los tres anchos (y su captura); regresa a 1280 */
async function enLosTresAnchos(p: Page, donde: string, archivo: string) {
  for (const [ancho, alto] of ANCHOS) {
    await p.setViewportSize({ width: ancho, height: alto });
    await p.waitForTimeout(500);
    await medidas(p, `${donde} en ${ancho}`);
    await captura(p, `${archivo}-${ancho}.png`);
  }
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.waitForTimeout(400);
}

/** «¿Dónde trabajas hoy?» (quien trabaja en varias sucursales): Norte */
async function elegirNorte(p: Page) {
  await p.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
  await p.getByRole("button", { name: /^Norte/ }).click();
}

interface Fila {
  id: string;
  rango: string;
  estado: string;
  origen: string;
  doctor_id: string;
  sillon_id: string | null;
}
const COLUMNAS = "id,rango,estado,origen,doctor_id,sillon_id";

/** Espera a que la base diga lo esperado (la pantalla manda y la base contesta en unos cientos de ms) */
async function enLaBase(consulta: string, cumple: (f: Fila[]) => boolean, ms = 8000): Promise<Fila[]> {
  const hasta = Date.now() + ms;
  let f = await n.leer<Fila>("citas", `select=${COLUMNAS}&${EMPRESA}&${consulta}`);
  while (!cumple(f) && Date.now() < hasta) {
    await espera(250);
    f = await n.leer<Fila>("citas", `select=${COLUMNAS}&${EMPRESA}&${consulta}`);
  }
  return f;
}

async function main() {
  const anthropic = await llaveDeAnthropic();
  console.log(`0. Preparando: los usuarios de ejemplo, la llave del bot de Norte y lo que dejó la corrida anterior del bot…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  await quitarAsistentesViejos(n);
  const emitida = await emitirLlave(n, { empresa: EMPRESA_EJEMPLO, sucursal: "Norte", nombre: "Recepcionista de WhatsApp de Norte (guion del día)" });
  const [norte] = await n.leer<{ id: string }>("sucursales", `select=id&${EMPRESA}&nombre=eq.Norte`);
  const [ferrer] = await n.leer<{ id: string }>("doctores", `select=id&${EMPRESA}&usuario_id=eq.${de("ferrer").usuario_id}`);
  if (!norte || !ferrer) throw new Error("La semilla no tiene Norte o la ficha de la Dra. Ferrer: corre node packages/db/semilla/reiniciar.ts");
  bien(`la llave de Norte (${emitida.prefijo}…) y su cuenta de asistente`);

  let servidor: ViteDevServer | null = null;
  if (!URL_DE_LA_APP) {
    servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PUERTO_CRM } });
    await servidor.listen();
  }
  const app = URL_DE_LA_APP ?? `http://localhost:${PUERTO_CRM}`;
  console.log(`   la app: ${app}${URL_DE_LA_APP ? " (la vista previa)" : " (en la PC)"}; hoy: ${hoy}; el jueves del bot: ${JUEVES}`);

  let bot: Bot | null = null;
  let navegador: Browser | null = null;
  try {
    bot = await arrancarBot({ crm: app, llave: emitida.llave, anthropic, puerto: PUERTO_BOT, config: await configDelBot(n, ZONA) });
    exigir(bot.arranco && bot.sinErrores, `el bot arranca en la PC (puerto ${PUERTO_BOT}) con CRM_URL apuntando a ${app}, sin errores`);
    navegador = await chromium.launch();

    // ── 1. Recepción: el alta, la cita y el sillón ──
    console.log(`\n1. Recepción de Norte, en la PC (1280 × 800):`);
    const { pagina: pN } = await nuevaPagina(navegador, "recepción");
    await pN.goto(`${app}/`);
    await entrar(pN, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pN, "norte");
    await esperarAgenda(pN);

    await pN.getByRole("button", { name: /^Pacientes/ }).first().click();
    await pN.getByRole("dialog", { name: "Pacientes" }).waitFor();
    await pN.getByRole("button", { name: "Nuevo paciente" }).click();
    const alta = pN.getByRole("form", { name: "Nuevo paciente" });
    await alta.getByLabel("Nombre completo").fill(PACIENTE);
    await alta.getByLabel("Teléfono (celular)").fill(TELEFONO);
    await captura(pN, "1-alta-1280.png");
    await alta.getByRole("button", { name: "Dar de alta" }).click();
    await pN.getByText(`Se dio de alta a ${PACIENTE}.`).waitFor();
    const ficha = pN.getByRole("region", { name: `Ficha de ${PACIENTE}` });
    await ficha.waitFor();
    const [paciente] = await n.leer<{ id: string; creado_por: string }>("pacientes", `select=id,creado_por&${EMPRESA}&nombre=eq.${encodeURIComponent(PACIENTE)}`);
    exigir(!!paciente && paciente.creado_por === de("norte").usuario_id, `da de alta a «${PACIENTE}» y la base lo guarda a su nombre; se abre su ficha`);
    await enLosTresAnchos(pN, "La ficha del paciente nuevo", "2-ficha");

    const plan = await huecoDeHoy(norte.id, ferrer.id);
    await ficha.getByRole("button", { name: "Agendar cita" }).click();
    await pN.locator(".agenda-agendando", { hasText: PACIENTE }).waitFor();
    // Pacientes regresa a su botón (0.55 s): hasta que se va, un clic en la agenda le cae encima
    await pN.getByRole("dialog", { name: "Pacientes" }).waitFor({ state: "detached" });
    await clicEnHueco(pN, plan.sillon, plan.minuto);
    const nueva = pN.getByRole("dialog", { name: "Nueva cita" });
    await nueva.waitFor();
    exigir((await nueva.locator(".agenda-nueva-paciente").textContent())?.includes(PACIENTE) === true, `desde su ficha, «Agendar cita»: el hueco de las ${hh(plan.minuto)} ya trae al paciente`);
    await nueva.locator("select[name='hora']").selectOption(String(plan.minuto));
    await nueva.locator("select[name='duracion']").selectOption("30");
    const casilla = nueva.locator(".agenda-nueva-fuera input");
    if (plan.fuera && (await casilla.isVisible()) && !(await casilla.isChecked())) await casilla.check();
    await nueva.locator("select[name='doctor']").selectOption(plan.doctor);
    await nueva.locator("select[name='sillon']").selectOption(plan.sillon);
    await captura(pN, "3-nueva-cita-1280.png");
    await nueva.locator("button[type='submit']").click();
    await pN.getByText(/^Cita nueva:/).waitFor();
    const [cita] = await enLaBase(`paciente_id=eq.${paciente!.id}`, (f) => f.length === 1);
    const inicio = cita ? rangoDe(cita.rango)!.inicio : null;
    exigir(
      !!cita && !!inicio && fechaLocalYMD(inicio, ZONA) === hoy && minutoLocal(inicio, ZONA) === plan.minuto && cita.doctor_id === plan.doctor && cita.sillon_id === plan.sillon && cita.origen === "recepcion",
      `lo agenda hoy a las ${hh(plan.minuto)}${plan.doctor === ferrer.id ? " con la Dra. Ferrer" : ""}${plan.fuera ? ", fuera de horario" : ""}: la base la guarda así, con origen «recepción»`,
    );

    await enLaFicha(pN, cita!.id, "Pasar al sillón");
    const [enSillon] = await enLaBase(`id=eq.${cita!.id}`, (f) => f[0]?.estado === "en_sillon");
    exigir(enSillon?.estado === "en_sillon", "lo pasa al sillón: «Pasar al sillón» y la base lo dice");
    await enLosTresAnchos(pN, "La agenda de hoy, con el paciente en el sillón", "4-agenda-hoy");

    // ── 2. Un WhatsApp simulado agenda, y aparece en vivo en recepción ──
    console.log(`\n2. Un WhatsApp simulado (el bot en la PC, contra ${app}), y recepción mirando el ${JUEVES_DICHO}:`);
    await irAlDia(pN, JUEVES);
    await pN.getByText("En vivo", { exact: true }).waitFor({ timeout: 15_000 });
    let deWhatsapp: Fila | null = null;
    await bot.conversar(
      [
        `Hola, soy Ana Simulación (ficticia). ¿Me agendas una limpieza el ${JUEVES_DICHO} a las 11 de la mañana?`,
        "Sí, confírmala por favor.",
        `Sí: Ana Simulación (ficticia), limpieza, el ${JUEVES_DICHO} a las 11:00 a.m.`,
      ],
      async () => {
        const filas = await n.leer<Fila>("citas", `select=${COLUMNAS}&${EMPRESA}&creada_por=eq.${emitida.usuario}`);
        deWhatsapp = filas[0] ?? null;
        return !!deWhatsapp;
      },
    );
    const laDeWhatsapp = deWhatsapp as Fila | null;
    const inicioWa = laDeWhatsapp ? rangoDe(laDeWhatsapp.rango)!.inicio : null;
    exigir(
      laDeWhatsapp?.origen === "whatsapp" && !!inicioWa && fechaLocalYMD(inicioWa, ZONA) === JUEVES && minutoLocal(inicioWa, ZONA) === 11 * 60,
      `el bot agenda en el CRM el ${JUEVES_DICHO} a las 11:00: la cita es de WhatsApp y la creó la cuenta del asistente`,
    );
    const enPantalla = pN.locator(`[data-cita="${laDeWhatsapp?.id}"]`);
    await enPantalla.waitFor({ timeout: 15_000 });
    exigir((await enPantalla.locator(".agenda-cita-whatsapp").count()) === 1, "y aparece en vivo en la pantalla de recepción, con el punto de WhatsApp");
    console.log(`   El modelo contestó ${bot.vueltas()} veces.`);
    await enLosTresAnchos(pN, "La agenda del jueves, con la cita de WhatsApp", "5-whatsapp");

    // ── 3. La doctora: la nota, la firma y su código ──
    console.log("\n3. La Dra. Ferrer, en la PC:");
    const { pagina: pF } = await nuevaPagina(navegador, "doctora");
    await pF.goto(`${app}/`);
    await entrar(pF, de("ferrer").correo, de("ferrer").contrasena);
    claves.ferrer = await inscribir(pF, "ferrer");
    await elegirNorte(pF);
    await esperarAgenda(pF);
    await pF.getByRole("button", { name: /^Pacientes/ }).first().click();
    await pF.getByRole("combobox", { name: /Buscar paciente/ }).fill(PACIENTE);
    await pF.locator(".pac-fila", { hasText: PACIENTE }).first().click();
    await pF.locator(".pac-ficha", { hasText: PACIENTE }).waitFor();
    await pF.getByRole("button", { name: "Expediente", exact: true }).click();
    await pF.getByRole("heading", { name: PACIENTE, level: 1 }).waitFor();
    await pF.getByRole("tab", { name: "Notas" }).click();
    await pF.getByRole("button", { name: "Nueva nota" }).click();
    const actividad = `Revisión y limpieza (guion del día, ficticia, ${new Date().toLocaleTimeString("es-MX", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })})`;
    await pF.getByLabel("Actividad realizada (9.3.1)").fill(actividad);
    await pF.getByLabel("Evolución y actualización del cuadro clínico (9.3.2)").fill("Encías sanas después de la limpieza. Control en seis meses (ficticio).");
    await pF.getByRole("button", { name: "Guardar borrador" }).click();
    await pF.locator(".agenda-aviso", { hasText: "Se guardó el borrador" }).waitFor();
    await pF.getByRole("button", { name: "Cerrar la nota…" }).click();
    exigir((await pF.getByLabel("Nombre completo").inputValue()) === PACIENTE, "anota y guarda el borrador; para cerrarla propone que firme el paciente, con su nombre");
    await firmarEn(pF, pF.locator(".exp-cerrar .firma-lienzo"));
    await pF.getByLabel("Tu código, para cerrar la nota").fill(await codigoDe(claves.ferrer, "ferrer"));
    await captura(pF, "6-cerrar-nota-1280.png", { mask: [pF.locator(".campo-codigo")] });
    await pF.getByRole("button", { name: "Cerrar la nota", exact: true }).click();
    await pF.locator(".agenda-aviso", { hasText: "Se cerró la nota" }).waitFor({ timeout: 20_000 });
    const hoja = pF.locator("article.exp-hoja", { hasText: actividad });
    await hoja.locator(".exp-cierre", { hasText: "se identificó con su código" }).waitFor();
    await hoja.locator(".exp-firma-huella", { hasText: "huella comprobada" }).waitFor({ timeout: 15_000 });
    exigir((await hoja.locator("input, textarea").count()) === 0, "la cierra con su código: la nota ya no tiene dónde escribir y trae la firma del paciente con su huella comprobada");
    await enLosTresAnchos(pF, "El expediente, con la nota cerrada", "7-expediente");

    // ── 4. La dueña: la bitácora ──
    console.log("\n4. La dueña, en la PC:");
    const { pagina: pD } = await nuevaPagina(navegador, "dueña");
    await pD.goto(`${app}/`);
    await entrar(pD, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pD, "duena");
    await elegirNorte(pD);
    await esperarAgenda(pD);
    await pD.getByRole("button", { name: "Bitácora", exact: true }).click();
    await pD.getByRole("heading", { name: "Bitácora", level: 1 }).waitFor();
    const lista = pD.locator(".bit-lista[aria-busy='false']");
    await lista.waitFor({ timeout: 15_000 });
    const renglones = async () =>
      pD.locator(".bit-fila").evaluateAll((els) =>
        els.map((e) => ({ que: e.querySelector(".bit-que")?.textContent?.trim() ?? "", quien: e.querySelector(".bit-quien")?.textContent?.trim() ?? "" })),
      );
    const filas = await renglones();
    const RECEPCION = "Recepción Norte (ficticia) · Recepción";
    const FERRER = "Dra. Paula Ferrer (ficticia) · Doctor";
    const donde = (que: (t: string) => boolean, quien: (t: string) => boolean) => filas.findIndex((f) => que(f.que) && quien(f.quien));
    const pasos = [
      { texto: `«Cerró una nota del expediente de ${PACIENTE}» (la Dra. Ferrer)`, i: donde((t) => t === `Cerró una nota del expediente de ${PACIENTE}`, (q) => q.startsWith(FERRER)) },
      { texto: `«Escribió el borrador de una nota del expediente de ${PACIENTE}» (la Dra. Ferrer)`, i: donde((t) => t === `Escribió el borrador de una nota del expediente de ${PACIENTE}`, (q) => q.startsWith(FERRER)) },
      { texto: "«Agendó a … por WhatsApp» (la recepcionista de WhatsApp)", i: donde((t) => t.startsWith("Agendó a ") && t.endsWith(", por WhatsApp"), (q) => q.endsWith("· Asistente de WhatsApp")) },
      { texto: `«Pasó al sillón a ${PACIENTE} (cita de las …)» (recepción)`, i: donde((t) => t.startsWith(`Pasó al sillón a ${PACIENTE} (cita de las `), (q) => q.startsWith(RECEPCION)) },
      { texto: `«Agendó a ${PACIENTE} el … a las …» (recepción)`, i: donde((t) => t.startsWith(`Agendó a ${PACIENTE} el `), (q) => q.startsWith(RECEPCION)) },
      { texto: `«Dio de alta a ${PACIENTE}» (recepción)`, i: donde((t) => t === `Dio de alta a ${PACIENTE}`, (q) => q.startsWith(RECEPCION)) },
    ];
    for (const p of pasos) exigir(p.i >= 0, `la bitácora dice ${p.texto}`);
    const indices = pasos.map((p) => p.i);
    exigir(indices.every((i, k) => i >= 0 && (k === 0 || i > indices[k - 1]!)), "lo más nuevo primero: del cierre de la nota al alta del paciente", `en los renglones ${indices.join(", ")}`);
    exigir(
      filas.some((f) => f.que === `Guardó una firma de ${PACIENTE}` && f.quien.startsWith(FERRER)),
      `y «Guardó una firma de ${PACIENTE}»: de qué paciente es lo del expediente, sin su contenido`,
    );
    await captura(pD, "8-bitacora-1280.png");

    await pD.getByLabel("Quién").selectOption({ label: "Dra. Paula Ferrer (ficticia)" });
    let soloElla: { que: string; quien: string }[] = [];
    for (let i = 0; i < 40; i++) {
      await pD.waitForTimeout(250);
      if ((await pD.locator(".bit-lista[aria-busy='true']").count()) > 0) continue;
      soloElla = await renglones();
      if (soloElla.length > 0 && soloElla.every((f) => f.quien.startsWith(FERRER))) break;
    }
    exigir(soloElla.length >= 3 && soloElla.every((f) => f.quien.startsWith(FERRER)), `filtrada por «Quién»: solo lo de la Dra. Ferrer (${soloElla.length} renglones)`);
    await pD.getByLabel("Quién").selectOption({ label: "Todos" });
    await lista.waitFor();
    await enLosTresAnchos(pD, "La bitácora", "9-bitacora");

    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en las páginas", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    if (bot) console.error(`\nLo último del registro del bot:\n${bot.registro.slice(-25).join("\n")}`);
    throw e;
  } finally {
    bot?.detener();
    await navegador?.close();
    await servidor?.close();
  }

  guardarCredenciales({ preparados: new Date().toISOString(), usuarios: credenciales.map((c) => ({ ...c, totp: claves[c.clave] ?? null })) });
  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)}. Se quedan «${PACIENTE}» (su cita de hoy y su nota cerrada) y la cita de WhatsApp del ${JUEVES}.`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
