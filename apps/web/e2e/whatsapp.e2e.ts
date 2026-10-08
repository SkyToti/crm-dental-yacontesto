/**
 * De punta a punta con el bot (subfase 1.5): un WhatsApp simulado agenda en el CRM y la cita aparece en vivo.
 *
 *   corepack pnpm --filter @crm/web e2e:whatsapp
 *
 * Necesita al lado el repo del bot (../recepcionista-ia-whatsapp, con su npm install) y una llave de Anthropic que
 * funcione en su .env: usa el modelo de verdad (centavos). Por eso no va en `e2e`.
 *
 * 1. YaContesto emite una llave de Norte, y el CRM corre en local (Vite, con sus funciones de Vercel).
 * 2. El bot corre en local con CRM_URL apuntando a ese CRM y su CRM_LLAVE. Del .env del bot solo se toma la llave de
 *    Anthropic: arranca sin WhatsApp (sus respuestas salen en su registro y no se manda nada), sin Supabase (la
 *    conversación vive en memoria) y sin Google. Su config sale del catálogo del CRM, para que los servicios cuadren.
 * 3. Recepción de Norte mira el jueves en la agenda (Playwright). `npm run simulate` del bot manda los mensajes del
 *    paciente como los mandaría WhatsApp; el bot consulta el CRM y agenda.
 * 4. La cita aparece en la pantalla de recepción en vivo, con el punto de WhatsApp: captura.
 *
 * Trabaja en el jueves de dentro de 3 semanas en Norte (ese día solo atiende Solís). La cita se queda, para verla en la
 * app; la siguiente corrida de esta prueba o de e2e:asistente borra la cuenta del asistente y lo suyo.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright";
import { createServer } from "vite";
import { lunesDe, masDias, minutoLocal } from "@crm/dominio/agenda";
import { DOMINIO_DEL_ASISTENTE } from "@crm/dominio/llave";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import { emitirLlave } from "@crm/db/semilla/llave";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo } from "@crm/db/semilla/usuarios";
import { rangoDe } from "../src/datos/rango.ts";
import { bien, capturas, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.5/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const BOT = fileURLToPath(new URL("../../../../recepcionista-ia-whatsapp/", import.meta.url));
const PUERTO_CRM = 5200;
const PUERTO_BOT = 3010;
const n = nube(); // carga .env.local
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const hoy = fechaLocalYMD(new Date(), ZONA);
/** El jueves de dentro de 3 semanas: en Norte solo atiende Solís (de 10 a 18) */
const DIA = masDias(lunesDe(masDias(hoy, 21)), 3);
const NOMBRES_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIA_DICHO = `jueves ${Number(DIA.slice(8))} de ${NOMBRES_MES[Number(DIA.slice(5, 7)) - 1]}`;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** La llave de Anthropic del .env del bot, sin imprimirla nunca */
function llaveDeAnthropic(): string {
  const renglon = readFileSync(`${BOT}.env`, "utf8")
    .split(/\r?\n/)
    .find((r) => r.startsWith("ANTHROPIC_API_KEY="));
  const llave = renglon?.slice("ANTHROPIC_API_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
  if (!llave) throw new Error("El .env del bot no trae ANTHROPIC_API_KEY");
  return llave;
}

/** El entorno del bot: lo de la máquina, sin nada de WhatsApp, Twilio, Supabase, Google ni del CRM; más lo nuestro */
function entornoDelBot(extra: Record<string, string>): NodeJS.ProcessEnv {
  const limpio = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(WHATSAPP_|TWILIO_|SUPABASE_|VITE_|GOOGLE_|CRM_|ANTHROPIC_|CLINIC_|RAILWAY_)/.test(k)));
  return { ...limpio, ...extra };
}

async function main() {
  const anthropic = llaveDeAnthropic();
  const sondeo = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": anthropic, "anthropic-version": "2023-06-01" } });
  if (sondeo.status !== 200) throw new Error(`La llave de Anthropic del .env del bot no sirve (${sondeo.status}): pega una que funcione`);

  console.log(`0. Preparando (el jueves de prueba: ${DIA}, en Norte)…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const norte = credenciales.find((c) => c.clave === "norte")!;
  const viejas = (await n.auth.usuarios()).filter((u) => u.email?.endsWith(`@${DOMINIO_DEL_ASISTENTE}`)).map((u) => u.id);
  if (viejas.length > 0) {
    const lista = viejas.join(",");
    const pre = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&creado_por=in.(${lista})`);
    await n.borrar("citas", `${EMPRESA}&creada_por=in.(${lista})`);
    if (pre.length > 0) {
      await n.borrar("citas", `${EMPRESA}&paciente_id=in.(${pre.map((p) => p.id).join(",")})`);
      await n.borrar("pacientes", `${EMPRESA}&id=in.(${pre.map((p) => p.id).join(",")})`);
    }
    for (const id of viejas) await n.auth.borrar(id);
  }
  const emitida = await emitirLlave(n, { empresa: EMPRESA_EJEMPLO, sucursal: "Norte", nombre: "Recepcionista de WhatsApp de Norte (prueba con el bot)" });
  bien(`la llave de Norte (${emitida.prefijo}…) y su cuenta de asistente`);

  // El config del bot, con el catálogo del CRM: si los nombres no cuadran, la cita entra sin servicio
  const servicios = await n.leer<{ nombre: string; duracion_min: number; precio: number }>("servicios", `select=nombre,duracion_min,precio&${EMPRESA}&activo=eq.true&order=nombre`);
  const config = {
    clinicName: "Clínica Dental Ejemplo (ficticia)",
    tone: "cálido, cercano y profesional; tutea al paciente",
    location: "Sucursal Norte (ficticia)",
    timezone: ZONA,
    hours: { lunes_a_viernes: "9:00 - 18:00", sabado: "9:00 - 14:00", domingo: "cerrado" },
    minAdvanceHours: 2,
    services: servicios.map((s) => ({ name: s.nombre, price: `$${s.precio} MXN`, durationMin: s.duracion_min })),
    faqs: [],
    bookingPolicy: "Para agendar se necesita el nombre del paciente, el servicio y el día y la hora.",
    fallbackToHuman: "Te comunico con el equipo de la clínica.",
  };
  const vacio = fileURLToPath(new URL("../../../.pruebas/bot-sin-env", import.meta.url));
  writeFileSync(vacio, "# vacío: el bot de la prueba no lee el .env de verdad (ahí están el token de WhatsApp y el Supabase del demo)\n");

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PUERTO_CRM } });
  await servidor.listen();
  const base = `http://localhost:${PUERTO_CRM}/`;

  const entorno = entornoDelBot({
    DOTENV_CONFIG_PATH: vacio,
    PORT: String(PUERTO_BOT),
    ANTHROPIC_API_KEY: anthropic,
    CLINIC_CONFIG_JSON: JSON.stringify(config),
    CRM_URL: `http://localhost:${PUERTO_CRM}`,
    CRM_LLAVE: emitida.llave,
  });
  const registro: string[] = [];
  let bot: ChildProcess | null = null;
  let navegador: Browser | null = null;
  try {
    bot = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: BOT, env: entorno });
    bot.stdout?.on("data", (d: Buffer) => registro.push(...d.toString().split(/\r?\n/)));
    bot.stderr?.on("data", (d: Buffer) => registro.push(...d.toString().split(/\r?\n/)));
    for (let i = 0; i < 60 && !registro.some((r) => r.includes("Recepcionista IA escuchando")); i++) await espera(500);
    exigir(registro.some((r) => r.includes("Recepcionista IA escuchando")), `el bot arranca en local (puerto ${PUERTO_BOT}), con CRM_URL apuntando al CRM en local`);
    exigir(!registro.some((r) => /\[CRM\]|🔴/.test(r)), "sin errores al arrancar");

    // ── Recepción mira el jueves ──
    navegador = await chromium.launch();
    const pN = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pN);
    await pN.goto(base);
    await entrar(pN, norte.correo, norte.contrasena);
    await inscribirCon(pN, "norte", captura);
    await esperarAgenda(pN);
    await pN.getByRole("tab", { name: "Mes" }).click();
    await pN.locator(".agenda-mes").waitFor();
    for (let i = 0; i < 3 && (await pN.locator(`.agenda-mes-celda[data-fecha="${DIA}"]:not([data-fuera])`).count()) === 0; i++) {
      await pN.getByRole("button", { name: "Siguiente" }).click();
    }
    await pN.locator(`.agenda-mes-celda[data-fecha="${DIA}"]:not([data-fuera])`).click();
    await pN.locator(".agenda-dia .agenda-lienzo, .agenda-dia .agenda-lista").first().waitFor();
    await pN.getByText("En vivo", { exact: true }).waitFor({ timeout: 15_000 });
    bien(`recepción de Norte mira el ${DIA_DICHO} en la agenda, en vivo`);

    // ── El paciente escribe por WhatsApp (simulado) ──
    console.log("\n   La conversación (lo que diría el paciente y lo que contesta el bot, de su registro):");
    const mensajes = [
      `Hola, soy Ana Simulación (ficticia). ¿Me agendas una limpieza el ${DIA_DICHO} a las 11 de la mañana?`,
      "Sí, confírmala por favor.",
      `Sí: Ana Simulación (ficticia), limpieza, el ${DIA_DICHO} a las 11:00 a.m.`,
    ];
    let cita: { id: string; rango: string; origen: string } | null = null;
    for (const texto of mensajes) {
      const antes = registro.length;
      const simulate = spawn(process.execPath, ["--import", "tsx", "scripts/simulate.ts", texto], { cwd: BOT, env: entornoDelBot({ PORT: String(PUERTO_BOT) }) });
      await new Promise((listo) => simulate.on("close", listo));
      console.log(`   👤 ${texto}`);
      // La respuesta del bot sale en su registro (modo simulación: no se manda nada)
      for (let i = 0; i < 120 && !registro.slice(antes).some((r) => r.includes("[SIMULACIÓN] Respuesta")); i++) await espera(500);
      const i = registro.findIndex((r, k) => k >= antes && r.includes("[SIMULACIÓN] Respuesta"));
      const respuesta = i >= 0 ? registro.slice(i + 1, i + 6).join(" ").trim().replace(/^"|"$/g, "") : "(sin respuesta)";
      console.log(`   🤖 ${respuesta}`);
      const filas = await n.leer<{ id: string; rango: string; origen: string }>("citas", `select=id,rango,origen&${EMPRESA}&creada_por=eq.${emitida.usuario}`);
      cita = filas[0] ?? null;
      if (cita) break;
    }
    exigir(!!cita && cita.origen === "whatsapp", "el bot agendó en el CRM: la cita es de WhatsApp y la creó la cuenta del asistente");
    const inicio = cita ? rangoDe(cita.rango)!.inicio : null;
    exigir(!!inicio && fechaLocalYMD(inicio, ZONA) === DIA && minutoLocal(inicio, ZONA) === 11 * 60, `el ${DIA_DICHO} a las 11:00, como lo pidió`);

    const enPantalla = pN.locator(`[data-cita="${cita?.id}"]`);
    await enPantalla.waitFor({ timeout: 15_000 });
    exigir((await enPantalla.locator(".agenda-cita-whatsapp").count()) === 1, "y aparece en vivo en la pantalla de recepción, con el punto de WhatsApp");
    await captura(pN, "6-whatsapp-simulado.png");
    const herramientas = registro.filter((r) => /📊 Tokens/.test(r)).length;
    console.log(`   El modelo contestó ${herramientas} veces (cada vuelta, en el registro del bot: 📊 Tokens).`);
  } catch (e) {
    await dejarConstancia();
    console.error(`\nLo último del registro del bot:\n${registro.slice(-25).join("\n")}`);
    throw e;
  } finally {
    bot?.kill();
    await navegador?.close();
    await servidor.close();
  }

  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Captura en ${fileURLToPath(CAPTURAS)}6-whatsapp-simulado.png. La cita se queda (el ${DIA} en Norte).`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
