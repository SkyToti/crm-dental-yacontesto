/**
 * De punta a punta con el bot (subfase 1.5): un WhatsApp simulado agenda en el CRM y la cita aparece en vivo.
 *
 *   corepack pnpm --filter @crm/web e2e:whatsapp
 *
 * Necesita al lado el repo del bot (../recepcionista-ia-whatsapp, con su npm install) y una llave de Anthropic que
 * funcione en su .env: usa el modelo de verdad (centavos). Por eso no va en `e2e`. Cómo se levanta el bot: bot.ts.
 *
 * 1. YaContesto emite una llave de Norte, y el CRM corre en local (Vite, con sus funciones de Vercel).
 * 2. El bot corre en local con CRM_URL apuntando a ese CRM y su CRM_LLAVE.
 * 3. Recepción de Norte mira el jueves en la agenda (Playwright). `npm run simulate` del bot manda los mensajes del
 *    paciente como los mandaría WhatsApp; el bot consulta el CRM y agenda.
 * 4. La cita aparece en la pantalla de recepción en vivo, con el punto de WhatsApp: captura.
 *
 * Trabaja en el jueves de dentro de 3 semanas en Norte (ese día solo atiende Solís). La cita se queda, para verla en la
 * app; la siguiente corrida de esta prueba, de e2e:dia o de e2e:asistente borra la cuenta del asistente y lo suyo.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright";
import { createServer } from "vite";
import { minutoLocal } from "@crm/dominio/agenda";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import { emitirLlave } from "@crm/db/semilla/llave";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo } from "@crm/db/semilla/usuarios";
import { rangoDe } from "../src/datos/rango.ts";
import { arrancarBot, configDelBot, juevesDelBot, llaveDeAnthropic, quitarAsistentesViejos, type Bot } from "./bot.ts";
import { bien, capturas, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, irAlDia } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.5/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const PUERTO_CRM = 5200;
const PUERTO_BOT = 3010;
const n = nube(); // carga .env.local
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const hoy = fechaLocalYMD(new Date(), ZONA);
const { dia: DIA, dicho: DIA_DICHO } = juevesDelBot(hoy);

async function main() {
  const anthropic = await llaveDeAnthropic();

  console.log(`0. Preparando (el jueves de prueba: ${DIA}, en Norte)…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const norte = credenciales.find((c) => c.clave === "norte")!;
  await quitarAsistentesViejos(n);
  const emitida = await emitirLlave(n, { empresa: EMPRESA_EJEMPLO, sucursal: "Norte", nombre: "Recepcionista de WhatsApp de Norte (prueba con el bot)" });
  bien(`la llave de Norte (${emitida.prefijo}…) y su cuenta de asistente`);

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PUERTO_CRM } });
  await servidor.listen();
  const base = `http://localhost:${PUERTO_CRM}/`;

  let bot: Bot | null = null;
  let navegador: Browser | null = null;
  try {
    bot = await arrancarBot({ crm: `http://localhost:${PUERTO_CRM}`, llave: emitida.llave, anthropic, puerto: PUERTO_BOT, config: await configDelBot(n, ZONA) });
    exigir(bot.arranco, `el bot arranca en local (puerto ${PUERTO_BOT}), con CRM_URL apuntando al CRM en local`);
    exigir(bot.sinErrores, "sin errores al arrancar");

    // ── Recepción mira el jueves ──
    navegador = await chromium.launch();
    const pN = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pN);
    await pN.goto(base);
    await entrar(pN, norte.correo, norte.contrasena);
    await inscribirCon(pN, "norte", captura);
    await esperarAgenda(pN);
    await irAlDia(pN, DIA);
    await pN.getByText("En vivo", { exact: true }).waitFor({ timeout: 15_000 });
    bien(`recepción de Norte mira el ${DIA_DICHO} en la agenda, en vivo`);

    // ── El paciente escribe por WhatsApp (simulado) ──
    console.log("\n   La conversación (lo que diría el paciente y lo que contesta el bot, de su registro):");
    let cita: { id: string; rango: string; origen: string } | null = null;
    await bot.conversar(
      [
        `Hola, soy Ana Simulación (ficticia). ¿Me agendas una limpieza el ${DIA_DICHO} a las 11 de la mañana?`,
        "Sí, confírmala por favor.",
        `Sí: Ana Simulación (ficticia), limpieza, el ${DIA_DICHO} a las 11:00 a.m.`,
      ],
      async () => {
        const filas = await n.leer<{ id: string; rango: string; origen: string }>("citas", `select=id,rango,origen&${EMPRESA}&creada_por=eq.${emitida.usuario}`);
        cita = filas[0] ?? null;
        return !!cita;
      },
    );
    const laCita = cita as { id: string; rango: string; origen: string } | null;
    exigir(!!laCita && laCita.origen === "whatsapp", "el bot agendó en el CRM: la cita es de WhatsApp y la creó la cuenta del asistente");
    const inicio = laCita ? rangoDe(laCita.rango)!.inicio : null;
    exigir(!!inicio && fechaLocalYMD(inicio, ZONA) === DIA && minutoLocal(inicio, ZONA) === 11 * 60, `el ${DIA_DICHO} a las 11:00, como lo pidió`);

    const enPantalla = pN.locator(`[data-cita="${laCita?.id}"]`);
    await enPantalla.waitFor({ timeout: 15_000 });
    exigir((await enPantalla.locator(".agenda-cita-whatsapp").count()) === 1, "y aparece en vivo en la pantalla de recepción, con el punto de WhatsApp");
    await captura(pN, "6-whatsapp-simulado.png");
    console.log(`   El modelo contestó ${bot.vueltas()} veces (cada vuelta, en el registro del bot: 📊 Tokens).`);
  } catch (e) {
    await dejarConstancia();
    if (bot) console.error(`\nLo último del registro del bot:\n${bot.registro.slice(-25).join("\n")}`);
    throw e;
  } finally {
    bot?.detener();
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
