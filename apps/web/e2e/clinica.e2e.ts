/**
 * La prueba de punta a punta de F2.1 (la clínica se configura sola; docs/decisiones/0014), contra el proyecto de la nube,
 * en la Clínica Dental Ejemplo (datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e:clinica
 *
 * 1. La dueña (PC, 1280 × 800) abre «Clínica» y cierra Norte el viernes de dentro de 5 semanas (motivo de prueba):
 *    la base lo guarda; el Mes y el Día lo dicen cerrado, con su motivo; y la puerta de la recepcionista de WhatsApp (con
 *    una llave que la prueba emite y borra) no lo ofrece: ocupados sale vacío, siguiente-dia salta al sábado y crear
 *    contesta «fuera de horario».
 * 2. Le abre ese viernes de 10 a 12 a la Dra. Ferrer: la agenda y la cita nueva la ofrecen solo a ella y solo en esas
 *    horas; la puerta da de 10 a 12 y agenda ahí, y al cancelar por WhatsApp la cita queda con su motivo.
 * 3. Cambia el precio de la limpieza y la cita nueva lo muestra.
 * 4. Recepción de Norte (en su teléfono, 390 × 664) y la Dra. Ferrer (en la PC) no ven «Clínica», y por la API la base
 *    no deja a recepción cerrar un día ni cambiar el aviso.
 * 5. Recepción cancela una cita con su motivo: la base lo guarda y la ficha lo dice; con el aviso a la vista abre la cita
 *    nueva y el aviso, arriba (D1), no tapa nada de la hoja (avisoSinTapar en 390); «Reactivar» le quita el motivo.
 * 6. Las medidas (sin desborde, nada cortado ni encimado) de cada pestaña de «Clínica» en 1280, 1194 y 390, con capturas.
 *
 * No va dentro de `pnpm check`: necesita la nube y la llave secreta. Al empezar y al terminar quita lo suyo: los días
 * cerrados y abiertos con su motivo de prueba, el precio de la limpieza (el de la semilla), las citas de sus días y la
 * cuenta de asistente que emitió.
 */
import { fileURLToPath } from "node:url";
import { chromium, devices, type Browser, type Page } from "playwright";
import { createServer } from "vite";
import { lunesDe, masDias } from "@crm/dominio/agenda";
import { DOMINIO_DEL_ASISTENTE } from "@crm/dominio/llave";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { emitirLlave } from "@crm/db/semilla/llave";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import {
  avisoSinTapar,
  bien,
  capturas,
  clicEnHueco,
  clienteDeLaApi,
  codigoDe,
  entrar,
  esperarAgenda,
  exigir,
  fallas,
  inscribir as inscribirCon,
  medidas,
  type ClienteApi,
} from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/2.1/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const PUBLICABLE = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const hoy = fechaLocalYMD(new Date(), ZONA);
/** El viernes de dentro de 5 semanas: la semilla trae la semana actual y la siguiente, y ninguna otra prueba usa ese día */
const VIERNES = masDias(lunesDe(masDias(hoy, 35)), 4);
const JUEVES = masDias(VIERNES, -1);
const SABADO = masDias(VIERNES, 1);
const MOTIVO = "Prueba F2.1 (ficticia)";
/** Lo que vale la limpieza en la semilla (packages/db/semilla/semilla.ts) */
const PRECIO_DE_LA_SEMILLA = 600;
const NOMBRE_DE_LA_LLAVE = "Recepcionista de WhatsApp de Norte (prueba de Clínica)";
const TELEFONO = "5210000004301"; // como lo manda WhatsApp; la lada 000 no existe
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const iso = (fecha: string, min: number) => instanteLocal(`${fecha}T${hhmm(min)}:00`, ZONA).toISOString();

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

/** Lo que dejaron las corridas anteriores: sus días por fecha, el precio, sus citas y su cuenta de asistente */
async function limpiar(credenciales: Credencial[]) {
  const motivo = `motivo=eq.${encodeURIComponent(MOTIVO)}`;
  await n.borrar("dias_cerrados", `${EMPRESA}&${motivo}`);
  await n.borrar("dias_abiertos", `${EMPRESA}&${motivo}`);
  await n.cambiar("servicios", `${EMPRESA}&nombre=eq.Limpieza`, { precio: PRECIO_DE_LA_SEMILLA });
  const desde = new Date(Date.parse(iso(JUEVES, 0)) - 12 * 3600_000).toISOString();
  const hasta = iso(masDias(SABADO, 1), 0);
  await n.borrar("citas", `${EMPRESA}&creada_por=in.(${credenciales.map((c) => c.usuario_id).join(",")})&inicio=gte.${desde}&inicio=lt.${hasta}`);
  const deLaPrueba = await n.leer<{ usuario_id: string }>("miembros", `select=usuario_id&${EMPRESA}&puesto=eq.asistente&nombre=eq.${encodeURIComponent(NOMBRE_DE_LA_LLAVE)}`);
  for (const { usuario_id } of deLaPrueba) {
    const pre = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&creado_por=eq.${usuario_id}`);
    await n.borrar("citas", `${EMPRESA}&creada_por=eq.${usuario_id}`);
    if (pre.length > 0) {
      await n.borrar("citas", `${EMPRESA}&paciente_id=in.(${pre.map((p) => p.id).join(",")})`);
      await n.borrar("pacientes", `${EMPRESA}&id=in.(${pre.map((p) => p.id).join(",")})`);
    }
    await n.auth.borrar(usuario_id);
  }
  return deLaPrueba.length;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const tituloDelMes = (ymd: string) => `${MESES[Number(ymd.slice(5, 7)) - 1]} de ${ymd.slice(0, 4)}`;
/** El primer día del mes que está n meses después del de esa fecha */
const mesMas = (ymd: string, n: number) => {
  const total = Number(ymd.slice(0, 4)) * 12 + Number(ymd.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
};

/**
 * Al Mes del día y a su celda, sin adivinar: «Hoy», «Mes» y justo los «Siguiente» que hacen falta, esperando el título de
 * cada mes. irAlDia (comun.ts) cuenta celdas y avanza si no la ve: en 3 de 4 corridas, justo después de cerrar «Clínica»,
 * contó antes de tiempo y avanzó de largo hasta febrero (la app se quedaba en noviembre: lo midió una prueba aparte)
 */
async function alMesDe(p: Page, fecha: string) {
  await p.getByRole("button", { name: "Hoy", exact: true }).click();
  await p.getByRole("tab", { name: "Mes" }).click();
  const titulo = p.locator(".agenda-navega .agenda-fecha");
  await titulo.filter({ hasText: tituloDelMes(hoy) }).waitFor();
  const meses = (Number(fecha.slice(0, 4)) - Number(hoy.slice(0, 4))) * 12 + Number(fecha.slice(5, 7)) - Number(hoy.slice(5, 7));
  for (let i = 1; i <= meses; i++) {
    await p.getByRole("button", { name: "Siguiente" }).click();
    await titulo.filter({ hasText: tituloDelMes(mesMas(hoy, i)) }).waitFor();
  }
  await titulo.filter({ hasText: tituloDelMes(fecha) }).waitFor();
  const celda = p.locator(`.agenda-mes-celda[data-fecha="${fecha}"]:not([data-fuera])`);
  await celda.waitFor();
  return celda;
}
/** Al Día de esa fecha (con rejilla, la lista del teléfono o el día cerrado) */
async function alDia(p: Page, fecha: string) {
  await (await alMesDe(p, fecha)).click();
  await p.locator(".agenda-dia .agenda-lienzo, .agenda-dia .agenda-lista, .agenda-dia .agenda-vacia").first().waitFor();
}

/** Abre «Clínica» en una pestaña */
async function enClinica(p: Page, pestana: string) {
  const dialogo = p.getByRole("dialog", { name: "Clínica", exact: true });
  if (!(await dialogo.isVisible())) {
    await p.getByRole("button", { name: "Clínica", exact: true }).click();
    await dialogo.waitFor();
  }
  await dialogo.getByRole("tab", { name: pestana, exact: true }).click();
  await dialogo.locator(".conf-panel").waitFor();
  return dialogo;
}
async function salirDeClinica(p: Page) {
  await p.getByRole("dialog", { name: "Clínica", exact: true }).getByRole("button", { name: "Regresar (Esc)" }).click();
  await p.getByRole("dialog", { name: "Clínica", exact: true }).waitFor({ state: "detached" });
  await esperarAgenda(p);
}

async function main() {
  console.log(`0. Preparando los usuarios de ejemplo y quitando lo que dejó la corrida anterior (el viernes de prueba: ${VIERNES})…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  const viejas = await limpiar(credenciales);
  bien(`limpio: los días de prueba, la limpieza a $${PRECIO_DE_LA_SEMILLA} y ${viejas} cuenta(s) de asistente de corridas anteriores`);

  const sucursales = await n.leer<{ id: string; nombre: string }>("sucursales", `select=id,nombre&${EMPRESA}`);
  const norte = sucursales.find((s) => s.nombre === "Norte")!.id;
  const [sillon1] = await n.leer<{ id: string }>("sillones", `select=id&sucursal_id=eq.${norte}&nombre=eq.${encodeURIComponent("Sillón 1")}`);
  const doctores = await n.leer<{ id: string; cedula: string }>("doctores", `select=id,cedula&${EMPRESA}`);
  const ferrer = doctores.find((d) => d.cedula === "0000003")!.id;
  const solis = doctores.find((d) => d.cedula === "0000004")!.id;
  const [paciente] = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&creado_por=is.null&order=nombre_busqueda&offset=120&limit=1`);

  // La llave de la recepcionista de WhatsApp de Norte, como la emite YaContesto
  const emitida = await emitirLlave(n, { empresa: EMPRESA_EJEMPLO, sucursal: "Norte", nombre: NOMBRE_DE_LA_LLAVE });
  exigir(emitida.usuario.length > 0 && (await n.auth.usuarios()).some((u) => u.id === emitida.usuario && u.email?.endsWith(`@${DOMINIO_DEL_ASISTENTE}`)), "la llave de prueba abre su cuenta de asistente en Norte");

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5191 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5191/";
  const puerta = async (op: string, cuerpo: unknown) => {
    const r = await fetch(new URL(`api/asistente/v1/${op}`, base), {
      method: "POST",
      headers: { authorization: `Bearer ${emitida.llave}`, "content-type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- lo que contesta la puerta; cada paso revisa lo suyo
    return { status: r.status, cuerpo: (await r.json()) as any };
  };

  let navegador: Browser | null = null;
  const erroresDeConsola: string[] = [];
  try {
    navegador = await chromium.launch();

    // ── 1. La dueña cierra el viernes ──
    console.log(`\n1. La dueña, en la PC (${base}), cierra Norte el viernes ${VIERNES}:`);
    const pD = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pD);
    pD.on("pageerror", (e) => erroresDeConsola.push(`dueña: ${e.message}`));
    await pD.goto(base);
    await entrar(pD, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pD, "duena");
    await pD.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pD.getByRole("button", { name: /^Norte/ }).click();
    await esperarAgenda(pD);
    exigir(await pD.getByRole("button", { name: "Clínica", exact: true }).isVisible(), "la dueña ve «Clínica» en la barra");

    let dialogo = await enClinica(pD, "Días cerrados y abiertos");
    await dialogo.getByLabel("Sucursal").selectOption({ label: "Norte" });
    await dialogo.getByLabel("Quién").selectOption({ label: "Toda la sucursal" });
    await dialogo.getByLabel("Desde").fill(VIERNES);
    await dialogo.getByRole("button", { name: "Otro…" }).click();
    await dialogo.getByLabel("El motivo").fill(MOTIVO);
    await captura(pD, "1-cerrar-el-viernes.png");
    await dialogo.getByRole("button", { name: "Cerrar", exact: true }).click();
    await pD.locator(".agenda-aviso", { hasText: "Listo: Norte cierra" }).waitFor();
    const [cierre] = await n.leer<{ sucursal_id: string; doctor_id: string | null; desde: string; hasta: string }>(
      "dias_cerrados",
      `select=sucursal_id,doctor_id,desde,hasta&${EMPRESA}&motivo=eq.${encodeURIComponent(MOTIVO)}`,
    );
    exigir(cierre?.sucursal_id === norte && cierre.doctor_id === null && cierre.desde === VIERNES && cierre.hasta === VIERNES, "la base guardó el cierre: Norte, toda la sucursal, ese viernes, con su motivo", JSON.stringify(cierre ?? null));
    await dialogo.locator(".conf-renglon", { hasText: "Cierra Norte" }).waitFor({ timeout: 10_000 }).catch(() => undefined);
    exigir((await dialogo.locator(".conf-renglon", { hasText: "Cierra Norte" }).count()) === 1, "y «Clínica» lo enseña entre los próximos");
    await salirDeClinica(pD);

    const celda = await alMesDe(pD, VIERNES);
    await pD.locator(`.agenda-mes-celda[data-fecha="${VIERNES}"][data-cerrado]`).waitFor({ timeout: 10_000 }).catch(() => undefined);
    exigir((await celda.getAttribute("data-cerrado")) !== null && (await celda.getAttribute("aria-label"))?.includes(`cerrado (${MOTIVO})`) === true, "en el Mes, el viernes dice «cerrado», con su motivo", (await celda.getAttribute("aria-label")) ?? "");
    await celda.click();
    await pD.locator(".agenda-dia").waitFor();
    exigir((await pD.locator(".agenda-dia .agenda-vacia").textContent())?.includes(`Norte está cerrada este día: ${MOTIVO}`) === true, "en el Día: «Norte está cerrada este día», con su motivo");
    exigir((await pD.locator(".agenda-carril").count()) === 0 && (await pD.locator(".agenda-doctor").count()) === 0, "sin carriles ni doctores: la cita nueva ni se ofrece");
    await medidas(pD, "El Día cerrado, en 1280");
    await captura(pD, "2-viernes-cerrado.png");

    console.log("\n   La puerta de la recepcionista de WhatsApp (la misma llave del bot), ese viernes:");
    const ocupados = await puerta("ocupados", { fecha: VIERNES });
    exigir(ocupados.status === 200 && JSON.stringify(ocupados.cuerpo.abierto) === "[]" && ocupados.cuerpo.doctores?.length === 0, "ocupados: nada abierto ni nadie libre", JSON.stringify(ocupados.cuerpo));
    const siguiente = await puerta("siguiente-dia", { despues: JUEVES });
    exigir(siguiente.cuerpo.encontrado === true && siguiente.cuerpo.fecha === SABADO && JSON.stringify(siguiente.cuerpo.saltados) === JSON.stringify([VIERNES]), `siguiente-dia desde el jueves se salta el viernes: ${siguiente.cuerpo.fecha}`, JSON.stringify(siguiente.cuerpo));
    const crearViernes = await puerta("crear", { telefono: TELEFONO, nombre: "Paciente de Clínica (ficticia)", servicio: "limpieza", inicio: iso(VIERNES, 11 * 60), duracion_min: 30 });
    exigir(crearViernes.cuerpo.resultado === "fuera_de_horario", "crear el viernes a las 11:00: «fuera de horario»", JSON.stringify(crearViernes.cuerpo));

    // ── 2. Le abre el viernes de 10 a 12 a la Dra. Ferrer ──
    console.log("\n2. La dueña le abre ese viernes a la Dra. Ferrer, de 10 a 12:");
    dialogo = await enClinica(pD, "Días cerrados y abiertos");
    await dialogo.getByRole("tab", { name: "Abrir un día" }).click();
    await dialogo.getByLabel("Sucursal").selectOption({ label: "Norte" });
    await dialogo.getByLabel("Doctor").selectOption({ label: "Dra. Ferrer" });
    await dialogo.getByLabel("Fecha").fill(VIERNES);
    await dialogo.getByLabel("Abre").selectOption("10:00");
    await dialogo.getByLabel("Cierra").selectOption("12:00");
    await dialogo.getByRole("button", { name: "Otro…" }).click();
    await dialogo.getByLabel("El motivo").fill(MOTIVO);
    await dialogo.getByRole("button", { name: "Abrir", exact: true }).click();
    await pD.locator(".agenda-aviso", { hasText: "abre el" }).waitFor();
    const [apertura] = await n.leer<{ doctor_id: string; fecha: string; abre: string; cierra: string }>("dias_abiertos", `select=doctor_id,fecha,abre,cierra&${EMPRESA}&motivo=eq.${encodeURIComponent(MOTIVO)}`);
    exigir(apertura?.doctor_id === ferrer && apertura.fecha === VIERNES && apertura.abre === "10:00:00" && apertura.cierra === "12:00:00", "la base guardó la apertura de la Dra. Ferrer, de 10 a 12", JSON.stringify(apertura ?? null));
    await salirDeClinica(pD);
    await alDia(pD, VIERNES); // ahora sí tiene carriles: lo abierto de 10 a 12
    exigir((await pD.locator(".agenda-dia-cerrado").textContent())?.includes(`Norte cierra este día: ${MOTIVO}. Solo se atiende en las horas que se abrieron`) === true, "con la apertura, el Día dice arriba que Norte cierra y que solo se atiende lo que se abrió");
    const chips = await pD.locator(".agenda-doctor").allTextContents();
    exigir(chips.length === 1 && chips[0]!.includes("Ferrer") && chips[0]!.includes("10:00–12:00"), `y ofrece solo a la Dra. Ferrer, de 10 a 12 (${chips.join(" | ")})`);
    await clicEnHueco(pD, sillon1!.id, 11 * 60);
    let nueva = pD.getByRole("dialog", { name: "Nueva cita" });
    await nueva.waitFor();
    const ofrecidos = await nueva.getByLabel("Doctor").locator("option").allTextContents();
    exigir(JSON.stringify(ofrecidos) === JSON.stringify(["Dra. Ferrer"]), `la cita nueva a las 11:00 ofrece solo a la Dra. Ferrer (${ofrecidos.join(", ")})`);
    exigir(await nueva.locator(".agenda-nueva-cerrado").isVisible(), "y dice que Norte cierra ese día");
    await nueva.getByLabel("Dura").selectOption("180");
    exigir((await nueva.getByLabel("Doctor").locator("option").allTextContents()).join() === "Nadie atiende a esa hora" && (await nueva.locator(".agenda-nueva-fuera").isVisible()), "de 11 a 14, nadie: se sale de lo abierto, y solo se agenda marcándolo fuera de horario");
    await captura(pD, "3-cita-nueva-en-la-apertura.png");
    await nueva.getByRole("button", { name: "Cancelar", exact: true }).click();
    await nueva.waitFor({ state: "detached" });

    const ocupadosAbierto = await puerta("ocupados", { fecha: VIERNES });
    exigir(JSON.stringify(ocupadosAbierto.cuerpo.abierto) === JSON.stringify([{ desde: iso(VIERNES, 600), hasta: iso(VIERNES, 720) }]), "la puerta da abierto solo de 10 a 12", JSON.stringify(ocupadosAbierto.cuerpo.abierto));
    const crearAbierto = await puerta("crear", { telefono: TELEFONO, nombre: "Paciente de Clínica (ficticia)", servicio: "limpieza", inicio: iso(VIERNES, 11 * 60), duracion_min: 30 });
    const [delBot] = crearAbierto.cuerpo.cita ? await n.leer<{ doctor_id: string; origen: string }>("citas", `select=doctor_id,origen&id=eq.${crearAbierto.cuerpo.cita.id}`) : [];
    exigir(crearAbierto.cuerpo.resultado === "listo" && delBot?.doctor_id === ferrer && delBot.origen === "whatsapp", "y agenda ahí, con la Dra. Ferrer, por WhatsApp", JSON.stringify(crearAbierto.cuerpo));
    const cancelada = await puerta("cancelar", { telefono: TELEFONO, cita: crearAbierto.cuerpo.cita?.id });
    const [conMotivo] = await n.leer<{ estado: string; motivo_cancelacion: string | null }>("citas", `select=estado,motivo_cancelacion&id=eq.${crearAbierto.cuerpo.cita?.id}`);
    exigir(cancelada.cuerpo.resultado === "listo" && conMotivo?.estado === "cancelada" && conMotivo.motivo_cancelacion === "El paciente la canceló por WhatsApp", "al cancelar por WhatsApp, la cita queda con su motivo: «El paciente la canceló por WhatsApp»", JSON.stringify(conMotivo ?? null));

    // ── 3. El precio de la limpieza ──
    console.log("\n3. La dueña cambia el precio de la limpieza:");
    dialogo = await enClinica(pD, "Servicios");
    await dialogo.getByRole("button", { name: "Cambiar Limpieza", exact: true }).click();
    await dialogo.getByLabel("Precio (pesos)").fill("650");
    await captura(pD, "4-precio-de-la-limpieza.png");
    await dialogo.getByRole("button", { name: "Guardar", exact: true }).click();
    await pD.locator(".agenda-aviso", { hasText: "Limpieza: 45 min, $650.00" }).waitFor();
    const [limpieza] = await n.leer<{ precio: number }>("servicios", `select=precio&${EMPRESA}&nombre=eq.Limpieza`);
    exigir(Number(limpieza?.precio) === 650, `la base guardó $650 (dice ${limpieza?.precio})`);
    await salirDeClinica(pD);
    await alDia(pD, JUEVES);
    await clicEnHueco(pD, sillon1!.id, 11 * 60);
    nueva = pD.getByRole("dialog", { name: "Nueva cita" });
    await nueva.waitFor();
    const servicios = await nueva.getByLabel("Servicio").locator("option").allTextContents();
    exigir(servicios.includes("Limpieza · 45 min · $650.00"), `la cita nueva ofrece «Limpieza · 45 min · $650.00» (${servicios.filter((s) => s.startsWith("Limpieza")).join(", ")})`);
    await medidas(pD, "La cita nueva con precios, en 1280");
    await captura(pD, "5-cita-nueva-con-el-precio.png");
    await nueva.getByRole("button", { name: "Cancelar", exact: true }).click();
    await nueva.waitFor({ state: "detached" });

    // ── 6. Las medidas de cada pestaña en 1280, 1194 y 390 ──
    console.log("\n6. Las medidas de «Clínica» en la PC, la tableta y el teléfono:");
    const pestanas = ["Sucursales", "Horarios", "Días cerrados y abiertos", "Servicios", "Sillones", "Aviso de privacidad"];
    for (const [ancho, alto] of [[1280, 800], [1194, 834], [390, 844]] as const) {
      await pD.setViewportSize({ width: ancho, height: alto });
      await pD.waitForTimeout(300);
      for (const [i, pestana] of pestanas.entries()) {
        await enClinica(pD, pestana);
        await medidas(pD, `Clínica · ${pestana}, en ${ancho} × ${alto}`);
        await captura(pD, `6-${ancho}-${i + 1}-${pestana.split(" ")[0]!.toLowerCase()}.png`);
      }
    }
    await pD.setViewportSize({ width: 1280, height: 800 });
    await salirDeClinica(pD);

    // ── 4. Recepción y la doctora no ven «Clínica» ──
    console.log("\n4. Recepción de Norte (en su teléfono) y la Dra. Ferrer (en la PC) no ven «Clínica»:");
    const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices["iPhone 13"]!;
    const pT = await (await navegador.newContext({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pT);
    pT.on("pageerror", (e) => erroresDeConsola.push(`recepción: ${e.message}`));
    await pT.goto(base);
    await entrar(pT, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pT, "norte");
    await esperarAgenda(pT);
    exigir((await pT.getByRole("button", { name: "Clínica", exact: true }).count()) === 0, "recepción no ve «Clínica»");
    const pF = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    pF.on("pageerror", (e) => erroresDeConsola.push(`doctora: ${e.message}`));
    await pF.goto(base);
    await entrar(pF, de("ferrer").correo, de("ferrer").contrasena);
    claves.ferrer = await inscribir(pF, "ferrer");
    await pF.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor(); // atiende en Centro y en Norte
    await pF.getByRole("button", { name: /^Norte/ }).click();
    await esperarAgenda(pF);
    exigir((await pF.getByRole("button", { name: "Clínica", exact: true }).count()) === 0, "ni la doctora");
    await pF.close();
    const apiN = await sesionAal2(de("norte"));
    const cierreDeRecepcion = await apiN.from("dias_cerrados").insert({ empresa_id: EMPRESA_EJEMPLO, sucursal_id: norte, desde: SABADO, hasta: SABADO });
    exigir(cierreDeRecepcion.error?.code === "42501", `y por la API, la base no deja a recepción cerrar un día (${cierreDeRecepcion.error?.code ?? "entró"})`);
    const avisoDeRecepcion = await apiN.from("empresas").update({ aviso_de_privacidad: "https://otra.example/aviso" }).eq("id", EMPRESA_EJEMPLO).select("id");
    exigir(!avisoDeRecepcion.error && avisoDeRecepcion.data?.length === 0, "ni cambiar el aviso de privacidad (0 renglones)");

    // ── 5. El motivo de una cancelación, y el aviso arriba en el teléfono (D1) ──
    console.log("\n5. Recepción, en su teléfono, cancela una cita con su motivo; el aviso va arriba y no tapa la hoja:");
    const agendada = await apiN.rpc("agendar_cita", {
      p_sucursal: norte,
      p_doctor: solis,
      p_sillon: sillon1!.id,
      p_paciente: paciente!.id,
      p_servicio: null as unknown as string,
      p_inicio: iso(JUEVES, 12 * 60),
      p_fin: iso(JUEVES, 12 * 60 + 30),
    });
    const C = agendada.data?.[0]?.cita_id ?? "";
    exigir(agendada.data?.[0]?.resultado === "listo", "recepción agenda por la API una cita el jueves a las 12:00");
    await alDia(pT, JUEVES);
    await pT.locator(`.agenda-lista-cita[data-cita="${C}"]`).click();
    let ficha = pT.locator(`.agenda-ficha[data-ficha="${C}"]`);
    await ficha.waitFor();
    await ficha.getByRole("button", { name: "Cancelar la cita", exact: true }).click();
    await ficha.getByRole("button", { name: "El paciente avisó que no viene" }).click();
    await captura(pT, "7-390-el-motivo.png");
    await ficha.getByRole("button", { name: "Cancelar la cita", exact: true }).click();
    await pT.locator(".agenda-aviso", { hasText: "cita cancelada: el paciente avisó que no viene" }).waitFor();
    const [suMotivo] = await n.leer<{ estado: string; motivo_cancelacion: string | null }>("citas", `select=estado,motivo_cancelacion&id=eq.${C}`);
    exigir(suMotivo?.estado === "cancelada" && suMotivo.motivo_cancelacion === "El paciente avisó que no viene", "la base guardó la cancelación con su motivo", JSON.stringify(suMotivo ?? null));
    // Con el aviso a la vista (dura 6 s), la cita nueva: la hoja sube desde abajo y el aviso, arriba, no la tapa
    await pT.getByRole("button", { name: "Nueva cita", exact: true }).click();
    nueva = pT.getByRole("dialog", { name: "Nueva cita" });
    await nueva.waitFor();
    exigir(await pT.locator(".agenda-aviso").isVisible(), "el aviso sigue a la vista con la hoja abierta");
    const caja = await pT.locator(".agenda-aviso").boundingBox();
    exigir(!!caja && caja.y < 60, `el aviso va arriba (a ${Math.round(caja?.y ?? -1)} px del borde)`);
    await avisoSinTapar(pT, "El aviso de la cancelación, en 390 con la cita nueva abierta");
    await medidas(pT, "La cita nueva con precios, en 390");
    await captura(pT, "8-390-aviso-arriba-con-la-hoja.png");
    await nueva.getByRole("button", { name: "Cancelar", exact: true }).click();
    await nueva.waitFor({ state: "detached" });
    await pT.locator(`.agenda-lista-cita[data-cita="${C}"]`).click();
    ficha = pT.locator(`.agenda-ficha[data-ficha="${C}"]`);
    await ficha.waitFor();
    exigir((await ficha.locator("dd[data-estado]").textContent())?.includes("Cancelada · El paciente avisó que no viene") === true, "la ficha de la cancelada dice su motivo");
    await medidas(pT, "La ficha de una cancelada, en 390");
    await ficha.getByRole("button", { name: "Reactivar", exact: true }).click();
    await pT.locator(".agenda-aviso", { hasText: "de vuelta en la agenda" }).waitFor();
    const [reactivada] = await n.leer<{ estado: string; motivo_cancelacion: string | null }>("citas", `select=estado,motivo_cancelacion&id=eq.${C}`);
    exigir(reactivada?.estado === "agendada" && reactivada.motivo_cancelacion === null, "«Reactivar» la regresa y le quita el motivo");

    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en las páginas", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
    // lo de la prueba se va: sus días por fecha, el precio, sus citas y la cuenta de asistente
    await limpiar(credenciales).catch((e: Error) => console.error(`No se pudo limpiar: ${e.message}`));
  }

  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)}. Lo de la prueba ya se quitó de la nube (los días, el precio y la llave).`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
