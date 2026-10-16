/**
 * De punta a punta con el bot (subfase 1.5): un WhatsApp simulado agenda en el CRM y la cita aparece en vivo.
 *
 *   corepack pnpm --filter @crm/web e2e:whatsapp
 *
 * Necesita al lado el repo del bot (../recepcionista-ia-whatsapp, con su npm install) y una llave de Anthropic que
 * funcione en su .env: usa el modelo de verdad (centavos). Por eso no va en `e2e`. Cómo se levanta el bot: bot.ts.
 *
 * 1. YaContesto emite una llave de Norte, y el CRM corre en local (Vite, con sus funciones de Vercel).
 * 2. El bot corre en local con CRM_URL apuntando a ese CRM y su CRM_LLAVE. Su config trae a propósito otro precio de
 *    la limpieza ($555): desde F2.2 el bot no lo dice, dice el del CRM.
 * 3. F2.2: un paciente pregunta cuánto cuesta una limpieza y el bot dice la de la base ($600, la de la semilla). La
 *    dueña la cambia en «Clínica» a $683 (Playwright) y, sin reiniciar el bot, otro paciente pregunta y oye $683.
 * 4. Recepción de Norte mira el jueves en la agenda (Playwright). `npm run simulate` del bot manda los mensajes del
 *    paciente como los mandaría WhatsApp; el bot consulta el CRM y agenda, y la confirmación nombra al doctor (F2.2).
 * 5. La cita aparece en la pantalla de recepción en vivo, con el punto de WhatsApp: captura.
 *
 * Trabaja en el jueves de dentro de 3 semanas en Norte (ese día solo atiende Solís). La cita se queda, para verla en la
 * app; la siguiente corrida de esta prueba, de e2e:dia o de e2e:asistente borra la cuenta del asistente y lo suyo. El
 * precio de la limpieza regresa al de la semilla al terminar (y al empezar, si una corrida anterior se quedó a medias).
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
import { bien, capturas, enClinica, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, irAlDia, salirDeClinica } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.5/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const PUERTO_CRM = 5200;
const PUERTO_BOT = 3010;
const n = nube(); // carga .env.local
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const hoy = fechaLocalYMD(new Date(), ZONA);
const { dia: DIA, dicho: DIA_DICHO } = juevesDelBot(hoy);
// F2.2: la limpieza de la semilla, el precio que le pone la dueña (uno raro, para que no se confunda con nada) y el que
// lleva a propósito el config del bot (no lo debe decir)
const PRECIO_DE_LA_SEMILLA = 600;
const PRECIO_NUEVO = 683;
const PRECIO_DEL_CONFIG = "$555 MXN";
// Los dos pacientes que preguntan el precio, cada uno en su conversación (lada 000: ficticios)
const PACIENTE_ANTES = "5210000004301";
const PACIENTE_DESPUES = "5210000004302";

async function main() {
  const anthropic = await llaveDeAnthropic();

  console.log(`0. Preparando (el jueves de prueba: ${DIA}, en Norte)…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const norte = credenciales.find((c) => c.clave === "norte")!;
  const duena = credenciales.find((c) => c.clave === "duena")!;
  await quitarAsistentesViejos(n);
  // si una corrida anterior se quedó a medias, la limpieza regresa al precio de la semilla
  await n.cambiar("servicios", `${EMPRESA}&nombre=eq.Limpieza`, { precio: PRECIO_DE_LA_SEMILLA });
  const emitida = await emitirLlave(n, { empresa: EMPRESA_EJEMPLO, sucursal: "Norte", nombre: "Recepcionista de WhatsApp de Norte (prueba con el bot)" });
  bien(`la llave de Norte (${emitida.prefijo}…) y su cuenta de asistente`);

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PUERTO_CRM } });
  await servidor.listen();
  const base = `http://localhost:${PUERTO_CRM}/`;

  let bot: Bot | null = null;
  let navegador: Browser | null = null;
  try {
    // El config del bot, con el catálogo del CRM… y a propósito otro precio de la limpieza: el bot no lo debe decir
    const config = await configDelBot(n, ZONA);
    config.services = config.services.map((s) => (s.name === "Limpieza" ? { ...s, price: PRECIO_DEL_CONFIG } : s));
    bot = await arrancarBot({ crm: `http://localhost:${PUERTO_CRM}`, llave: emitida.llave, anthropic, puerto: PUERTO_BOT, config });
    exigir(bot.arranco, `el bot arranca en local (puerto ${PUERTO_BOT}), con CRM_URL apuntando al CRM en local`);
    exigir(bot.sinErrores, "sin errores al arrancar");
    navegador = await chromium.launch();

    // ── F2.2: el precio que dice el bot es el del CRM, también después de que la dueña lo cambia ──
    console.log(`\n   El precio de la limpieza (su config dice ${PRECIO_DEL_CONFIG}; el CRM, $${PRECIO_DE_LA_SEMILLA}):`);
    const [antes = ""] = await bot.conversar(["Hola, ¿cuánto cuesta una limpieza?"], async () => true, PACIENTE_ANTES);
    exigir(
      new RegExp(`\\b${PRECIO_DE_LA_SEMILLA}\\b`).test(antes) && !/555/.test(antes),
      `el bot dice el precio del CRM ($${PRECIO_DE_LA_SEMILLA}), no el de su config (${PRECIO_DEL_CONFIG})`,
      antes,
    );
    const pD = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pD);
    await pD.goto(base);
    await entrar(pD, duena.correo, duena.contrasena);
    await inscribirCon(pD, "duena", captura);
    await pD.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor(); // la dueña ve las dos sucursales
    await pD.getByRole("button", { name: /^Norte/ }).click();
    await esperarAgenda(pD);
    const servicios = await enClinica(pD, "Servicios");
    await servicios.getByRole("button", { name: "Cambiar Limpieza", exact: true }).click();
    await servicios.getByLabel("Precio (pesos)").fill(String(PRECIO_NUEVO));
    await servicios.getByRole("button", { name: "Guardar", exact: true }).click();
    await pD.locator(".agenda-aviso", { hasText: `Limpieza: 45 min, $${PRECIO_NUEVO}.00` }).waitFor();
    await captura(pD, "7-la-duena-cambia-el-precio.png");
    const [limpieza] = await n.leer<{ precio: number }>("servicios", `select=precio&${EMPRESA}&nombre=eq.Limpieza`);
    exigir(Number(limpieza?.precio) === PRECIO_NUEVO, `la dueña cambia en «Clínica» la limpieza a $${PRECIO_NUEVO} (la base dice ${limpieza?.precio})`);
    await salirDeClinica(pD);
    const [despues = ""] = await bot.conversar(["Buenas tardes, ¿qué precio tiene la limpieza?"], async () => true, PACIENTE_DESPUES);
    exigir(
      new RegExp(`\\b${PRECIO_NUEVO}\\b`).test(despues) && !/555/.test(despues),
      `sin reiniciar el bot, otro paciente pregunta y oye el precio nuevo ($${PRECIO_NUEVO})`,
      despues,
    );

    // ── Recepción mira el jueves ──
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
    let cita: { id: string; rango: string; origen: string; doctor_id: string } | null = null;
    const respuestas = await bot.conversar(
      [
        `Hola, soy Ana Simulación (ficticia). ¿Me agendas una limpieza el ${DIA_DICHO} a las 11 de la mañana?`,
        "Sí, confírmala por favor.",
        `Sí: Ana Simulación (ficticia), limpieza, el ${DIA_DICHO} a las 11:00 a.m.`,
      ],
      async () => {
        const filas = await n.leer<{ id: string; rango: string; origen: string; doctor_id: string }>(
          "citas",
          `select=id,rango,origen,doctor_id&${EMPRESA}&creada_por=eq.${emitida.usuario}`,
        );
        cita = filas[0] ?? null;
        return !!cita;
      },
    );
    const laCita = cita as { id: string; rango: string; origen: string; doctor_id: string } | null;
    exigir(!!laCita && laCita.origen === "whatsapp", "el bot agendó en el CRM: la cita es de WhatsApp y la creó la cuenta del asistente");
    const inicio = laCita ? rangoDe(laCita.rango)!.inicio : null;
    exigir(!!inicio && fechaLocalYMD(inicio, ZONA) === DIA && minutoLocal(inicio, ZONA) === 11 * 60, `el ${DIA_DICHO} a las 11:00, como lo pidió`);
    // F2.2: la confirmación nombra al doctor de la cita (ese jueves en Norte solo atiende Solís)
    const [suDoctor] = laCita ? await n.leer<{ nombre: string }>("doctores", `select=nombre&id=eq.${laCita.doctor_id}`) : [];
    const confirmacion = respuestas.at(-1) ?? "";
    exigir(
      suDoctor?.nombre === "Dr. Andrés Solís Mora" && /Solís/.test(confirmacion),
      `y la confirmación nombra al doctor con que quedó (${suDoctor?.nombre})`,
      confirmacion,
    );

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
    // la limpieza regresa al precio de la semilla (lo cambió la dueña en la prueba)
    await n.cambiar("servicios", `${EMPRESA}&nombre=eq.Limpieza`, { precio: PRECIO_DE_LA_SEMILLA }).catch((e: Error) => console.error(`No se pudo regresar el precio: ${e.message}`));
  }

  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Captura en ${fileURLToPath(CAPTURAS)}6-whatsapp-simulado.png. La cita se queda (el ${DIA} en Norte).`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
