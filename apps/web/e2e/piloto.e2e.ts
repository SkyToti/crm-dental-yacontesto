/**
 * La prueba de punta a punta de la Clínica Piloto Ficticia (F2.0; docs/decisiones/0013), contra el proyecto de la nube:
 *
 *   corepack pnpm --filter @crm/web e2e:piloto
 *
 * La clínica la dio de alta el comando de F2.0, sin SQL a mano (packages/db/semilla/alta.ts con la hoja que escribe
 * plantilla.ts --piloto), y se queda en la nube: la única empresa que se borra es la demo (4g). Cada corrida les pone a
 * sus cuatro cuentas una contraseña temporal nueva y les quita el factor, como el día de la instalación, y en pantalla
 * (Chromium, en la PC de la clínica, 1280 × 800):
 *   1. sus dos dueños entran con su temporal, inscriben su factor, eligen su contraseña y ven su clínica: sus dos
 *      sucursales y «Personal», y nada de la Clínica Dental Ejemplo;
 *   2. recepción de Matriz entra igual, ve solo Matriz y, en la cita nueva, da de alta a un paciente ficticio con el aviso
 *      de privacidad de la clínica a la vista, y le agenda con la Dra. Lucía;
 *   3. la Dra. Lucía entra igual y ve esa cita en su agenda.
 * Nadie abre ni escribe el expediente: al final, la bitácora no tiene nada del expediente de la piloto y nadie lo consultó.
 * Al empezar, borra lo que dejaron las corridas anteriores: sus citas y sus pacientes (sin expediente).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { createServer } from "vite";
import { contrasenaTemporal } from "@crm/dominio/accesos";
import { masDias } from "@crm/dominio/agenda";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { nube } from "@crm/db/semilla/nube";
import { PILOTO_FICTICIO } from "@crm/db/semilla/plantilla";
import { capturas, clicEnHueco, codigoDe, elegirPorInicio, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, irAlDia, medidas } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/f2.0/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);

const n = nube(); // carga .env.local
const ZONA = "America/Mexico_City";
const NOMBRE = String(PILOTO_FICTICIO.Clínica[0]![0]);
const AVISO = String(PILOTO_FICTICIO.Clínica[0]![1]);
/**
 * El próximo martes, de pasado mañana en adelante: la Dra. Lucía atiende en Matriz de 9 a 14, y al empezar la piloto no
 * tiene ninguna cita. Casi siempre cae en el mes que ya se ve: el Mes no tiene que avanzar (una corrida, el 16-oct, se
 * quedó buscando el día al avanzar de mes justo después de la primera entrada)
 */
const DIA = (() => {
  const hoy = fechaLocalYMD(new Date(), ZONA);
  for (let d = 2; ; d++) if (new Date(`${masDias(hoy, d)}T12:00:00Z`).getUTCDay() === 2) return masDias(hoy, d);
})();

/** Ya entró y su agenda escucha en vivo: la pantalla dejó de acomodarse después de la primera entrada */
async function agendaQuieta(p: Page) {
  await esperarAgenda(p);
  await p.getByText("En vivo", { exact: true }).waitFor({ timeout: 15_000 });
}

interface Cuenta {
  quien: string;
  correo: string;
  usuario: string;
  temporal: string;
}

/** Como el día de la instalación: una contraseña temporal nueva, marcada, y sin factor */
async function comoRecienInstalada(correo: string, quien: string): Promise<Cuenta> {
  const cuenta = (await n.auth.usuarios()).find((u) => u.email === correo);
  if (!cuenta) throw new Error(`No está la cuenta ${correo}: corre primero el alta de la piloto (ver arriba).`);
  const temporal = contrasenaTemporal();
  await n.auth.cambiar(cuenta.id, { password: temporal, app_metadata: { contrasena_temporal: true } });
  for (const f of await n.auth.factores(cuenta.id)) await n.auth.borrarFactor(cuenta.id, f.id);
  return { quien, correo, usuario: cuenta.id, temporal };
}

/** La primera vez: entra con su temporal, inscribe su factor, elige su contraseña y escribe su código una vez más */
async function primeraVez(pagina: Page, c: Cuenta) {
  await entrar(pagina, c.correo, c.temporal);
  const clave = await inscribirCon(pagina, c.quien, captura);
  await pagina.getByRole("heading", { name: "Elige tu contraseña" }).waitFor();
  const propia = `frase de la piloto ${Date.now()}`;
  await pagina.getByLabel("Tu contraseña nueva").fill(propia);
  await pagina.getByLabel("Escríbela otra vez").fill(propia);
  await pagina.getByRole("button", { name: "Guardar y entrar" }).click();
  await pagina.getByRole("heading", { name: "Tu código" }).waitFor();
  await pagina.getByLabel("El número de 6 dígitos de tu app").fill(await codigoDe(clave, c.quien));
  await pagina.getByRole("button", { name: "Entrar", exact: true }).click();
}

async function main() {
  const empresa = (await n.leer<{ id: string; aviso_de_privacidad: string | null }>("empresas", `select=id,aviso_de_privacidad&nombre=eq.${encodeURIComponent(NOMBRE)}`))[0];
  if (!empresa) {
    throw new Error(
      `No está la ${NOMBRE} en la nube. Primero: node packages/db/semilla/plantilla.ts --piloto .pruebas/clinica-piloto-ficticia.xlsx ` +
        "y node packages/db/semilla/alta.ts .pruebas/clinica-piloto-ficticia.xlsx --si --credenciales .pruebas/piloto.json",
    );
  }
  const E = `empresa_id=eq.${empresa.id}`;
  console.log(`0. La ${NOMBRE} (${empresa.id}), el martes de prueba ${DIA}: quito lo de las corridas anteriores y dejo sus cuentas como recién instaladas…`);
  await n.borrar("citas", E);
  let conExpediente = 0;
  for (const p of await n.leer<{ id: string }>("pacientes", `select=id&${E}`)) {
    // un paciente con expediente no se borra (4g): la base dice cuál con el 23503
    await n.borrar("pacientes", `id=eq.${p.id}`).catch(() => conExpediente++);
  }
  exigir(conExpediente === 0, "la piloto no tiene pacientes con expediente");
  const [ramon, marta, recepcion, lucia] = await Promise.all([
    comoRecienInstalada("ramon@piloto.ejemplo.test", "ramon"),
    comoRecienInstalada("marta@piloto.ejemplo.test", "marta"),
    comoRecienInstalada("recepcion.matriz@piloto.ejemplo.test", "recepcion"),
    comoRecienInstalada("dra.lucia@piloto.ejemplo.test", "lucia"),
  ]);
  const matriz = (await n.leer<{ id: string }>("sucursales", `select=id&${E}&nombre=eq.Matriz`))[0]!.id;
  const sillon1 = (await n.leer<{ id: string }>("sillones", `select=id&sucursal_id=eq.${matriz}&nombre=eq.${encodeURIComponent("Sillón 1")}`))[0]!.id;
  const fichaLucia = (await n.leer<{ id: string }>("doctores", `select=id&${E}&usuario_id=eq.${lucia.usuario}`))[0]?.id;
  exigir(Boolean(fichaLucia), "la ficha de la Dra. Lucía está ligada a su cuenta, como la dejó el alta");

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5200 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5200/";
  let navegador: Browser | null = null;
  const erroresDeConsola: string[] = [];
  const nueva = async () => {
    const contexto = await navegador!.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA });
    const p = await contexto.newPage();
    seguir(p);
    p.on("pageerror", (e) => erroresDeConsola.push(e.message));
    await p.goto(base);
    return p;
  };
  try {
    navegador = await chromium.launch();

    // ── 1. Los dos dueños ──
    console.log(`\n1. Sus dos dueños, en pantalla (${base}):`);
    for (const dueno of [ramon, marta]) {
      const p = await nueva();
      await primeraVez(p, dueno);
      await p.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
      const opciones = await p.locator(".donde .reciente-nombre").allTextContents();
      exigir(opciones.join(",") === "Cancún,Matriz", `${dueno.correo} entra con su factor y elige entre sus dos sucursales, y nada más`, opciones.join(","));
      await p.getByRole("button", { name: /^Matriz/ }).click();
      await esperarAgenda(p);
      exigir((await p.locator(".inicio-clinica").textContent())?.includes(`${NOMBRE} · Matriz`) === true, "y ve la agenda de Matriz de su clínica");
      exigir(await p.getByRole("button", { name: "Personal" }).isVisible(), "con «Personal», como dueño");
      await captura(p, `${dueno.quien}-agenda.png`);
      await p.context().close();
    }
    const temporal = (await n.auth.usuarios()).filter((u) => [ramon, marta].some((d) => d.usuario === u.id) && u.app_metadata?.contrasena_temporal !== false);
    exigir(temporal.length === 0, "Supabase ya no tiene a ninguno de los dos marcado con contraseña temporal");

    // ── 2. Recepción de Matriz: el paciente nuevo, con el aviso a la vista, y su cita ──
    console.log("\n2. Recepción de Matriz da de alta a un paciente desde la cita nueva y le agenda:");
    const pR = await nueva();
    await primeraVez(pR, recepcion);
    await agendaQuieta(pR);
    exigir((await pR.locator(".inicio-clinica").textContent())?.includes("Matriz") === true, "recepción entra directo a Matriz, su única sucursal");
    exigir(!(await pR.getByRole("button", { name: "Personal" }).isVisible()), "y no ve «Personal»");
    await irAlDia(pR, DIA);
    await clicEnHueco(pR, sillon1, 10 * 60);
    const ficha = pR.getByRole("dialog", { name: "Nueva cita" });
    await ficha.waitFor();
    await ficha.getByRole("button", { name: "Paciente nuevo: darlo de alta" }).click();
    const alta = ficha.getByRole("form", { name: "Nuevo paciente" });
    await alta.waitFor();
    const enlace = alta.getByRole("link", { name: "Abrir el aviso" });
    const conAviso = await enlace.waitFor({ timeout: 5_000 }).then(
      () => true,
      () => false,
    );
    exigir(
      conAviso && (await enlace.getAttribute("href")) === AVISO && (await enlace.getAttribute("target")) === "_blank",
      "arriba del alta está el aviso de privacidad de la clínica, para abrirlo aparte",
    );
    exigir(
      conAviso && (await alta.locator(".pac-aviso-texto").textContent())?.startsWith("Antes de pedirle sus datos") === true,
      "con lo que toca hacer antes de pedir los datos",
    );
    await medidas(pR, "El alta con el aviso de privacidad, en 1280");
    await captura(pR, "recepcion-alta-con-aviso.png");
    const paciente = `Paciente de la piloto ${Date.now().toString(36)} (ficticio)`;
    await alta.getByLabel("Nombre completo").fill(paciente);
    await alta.getByLabel("Teléfono (celular)").fill(`000 8${String(Date.now()).slice(-2)} ${String(Date.now()).slice(-4)}`);
    await alta.getByRole("button", { name: "Dar de alta" }).click();
    await ficha.locator(".agenda-nueva-paciente", { hasText: paciente }).waitFor();
    await elegirPorInicio(ficha.getByLabel("Servicio"), "Valoración · 30 min"); // desde F2.1 sigue el precio
    await ficha.getByLabel("Doctor").selectOption({ label: "Dra. Piloto" });
    await captura(pR, "recepcion-cita-nueva.png");
    await ficha.getByRole("button", { name: "Agendar", exact: true }).click();
    await pR.getByText(/^Cita nueva:/).waitFor();
    const elPaciente = (await n.leer<{ id: string }>("pacientes", `select=id&${E}&nombre=eq.${encodeURIComponent(paciente)}`))[0];
    const citas = elPaciente
      ? await n.leer<{ id: string; doctor_id: string; sillon_id: string; origen: string; inicio: string }>(
          "citas",
          `select=id,doctor_id,sillon_id,origen,inicio&paciente_id=eq.${elPaciente.id}`,
        )
      : [];
    const cita = citas[0];
    exigir(
      citas.length === 1 &&
        cita!.doctor_id === fichaLucia &&
        cita!.sillon_id === sillon1 &&
        cita!.origen === "recepcion" &&
        Date.parse(cita!.inicio) === instanteLocal(`${DIA}T10:00:00`, ZONA).getTime(),
      "la base guardó la cita: de recepción, con la Dra. Lucía, el martes a las 10:00 en el Sillón 1",
      JSON.stringify(citas),
    );
    await pR.context().close();

    // ── 3. La Dra. Lucía ve su cita ──
    console.log("\n3. La Dra. Lucía entra y ve la cita en su agenda:");
    const pL = await nueva();
    await primeraVez(pL, lucia);
    await agendaQuieta(pL);
    exigir((await pL.locator(".inicio-clinica").textContent())?.includes("Matriz") === true, "la doctora entra directo a Matriz");
    await irAlDia(pL, DIA);
    const bloque = pL.locator(`.agenda-cita[data-cita="${cita?.id ?? "ninguna"}"]`);
    await bloque.waitFor({ timeout: 10_000 }).catch(() => undefined);
    exigir((await bloque.isVisible()) && (await bloque.getAttribute("data-inicio")) === "10:00", "la ve a las 10:00, en su agenda del martes");
    exigir((await bloque.getAttribute("aria-label"))?.includes(paciente) === true, "con el nombre del paciente (un bloque de 30 min lleva sus iniciales)");
    await medidas(pL, "La agenda de la doctora en 1280");
    await captura(pL, "lucia-agenda.png");
    await pL.context().close();

    // ── El expediente, intacto ──
    exigir((await n.contar("bitacora", `${E}&tabla=like.clinico.*`)) === 0, "nadie escribió en el expediente de la piloto (la bitácora no tiene nada de clinico)");
    exigir((await n.contar("consultas", E)) === 0, "y nadie lo abrió (0 consultas)");
    exigir(erroresDeConsola.length === 0, "sin errores en la consola de la app", erroresDeConsola.join(" | "));
  } catch (e) {
    // si truena con la página abierta, lo que mostraba se guarda en capturas/f2.0/falla.png
    await dejarConstancia();
    throw e;
  } finally {
    if (fallas.length) await dejarConstancia();
    await navegador?.close();
    await servidor.close();
  }

  // Las temporales del alta de la piloto viven en .pruebas/piloto.json: esa carpeta no se sube
  exigir(readFileSync(new URL("../../../.gitignore", import.meta.url), "utf8").split(/\r?\n/).some((l) => l.trim() === ".pruebas/"), ".pruebas/ sigue en .gitignore");

  console.log(fallas.length ? `\n✗ ${fallas.length} fallaron:\n  - ${fallas.join("\n  - ")}` : "\n✓ Todo en orden.");
  if (fallas.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
