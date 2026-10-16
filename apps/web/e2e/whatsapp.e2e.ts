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
 * 6. F2.3: Rosa (ficticia) tiene cita mañana en Norte. El cron de los recordatorios corre contra un Meta falso en local
 *    (bot.ts: metaFalso) y le manda una vez la plantilla, con su primer nombre, la clínica, el día y la hora; otro corrido
 *    no manda nada. Rosa toca «Sí, ahí estaré» (npm run simulate --boton): el bot usa confirmar_cita, la cita queda
 *    confirmada por WhatsApp en el CRM y la agenda de recepción lo ve en vivo, con su ficha («Confirmó por WhatsApp · …»).
 *    Después recepción anota por teléfono que siempre no puede. Al terminar, Rosa se va y las citas de la semilla de
 *    mañana se quedan sin el recordatorio que les apartó el cron (a ellas les llegó solo al Meta falso).
 *
 * Trabaja en el jueves de dentro de 3 semanas en Norte (ese día solo atiende Solís). La cita se queda, para verla en la
 * app; la siguiente corrida de esta prueba, de e2e:dia o de e2e:asistente borra la cuenta del asistente y lo suyo. El
 * precio de la limpieza regresa al de la semilla al terminar (y al empezar, si una corrida anterior se quedó a medias).
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright";
import { createServer } from "vite";
import { masDias, minutoLocal } from "@crm/dominio/agenda";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { emitirLlave } from "@crm/db/semilla/llave";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo } from "@crm/db/semilla/usuarios";
import { rangoDe } from "../src/datos/rango.ts";
import { arrancarBot, configDelBot, correrRecordatorios, juevesDelBot, llaveDeAnthropic, metaFalso, quitarAsistentesViejos, type Bot } from "./bot.ts";
import { bien, capturas, enClinica, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, irAlDia, medidas, salirDeClinica } from "./comun.ts";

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
// F2.3: Rosa tiene cita mañana y le sale el recordatorio. Ids fijos (ficticios): así una corrida que se quedó a medias
// se limpia al empezar la siguiente
const ROSA = "f2300000-0000-4000-8000-000000000001";
const CITA_DE_ROSA = "f2300000-0000-4000-8000-000000000002";
const ROSA_E164 = "+520000004303";
const ROSA_WHATSAPP = "5210000004303"; // como la identifica WhatsApp: con el 1 de los celulares de México
const PUERTO_META = 3020;
const INICIO_DE_LA_PRUEBA = new Date().toISOString();
const MANANA = masDias(hoy, 1);
const DIAS_DE_LA_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MANANA_DICHO = `${DIAS_DE_LA_SEMANA[new Date(`${MANANA}T12:00:00Z`).getUTCDay()]} ${Number(MANANA.slice(8))} de ${MESES[Number(MANANA.slice(5, 7)) - 1]}`;
const mananaA = (min: number) => instanteLocal(`${MANANA}T${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00`, ZONA);
/** Rosa y su cita se van (las pone la prueba) */
async function quitarARosa() {
  await n.borrar("citas", `paciente_id=eq.${ROSA}`);
  await n.borrar("pacientes", `id=eq.${ROSA}`);
}

async function main() {
  const anthropic = await llaveDeAnthropic();

  console.log(`0. Preparando (el jueves de prueba: ${DIA}, en Norte)…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const norte = credenciales.find((c) => c.clave === "norte")!;
  const duena = credenciales.find((c) => c.clave === "duena")!;
  await quitarAsistentesViejos(n);
  await quitarARosa(); // F2.3: si una corrida anterior se quedó a medias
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

    // ── F2.3: el recordatorio del día anterior, y el «sí» del paciente llega en vivo a la agenda ──
    console.log(`\n   F2.3, el recordatorio de mañana (${MANANA}) y lo que contesta la paciente:`);
    const [norteId, solisId] = [
      (await n.leer<{ id: string }>("sucursales", `select=id&${EMPRESA}&nombre=eq.Norte`))[0]!.id,
      (await n.leer<{ id: string }>("doctores", `select=id&${EMPRESA}&cedula=eq.0000004`))[0]!.id,
    ];
    await n.insertar("pacientes", [{ id: ROSA, empresa_id: EMPRESA_EJEMPLO, nombre: "Rosa Recordatorio (ficticia)", telefono: ROSA_E164 }]);
    // Su cita de mañana en Norte, puesta como la agendaría recepción: en el primer hueco de Solís desde las 9:00
    let suHora = -1;
    for (let min = 9 * 60; min <= 18 * 60 && suHora < 0; min += 30) {
      const ok = await n
        .insertar("citas", [{ id: CITA_DE_ROSA, empresa_id: EMPRESA_EJEMPLO, sucursal_id: norteId, doctor_id: solisId, paciente_id: ROSA, rango: `[${mananaA(min).toISOString()},${mananaA(min + 30).toISOString()})`, estado: "agendada" }])
        .then(() => true, () => false);
      if (ok) suHora = min;
    }
    exigir(suHora > 0, `Rosa Recordatorio (ficticia) tiene cita mañana en Norte a las ${Math.floor(suHora / 60)}:${String(suHora % 60).padStart(2, "0")} con Solís`);

    const meta = await metaFalso(PUERTO_META);
    try {
      const corrido = await correrRecordatorios({ crm: `http://localhost:${PUERTO_CRM}`, llave: emitida.llave, meta: PUERTO_META, config });
      const resumen = corrido.registro.find((r) => r.includes("📬 [RECORDATORIOS]")) ?? "(sin resumen)";
      exigir(corrido.codigo === 0, `el cron corre y termina bien (código ${corrido.codigo})`, corrido.registro.slice(-8).join(" | "));
      console.log(`   ${resumen.trim()}`);
      const aRosa = meta.recibidos.filter((m) => m.a === ROSA_WHATSAPP);
      const hora = `${suHora / 60 % 12 === 0 ? 12 : Math.floor(suHora / 60) % 12}:${String(suHora % 60).padStart(2, "0")} ${suHora < 12 * 60 ? "a.m." : "p.m."}`;
      exigir(
        aRosa.length === 1 && aRosa[0]!.plantilla === "recordatorio_de_cita" && aRosa[0]!.idioma === "es_MX" &&
          JSON.stringify(aRosa[0]!.valores) === JSON.stringify(["Rosa", "Clínica Dental Ejemplo (ficticia)", MANANA_DICHO, hora]),
        `a Rosa le sale una vez la plantilla, con su primer nombre, la clínica, «mañana ${MANANA_DICHO}» y la hora (${hora})`,
        JSON.stringify(aRosa),
      );
      exigir(meta.recibidos.every((m) => m.plantilla === "recordatorio_de_cita"), `todo lo que salió es la plantilla (${meta.recibidos.length} recordatorios de mañana en Norte, al Meta falso)`);
      const [apartada] = await n.leer<{ recordatorio_en: string | null }>("citas", `select=recordatorio_en&id=eq.${CITA_DE_ROSA}`);
      exigir(!!apartada?.recordatorio_en, "en el CRM, su cita ya tiene su recordatorio");
      const antes = meta.recibidos.length;
      const otroCorrido = await correrRecordatorios({ crm: `http://localhost:${PUERTO_CRM}`, llave: emitida.llave, meta: PUERTO_META, config });
      exigir(otroCorrido.codigo === 0 && meta.recibidos.length === antes, "el cron otra vez (el de las 13:00): no manda nada, ni a ella ni a nadie");
    } finally {
      await meta.cerrar();
    }

    // Recepción mira mañana, en vivo
    await irAlDia(pN, MANANA);
    await pN.getByText("En vivo", { exact: true }).waitFor({ timeout: 15_000 });
    const suBloque = pN.locator(`[data-cita="${CITA_DE_ROSA}"]`);
    await suBloque.waitFor({ timeout: 15_000 });
    exigir((await suBloque.getAttribute("data-confirmacion")) === null, "recepción ve mañana la cita de Rosa, todavía sin confirmar");

    // La paciente toca «Sí, ahí estaré» (y, si el bot le pregunta de cuál cita, le dice que la de mañana)
    let confirmada = false;
    const respuestasDeRosa = await bot.conversar(
      ["🔘 Sí, ahí estaré", "Sí, la de mañana", "Sí, confírmala por favor"],
      async () => {
        const [c] = await n.leer<{ confirmacion: string | null; confirmacion_origen: string | null }>("citas", `select=confirmacion,confirmacion_origen&id=eq.${CITA_DE_ROSA}`);
        confirmada = c?.confirmacion === "confirmada" && c.confirmacion_origen === "whatsapp";
        return confirmada;
      },
      ROSA_WHATSAPP,
    );
    exigir(confirmada, `el «sí» quedó anotado en el CRM: confirmada, por WhatsApp (${respuestasDeRosa.length} mensaje(s) de la paciente)`);
    exigir(!respuestasDeRosa.some((r) => r.includes("Te comunico con el equipo")), "y el bot no la pasó a una persona (el candado no se disparó)", respuestasDeRosa.join(" | "));
    await pN.locator(`[data-cita="${CITA_DE_ROSA}"][data-confirmacion="confirmada"]`).waitFor({ timeout: 15_000 });
    bien("la agenda de recepción lo ve en vivo: la cita se marca como confirmada");
    await captura(pN, "8-recordatorio-confirmado.png");
    await suBloque.click();
    const ficha = pN.locator(`[data-ficha="${CITA_DE_ROSA}"]`);
    await ficha.waitFor();
    const dicho = (await ficha.locator("dd[data-confirmacion]").textContent()) ?? "";
    exigir(/^Confirmó por WhatsApp · /.test(dicho), `y su ficha dice quién y cuándo: «${dicho}»`);
    await captura(pN, "9-ficha-confirmada.png");
    await medidas(pN, "la ficha de la cita confirmada en 1280");

    // Rosa llama: siempre no puede. Recepción lo anota desde la ficha
    await ficha.getByRole("button", { name: "Avisó que no puede", exact: true }).click();
    await pN.locator(`[data-cita="${CITA_DE_ROSA}"][data-confirmacion="no_puede"]`).waitFor({ timeout: 15_000 });
    const [porTelefono] = await n.leer<{ confirmacion: string | null; confirmacion_origen: string | null }>("citas", `select=confirmacion,confirmacion_origen&id=eq.${CITA_DE_ROSA}`);
    exigir(porTelefono?.confirmacion === "no_puede" && porTelefono.confirmacion_origen === "recepcion", "recepción anota por teléfono que no puede: en la base, «no_puede» por recepción");
    await suBloque.click();
    exigir(/^Avisó que no puede venir \(lo anotó recepción\) · /.test((await pN.locator(`[data-ficha="${CITA_DE_ROSA}"] dd[data-confirmacion]`).textContent()) ?? ""), "y la ficha lo dice");
    await captura(pN, "10-recepcion-no-puede.png");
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
    // F2.3: Rosa y su cita se van, y las citas de la semilla de mañana se quedan sin el recordatorio que les apartó el cron
    await quitarARosa().catch((e: Error) => console.error(`No se pudo quitar a Rosa: ${e.message}`));
    await n.cambiar("citas", `${EMPRESA}&recordatorio_en=gte.${INICIO_DE_LA_PRUEBA}`, { recordatorio_en: null }).catch((e: Error) => console.error(`No se pudieron quitar los recordatorios: ${e.message}`));
  }

  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Captura en ${fileURLToPath(CAPTURAS)}6-whatsapp-simulado.png. La cita se queda (el ${DIA} en Norte).`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
