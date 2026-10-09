/**
 * Sin internet (subfase 1.7), contra el build con su service worker (o contra la vista previa con --url): recepción
 * entra con internet y ve su agenda; se corta la red y la agenda se queda, con el aviso y sin nada que edite; se recarga
 * sin red y abre la copia del día guardada en el aparato, solo para ver; vuelve la red y la app sigue sola. Además: la
 * pantalla de entrar dice que sin internet no se entra, y «Cambiar de usuario» borra la copia.
 *
 *   corepack pnpm --filter @crm/web build && node scripts/sin-red.ts [--url https://…]
 *
 * El service worker solo se registra en un contexto seguro: localhost o HTTPS. Usa los usuarios ficticios: no se corre a
 * la vez que las pruebas de punta a punta.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { bien, capturas, esperarAgenda, exigir, fallas, medidas } from "../e2e/comun.ts";
import { quieta } from "./pantallas.ts";
import { GPU, perfil } from "./perfiles.ts";
import { servir } from "./servidor.ts";
import { conSesion, prepararSesiones } from "./sesiones.ts";

const i = process.argv.indexOf("--url");
const local = i >= 0 ? null : await servir(fileURLToPath(new URL("../dist", import.meta.url)));
const base = i >= 0 ? process.argv[i + 1]! : local!.url;
const { captura, seguir, dejarConstancia } = capturas(new URL("../../../capturas/1.7/sin-red/", import.meta.url));

const navegador = await chromium.launch({ args: GPU });
console.log(`Sin internet, sobre ${base}`);

/** Lo que hay en el almacén del aparato */
const copiaGuardada = (p: Page, clave: string) => p.evaluate((k) => localStorage.getItem(k), clave);

try {
  for (const tam of ["pc-1280", "iphone13"] as const) {
    console.log(`\n${perfil(tam).nombre}:`);
    // una sesión nueva en cada tamaño: «Cambiar de usuario» (paso 5) cierra la suya en el servidor
    const norte = (await prepararSesiones(["norte"])).get("norte")!;
    const clave = `crm.copia.${norte.credencial.usuario_id}`;
    const contexto = await navegador.newContext({ ...perfil(tam).contexto, serviceWorkers: "allow" });
    await conSesion(contexto, norte);
    const p = await contexto.newPage();
    seguir(p);
    const errores: string[] = [];
    p.on("pageerror", (e) => errores.push(String(e)));

    // 1. Con internet: la agenda, el service worker listo y la copia del día guardada
    await p.goto(base);
    await esperarAgenda(p);
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await p.waitForFunction((k) => !!localStorage.getItem(k), clave, { timeout: 10_000 });
    const enLinea = await p.locator(".agenda-dia [data-cita], .agenda-dia .agenda-cita").count();
    const copia = JSON.parse((await copiaGuardada(p, clave)) ?? "{}") as { citas?: unknown[]; dia?: string };
    exigir(!!copia.citas, `con internet, la agenda de hoy queda guardada en el aparato: ${copia.citas?.length} citas del ${copia.dia}`);

    // 2. Se va el internet con la agenda abierta: se queda, con el aviso, y no se edita
    await contexto.setOffline(true);
    const aviso = p.locator(".agenda-sin-red");
    await aviso.waitFor();
    exigir((await aviso.textContent())?.includes("No se puede cambiar nada") === true, `se va la red: el aviso lo dice («${(await aviso.textContent())?.trim()}»)`);
    exigir(await p.getByRole("button", { name: /^Pacientes/ }).isDisabled(), "Pacientes se apaga (necesita internet)");
    if (tam === "pc-1280") {
      const carril = await p.locator(".agenda-carril").first().boundingBox();
      if (carril) await p.mouse.click(carril.x + carril.width * 0.92, carril.y + carril.height * 0.7);
      await p.waitForTimeout(600);
      exigir((await p.getByRole("dialog", { name: "Nueva cita" }).count()) === 0, "un clic en un hueco no abre la cita nueva");
    } else {
      exigir((await p.getByRole("button", { name: "Nueva cita" }).count()) === 0, "no está «Nueva cita»");
    }
    const cita = p.locator(".agenda-dia [data-cita]").first();
    if (await cita.count()) {
      await cita.click();
      const ficha = p.locator(".agenda-ficha");
      await ficha.waitFor();
      const botones = await ficha.getByRole("button").allTextContents();
      exigir(botones.length === 1 && botones[0] === "Cerrar", `la ficha de una cita solo se lee: ${botones.join(", ")}`);
      await quieta(p);
      await captura(p, `${tam}-1-ficha-sin-red.png`);
      await ficha.getByRole("button", { name: "Cerrar" }).click();
      await ficha.waitFor({ state: "detached" });
    }
    await quieta(p);
    await captura(p, `${tam}-2-se-fue-la-red.png`);
    await medidas(p, `la agenda sin internet en ${tam}`);

    // 3. Se recarga sin red: abre la copia del día, solo para ver
    await p.reload();
    await p.locator(".agenda-sin-red").waitFor({ timeout: 20_000 });
    const texto = (await p.locator(".agenda-sin-red").textContent()) ?? "";
    exigir(texto.includes("guardada en este aparato"), `sin red desde el arranque: la agenda guardada («${texto.trim()}»)`);
    const sinRed = await p.locator(".agenda-dia [data-cita], .agenda-dia .agenda-cita").count();
    exigir(sinRed === enLinea, `las mismas citas que con internet: ${sinRed} de ${enLinea}`);
    exigir((await p.getByRole("button", { name: /^Pacientes/ }).count()) === 0, "sin Pacientes, Personal ni bitácora: piden internet");
    exigir((await p.getByRole("tab", { name: "Semana" }).count()) === 0, "solo el Día guardado: sin Semana ni Mes");
    await quieta(p);
    await captura(p, `${tam}-3-abre-sin-red.png`);
    await medidas(p, `la agenda guardada en ${tam}`);

    // 4. Vuelve la red: la app sigue sola, en vivo
    await contexto.setOffline(false);
    await p.locator(".agenda-en-vivo[data-canal='en_vivo']").waitFor({ timeout: 30_000 });
    exigir((await p.locator(".agenda-sin-red").count()) === 0, "vuelve la red: la app sigue sola, en vivo y sin el aviso");

    // 5. «Cambiar de usuario» borra la copia; sin red, entrar dice que hace falta internet
    await p.getByRole("button", { name: "Cambiar de usuario" }).click();
    await p.getByRole("heading", { name: /¿Quién eres\?|Entrar/ }).waitFor();
    exigir((await copiaGuardada(p, clave)) === null, "«Cambiar de usuario» borra la agenda guardada del aparato");
    await contexto.setOffline(true);
    await p.reload();
    await p.locator(".acceso-sin-red").waitFor({ timeout: 20_000 });
    exigir(true, "sin red, la pantalla de entrar dice que hace falta internet");
    await captura(p, `${tam}-4-entrar-sin-red.png`);
    await medidas(p, `entrar sin internet en ${tam}`);
    exigir(errores.length === 0, "sin errores de JavaScript", errores.slice(0, 3).join(" · "));
    await contexto.close();
  }
} catch (e) {
  console.error(`\nSe detuvo: ${(e as Error).message.split("\n")[0]}`);
  await dejarConstancia();
  fallas.push("se detuvo");
} finally {
  await navegador.close();
  local?.servidor.close();
}
if (fallas.length) {
  console.log(`\nSIN INTERNET: ${fallas.length} falla(s)`);
  process.exit(1);
}
bien("SIN INTERNET: todo en verde");
