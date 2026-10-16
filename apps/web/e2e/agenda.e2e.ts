/**
 * La prueba de punta a punta de la subfase 1.4, contra el proyecto de la nube (CRM-DENTAL, datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e:agenda
 *
 * 1. Concurrencia (por la API, con el segundo factor): recepción de Norte y la dueña piden el mismo hueco a la vez,
 *    20 veces; en cada ronda gana una sola y la otra recibe «choque» con la cita de la ganadora. Luego mueven dos
 *    citas al mismo hueco a la vez, 3 veces. Al final, en toda la empresa, 0 pares de citas vivas empalmadas (por
 *    doctor, por sillón y por paciente).
 * 2. En pantalla (Playwright, 1280 × 800, la PC de la clínica), recepción de Norte: la agenda es lo primero que ve.
 *    Agenda en un hueco (busca al paciente con errores), deshace y reactiva; arrastra la cita con su sombra y deshace;
 *    sobre otra cita la sombra se pone en ámbar antes de soltar y la base dice que no; la mueve con el teclado; la
 *    cancela y deshace; en una cita de hoy, «en el sillón», «atendida» y deshacer. Agenda desde la ficha de un
 *    paciente. Cada paso se coteja contra la base con la llave secreta.
 * 3. En vivo: la dueña mira Norte en otro navegador (con la computadora en UTC): se mide cuánto tarda en verse en
 *    su pantalla cada movimiento de recepción (se exige menos de 2 s). Por la API: lo que pasa en Centro no le llega
 *    a recepción de Norte, y sin el segundo factor no llega nada.
 * 3b. Desde la holgura (CRM-H1): desde la ficha, la dueña pasa una cita de Norte a Centro con otro doctor; la pantalla
 *    de recepción de Norte la ve salir en vivo (Realtime no le avisaba: le llega de qué sucursal salió) y «Deshacer» la
 *    regresa. Luego le cambia el doctor; recepción, que solo agenda en Norte, ve «Cambiar doctor» sin otra sucursal.
 * 4. Las medidas (sin desborde y letra de 11 px o más) de Día, Semana y Mes en 1280, 1194 y 390.
 *
 * Trabaja en el lunes de dentro de 3 semanas (y su martes), donde la semilla no tiene citas, y en una cita de hoy
 * fuera de horario (a las 21:00, sin chocar con la semilla). No va dentro de `pnpm check`: necesita la nube y la llave
 * secreta. Al empezar borra las citas que dejaron las corridas anteriores (las que crearon los usuarios de ejemplo).
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { createServer } from "vite";
import { lunesDe, masDias, minutoLocal } from "@crm/dominio/agenda";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { guardarCredenciales, prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import { rangoDe } from "../src/datos/rango.ts";
import {
  bien,
  bloque,
  capturas,
  carril,
  clicEnHueco,
  clienteDeLaApi,
  codigoDe,
  elegirPorInicio,
  enLaFicha,
  entrar,
  esperarAgenda,
  exigir,
  fallas,
  inscribir as inscribirCon,
  irAlDia,
  medidas,
  quieto,
  xDe,
  type ClienteApi,
} from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.4/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const nuevoCliente = () => clienteDeLaApi(n.url, process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const hoy = fechaLocalYMD(new Date(), ZONA);
/** El lunes de dentro de 3 semanas: la semilla trae la semana actual y la siguiente, así que está vacío */
const DIA = lunesDe(masDias(hoy, 21));
const MARTES = masDias(DIA, 1);
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const hora = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const local = (min: number, fecha = DIA) => instanteLocal(`${fecha}T${hhmm(min)}:00`, ZONA);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Fila {
  id: string;
  version: number;
  rango: string;
  estado: string;
  origen: string;
  sucursal_id: string;
  doctor_id: string;
  sillon_id: string | null;
  paciente_id: string;
}
const COLUMNAS = "id,version,rango,estado,origen,sucursal_id,doctor_id,sillon_id,paciente_id";
const leerCita = async (id: string) => (await n.leer<Fila>("citas", `select=${COLUMNAS}&id=eq.${id}`))[0] ?? null;
/** «11:00» del inicio de una fila, en la hora de Cuernavaca */
const inicioDe = (f: Fila | null) => (f ? hora(minutoLocal(rangoDe(f.rango)!.inicio, ZONA)) : "—");
/** Espera a que la base diga lo esperado (la pantalla manda y la base contesta en unos cientos de ms) */
async function enLaBase(id: string, cumple: (f: Fila | null) => boolean, ms = 8000): Promise<Fila | null> {
  const hasta = Date.now() + ms;
  let f = await leerCita(id);
  while (!cumple(f) && Date.now() < hasta) {
    await espera(250);
    f = await leerCita(id);
  }
  return f;
}

const claves: Record<string, string> = {};

/** Una sesión de la API con el segundo factor (aal2), con el factor que ya inscribió en pantalla si lo hay */
async function sesionAal2(c: Credencial): Promise<ClienteApi> {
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
    const { data: f } = await cliente.auth.mfa.listFactors();
    const v = await cliente.auth.mfa.challengeAndVerify({ factorId: f?.totp[0]?.id ?? "", code: await codigoDe(claves[c.clave]!, c.clave) });
    if (v.error) throw new Error(`${c.clave} no pasa su código: ${v.error.message}`);
  }
  // supabase-js no le da a Realtime el token nuevo al pasar el segundo factor (lo que arregla useSesion en la app)
  const { data: s } = await cliente.auth.getSession();
  await cliente.realtime.setAuth(s.session!.access_token);
  return cliente;
}

/** Escucha las citas por la API, como la app; devuelve lo que llega y se resuelve cuando Postgres confirma */
async function escuchar(cliente: ClienteApi, nombre: string) {
  const llegaron: { tipo: string; id: string }[] = [];
  const canal = cliente.channel(`prueba-${nombre}-${Date.now()}`);
  await new Promise<void>((listo, falla) => {
    const t = setTimeout(() => falla(new Error(`${nombre}: Realtime no confirmó la suscripción`)), 15_000);
    canal
      .on("postgres_changes", { event: "*", schema: "public", table: "citas" }, (p) => {
        llegaron.push({ tipo: p.eventType, id: ((p.new as Partial<Fila>).id ?? (p.old as Partial<Fila>).id)! });
      })
      .on("system", {}, (p: { extension?: string; status?: string }) => {
        if (p.extension === "postgres_changes" && p.status === "ok") {
          clearTimeout(t);
          listo();
        }
      })
      .subscribe();
  });
  return { llegaron, cerrar: () => cliente.removeChannel(canal) };
}

// ── En pantalla ──────────────────────────────────────────────────────────────────────────────────────

/** Arrastra una cita a otro minuto y otro sillón; `antesDeSoltar` mira la sombra con el botón todavía apretado */
async function arrastrar(p: Page, id: string, desde: number, a: number, sillonA: string, antesDeSoltar?: () => Promise<void>) {
  await quieto(p, `.agenda-cita[data-cita="${id}"]`);
  const b = (await bloque(p, id).boundingBox())!;
  const deCarril = (await p.locator(`.agenda-carril:has([data-cita="${id}"])`).boundingBox())!;
  const aCarril = (await carril(p, sillonA).boundingBox())!;
  const dx = (await xDe(p, a)) - (await xDe(p, desde));
  const dy = aCarril.y - deCarril.y;
  const x0 = b.x + 14;
  const y0 = b.y + 20;
  await p.mouse.move(x0, y0);
  await p.mouse.down();
  await p.mouse.move(x0 + dx / 2, y0 + dy / 2, { steps: 6 });
  await p.mouse.move(x0 + dx, y0 + dy, { steps: 8 });
  await p.waitForTimeout(200);
  if (antesDeSoltar) await antesDeSoltar();
  await p.mouse.up();
}

/** «Deshacer» del aviso que dice eso (al cambiar de aviso, el que sale y el que entra conviven un instante) */
const deshacer = (p: Page, texto: string | RegExp) => p.locator(".agenda-aviso", { hasText: texto }).getByRole("button", { name: "Deshacer" }).click();

async function main() {
  console.log(`0. Preparando los usuarios de ejemplo y quitando lo que dejó la corrida anterior (el lunes de prueba: ${DIA})…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  await n.borrar("citas", `${EMPRESA}&creada_por=in.(${credenciales.map((c) => c.usuario_id).join(",")})`);
  await n.borrar("pacientes", `${EMPRESA}&creado_por=eq.${de("norte").usuario_id}&nombre=like.Paciente de la agenda*`);

  const sucursales = await n.leer<{ id: string; nombre: string }>("sucursales", `select=id,nombre&${EMPRESA}`);
  const norte = sucursales.find((s) => s.nombre === "Norte")!.id;
  const centro = sucursales.find((s) => s.nombre === "Centro")!.id;
  const sillones = await n.leer<{ id: string; nombre: string }>("sillones", `select=id,nombre&sucursal_id=eq.${norte}&order=nombre`);
  const [s1, s2] = [sillones.find((s) => s.nombre === "Sillón 1")!.id, sillones.find((s) => s.nombre === "Sillón 2")!.id];
  const doctorDe = async (cedula: string) => (await n.leer<{ id: string }>("doctores", `select=id&${EMPRESA}&cedula=eq.${cedula}`))[0]!.id;
  const [solis, ruiz, ferrer] = [await doctorDe("0000004"), await doctorDe("0000001"), await doctorDe("0000003")];
  // Pacientes de la semilla (sin autor): nadie tiene citas el lunes y el martes de prueba
  const pacientes = await n.leer<{ id: string; nombre: string }>("pacientes", `select=id,nombre&${EMPRESA}&creado_por=is.null&order=nombre_busqueda&limit=80`);
  const p = (i: number) => pacientes[i]!.id;
  const nombreDe = (id: string) => pacientes.find((x) => x.id === id)?.nombre ?? "";

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5195 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5195/";
  let navegador: Browser | null = null;
  const erroresDeConsola: string[] = [];
  try {
    navegador = await chromium.launch();

    // ── Entran los dos en pantalla (así inscriben su factor como lo haría una persona) ──
    console.log(`\n   En pantalla (${base}): recepción de Norte en la PC (1280 × 800); la dueña, con la computadora en UTC.`);
    const pN = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pN);
    pN.on("pageerror", (e) => erroresDeConsola.push(`norte: ${e.message}`));
    await pN.goto(base);
    await entrar(pN, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pN, "norte");
    await esperarAgenda(pN);
    exigir(await pN.locator(".agenda-dia").isVisible(), "la agenda es lo primero que ve: el Día de hoy");
    exigir((await pN.locator(".agenda-pagina .agenda-que").textContent()) === "Norte", "en Norte, su sucursal");
    await pN.getByText("En vivo", { exact: true }).waitFor({ timeout: 15_000 });
    bien("y dice «En vivo» cuando Postgres confirma la suscripción");
    await captura(pN, "1-hoy-1280.png");

    const pD = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: "UTC" })).newPage();
    pD.on("pageerror", (e) => erroresDeConsola.push(`dueña: ${e.message}`));
    await pD.goto(base);
    await entrar(pD, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pD, "duena");
    await pD.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pD.getByRole("button", { name: /^Norte/ }).click();
    await esperarAgenda(pD);

    // ── 1. Concurrencia, por la API ──
    console.log(`\n1. Concurrencia (por la API, con aal2): dos sesiones por el mismo hueco, el martes ${MARTES} en Norte:`);
    const apiN = await sesionAal2(de("norte"));
    const apiD = await sesionAal2(de("duena"));
    const agendarPorApi = (cliente: ClienteApi, a: { min: number; dura?: number; fecha?: string; sucursal?: string; doctor?: string; sillon?: string | null; paciente: string; fuera?: boolean }) =>
      cliente.rpc("agendar_cita", {
        p_sucursal: a.sucursal ?? norte,
        p_doctor: a.doctor ?? solis,
        p_sillon: (a.sillon === undefined ? s1 : a.sillon) as string,
        p_paciente: a.paciente,
        p_servicio: null as unknown as string,
        p_inicio: local(a.min, a.fecha).toISOString(),
        p_fin: new Date(local(a.min, a.fecha).getTime() + (a.dura ?? 15) * 60_000).toISOString(),
        p_fuera_de_horario: a.fuera ?? false,
      });
    const cronometrar = async <T>(f: () => PromiseLike<T>) => {
      const t0 = performance.now();
      const r = await f();
      return { r, t0, t1: performance.now() };
    };
    let rondasBien = 0;
    let enVuelo = 0;
    const ganadas = { norte: 0, duena: 0 };
    const malas: string[] = [];
    for (let i = 0; i < 20; i++) {
      const min = 10 * 60 + 15 * i;
      const [a, b] = await Promise.all([
        cronometrar(() => agendarPorApi(apiN, { min, fecha: MARTES, paciente: p(2 * i) })),
        cronometrar(() => agendarPorApi(apiD, { min, fecha: MARTES, paciente: p(2 * i + 1) })),
      ]);
      if (a.t0 < b.t1 && b.t0 < a.t1) enVuelo++;
      const [ra, rb] = [a.r.data?.[0], b.r.data?.[0]];
      const listo = [ra, rb].filter((x) => x?.resultado === "listo");
      const choque = [ra, rb].filter((x) => x?.resultado === "choque");
      if (listo.length === 1 && choque.length === 1 && choque[0]!.choque_id === listo[0]!.cita_id && choque[0]!.choque_por === "doctor") {
        rondasBien++;
        if (ra?.resultado === "listo") ganadas.norte++;
        else ganadas.duena++;
      } else malas.push(`${hora(min)}: ${ra?.resultado ?? a.r.error?.message} / ${rb?.resultado ?? b.r.error?.message}`);
    }
    exigir(
      rondasBien === 20,
      `20 rondas por el mismo hueco: en cada una ganó una sola y la otra recibió el choque con la cita de la ganadora (ganó recepción ${ganadas.norte}, la dueña ${ganadas.duena}; en ${enVuelo} de 20 las dos peticiones estuvieron en vuelo a la vez)`,
      malas.join(" · "),
    );

    // Mover dos citas al mismo hueco, a la vez
    let movidasBien = 0;
    for (let j = 0; j < 3; j++) {
      const base0 = 15 * 60 + 60 * j;
      const x = (await agendarPorApi(apiN, { min: base0, fecha: MARTES, paciente: p(50 + 2 * j), sillon: s2 })).data?.[0];
      const y = (await agendarPorApi(apiD, { min: base0 + 15, fecha: MARTES, paciente: p(51 + 2 * j), sillon: s2 })).data?.[0];
      const destino = (cliente: ClienteApi, c: typeof x) =>
        cliente.rpc("mover_cita", {
          p_cita: c!.cita_id,
          p_version: c!.version,
          p_doctor: solis,
          p_sillon: s2,
          p_inicio: local(base0 + 30, MARTES).toISOString(),
          p_fin: local(base0 + 45, MARTES).toISOString(),
        });
      const [mx, my] = await Promise.all([destino(apiN, x), destino(apiD, y)]);
      const r = [mx.data?.[0], my.data?.[0]];
      const listo = r.filter((z) => z?.resultado === "listo");
      const choque = r.filter((z) => z?.resultado === "choque");
      if (listo.length === 1 && choque.length === 1 && choque[0]!.choque_id === listo[0]!.cita_id) movidasBien++;
    }
    exigir(movidasBien === 3, "3 veces, dos personas mueven dos citas al mismo hueco a la vez: se mueve una y la otra recibe el choque");

    // ── 2. En pantalla: recepción de Norte ──
    console.log(`\n2. En pantalla, recepción de Norte, el lunes de prueba (${DIA}):`);
    await irAlDia(pN, DIA);
    exigir((await pN.locator(".agenda-fecha").textContent())?.startsWith("lunes") === true, `el Mes la lleva al día: ${await pN.locator(".agenda-fecha").textContent()}`);
    exigir((await pN.locator(".agenda-cerrado").count()) === 0, "de 9 a 18 atiende alguien (la Dra. Ferrer o el Dr. Solís): nada apagado");
    await pN.getByRole("button", { name: /^Dr. Solís/ }).click();
    const apagado = await pN.locator(".agenda-carril").first().locator(".agenda-cerrado").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    exigir(apagado.length === 1 && (await pN.getByRole("button", { name: /^Dr. Solís/ }).getAttribute("aria-pressed")) === "true", `con el filtro del Dr. Solís (de 10 a 18), lo de 9 a 10 se apaga (${apagado.join(", ")} px)`);
    await captura(pN, "2-filtro-solis.png");
    await pN.getByRole("button", { name: /^Dr. Solís/ }).click();

    // Crear en un hueco, buscando al paciente con un error de dedo
    await clicEnHueco(pN, s1, 11 * 60);
    const nueva = pN.getByRole("dialog", { name: "Nueva cita" });
    await nueva.waitFor();
    exigir((await nueva.locator(".agenda-ficha-hora").textContent())?.startsWith("11:00") === true, "un clic en el hueco de las 11:00 del Sillón 1 abre la cita nueva a esa hora");
    await nueva.getByRole("combobox", { name: "Paciente" }).fill("Gonzales");
    await nueva.getByRole("option").first().waitFor();
    const opcion = nueva.getByRole("option").first();
    const pacienteA = (await opcion.getAttribute("id"))!.replace("agenda-pac-", "");
    const nombreA = (await opcion.textContent()) ?? "";
    exigir(/gonz[aá]lez/i.test(nombreA), `«Gonzales» encuentra a ${nombreA}`);
    await opcion.click();
    await elegirPorInicio(nueva.getByLabel("Servicio"), "Limpieza · 45 min");
    await nueva.getByLabel("Doctor").selectOption({ label: "Dr. Solís" });
    await medidas(pN, "La cita nueva en 1280");
    await captura(pN, "2-cita-nueva.png");
    await nueva.getByRole("button", { name: "Agendar", exact: true }).click();
    await pN.getByText(/^Cita nueva:/).waitFor();
    const creadas = await n.leer<Fila>("citas", `select=${COLUMNAS}&paciente_id=eq.${pacienteA}&sucursal_id=eq.${norte}&inicio=gte.${local(0).toISOString()}&inicio=lt.${local(1440).toISOString()}`);
    const A = creadas[0]?.id ?? "";
    exigir(
      creadas.length === 1 && inicioDe(creadas[0]!) === "11:00" && creadas[0]!.sillon_id === s1 && creadas[0]!.doctor_id === solis && creadas[0]!.estado === "agendada" && creadas[0]!.origen === "recepcion",
      "la base la guardó: 11:00 a 11:45, Sillón 1, Dr. Solís, agendada y de recepción",
      JSON.stringify(creadas[0] ?? null),
    );
    exigir((await bloque(pN, A).getAttribute("data-inicio")) === "11:00", "y la pantalla la pinta en su lugar");

    await deshacer(pN, /^Cita nueva:/);
    exigir((await enLaBase(A, (f) => f?.estado === "cancelada"))?.estado === "cancelada", "«Deshacer» la cancela en la base (nadie borra citas)");
    await bloque(pN, A).waitFor({ state: "detached" });
    await pN.locator(".agenda-apartadas summary").click();
    await pN.locator(`.agenda-apartadas [data-cita="${A}"]`).click();
    await pN.locator(`.agenda-ficha[data-ficha="${A}"]`).getByRole("button", { name: "Reactivar", exact: true }).click();
    exigir((await enLaBase(A, (f) => f?.estado === "agendada"))?.estado === "agendada", "y desde las que ya no ocupan su hueco, «Reactivar» la regresa");
    await bloque(pN, A).waitFor();

    // Arrastrar con la sombra, y deshacer
    await arrastrar(pN, A, 11 * 60, 12 * 60 + 30, s2, async () => {
      const sombra = pN.locator(".agenda-previa");
      exigir((await sombra.textContent()) === "12:30 · Sillón 2" && (await sombra.getAttribute("data-choca")) === null, `al arrastrar, la sombra dice dónde caería: «${await sombra.textContent()}»`);
      await captura(pN, "3-arrastrar-sombra.png");
    });
    let f = await enLaBase(A, (x) => inicioDe(x) === "12:30" && x?.sillon_id === s2);
    exigir(inicioDe(f) === "12:30" && f?.sillon_id === s2, "al soltarla, la base la mueve: 12:30, Sillón 2", `${inicioDe(f)} ${f?.sillon_id === s2 ? "s2" : "otro"}`);
    await deshacer(pN, "12:30, Sillón 2");
    f = await enLaBase(A, (x) => inicioDe(x) === "11:00" && x?.sillon_id === s1);
    exigir(inicioDe(f) === "11:00" && f?.sillon_id === s1, "«Deshacer» la regresa a las 11:00 del Sillón 1");

    // Otra cita llega en vivo (la agenda recepción por la API), y arrastrar encima: ámbar antes de soltar
    const B = (await agendarPorApi(apiN, { min: 13 * 60, dura: 45, paciente: p(70) })).data?.[0]?.cita_id ?? "";
    await bloque(pN, B).waitFor({ timeout: 5000 });
    bien("una cita que se agendó por otro lado aparece sola, en vivo");
    await arrastrar(pN, A, 11 * 60, 13 * 60, s1, async () => {
      const sombra = pN.locator(".agenda-previa");
      exigir((await sombra.getAttribute("data-choca")) !== null && /choca con/.test((await sombra.textContent()) ?? ""), `antes de soltar, la sombra ya avisa en ámbar: «${await sombra.textContent()}»`);
      await captura(pN, "4-ambar-antes-de-soltar.png");
    });
    const aviso = pN.locator(".agenda-aviso[data-choque]");
    await aviso.waitFor();
    exigir(/Choca con .*No se guardó\./.test((await aviso.textContent()) ?? ""), `al soltar, la base dice que no y el aviso dice con qué: «${await aviso.textContent()}»`);
    await captura(pN, "5-aviso-choque.png");
    f = await leerCita(A);
    exigir(inicioDe(f) === "11:00", "y la cita se quedó a las 11:00");

    // Mover con el teclado
    await enLaFicha(pN, A, "Mover con el teclado");
    await pN.locator(".agenda-instruccion").waitFor();
    await pN.keyboard.press("ArrowRight");
    await pN.keyboard.press("ArrowRight");
    exigir(/^11:30 · Sillón 1/.test((await pN.locator(".agenda-instruccion").textContent()) ?? ""), "con el teclado: ← → cada 15 minutos, y dice dónde caería");
    await pN.keyboard.press("Enter");
    f = await enLaBase(A, (x) => inicioDe(x) === "11:30");
    exigir(inicioDe(f) === "11:30", "Enter la deja a las 11:30");

    // Cancelar y deshacer (desde F2.1, cancelar pregunta el motivo; aquí, sin motivo)
    await enLaFicha(pN, A, "Cancelar la cita");
    await pN.locator(`.agenda-ficha[data-ficha="${A}"]`).getByRole("button", { name: "Cancelar sin motivo", exact: true }).click();
    exigir((await enLaBase(A, (x) => x?.estado === "cancelada"))?.estado === "cancelada", "«Cancelar la cita» la cancela");
    await deshacer(pN, "cita cancelada");
    exigir((await enLaBase(A, (x) => x?.estado === "agendada"))?.estado === "agendada", "y «Deshacer» la reactiva");
    await bloque(pN, A).waitFor();

    // Una cita de hoy (a las 21:00, fuera de horario, así no choca con la semilla): en el sillón, atendida y deshacer
    const C = (await agendarPorApi(apiN, { min: 21 * 60, fecha: hoy, sillon: null, paciente: p(72), fuera: true })).data?.[0]?.cita_id ?? "";
    await pN.getByRole("button", { name: "Hoy", exact: true }).click();
    await bloque(pN, C).waitFor({ timeout: 8000 });
    exigir(await carril(pN, null).isVisible(), "una cita sin sillón va en el carril «Sin sillón»");
    await enLaFicha(pN, C, "Pasar al sillón");
    exigir((await enLaBase(C, (x) => x?.estado === "en_sillon"))?.estado === "en_sillon", "hoy: «Pasar al sillón»");
    await enLaFicha(pN, C, "Atendida");
    exigir((await enLaBase(C, (x) => x?.estado === "atendida"))?.estado === "atendida", "«Atendida»");
    await deshacer(pN, "atendida");
    exigir((await enLaBase(C, (x) => x?.estado === "en_sillon"))?.estado === "en_sillon", "y «Deshacer» la regresa al sillón");
    await captura(pN, "6-hoy-en-el-sillon.png");

    // Agendar desde la ficha del paciente
    const nombreP = nombreDe(p(74));
    await pN.keyboard.press("/");
    const dialogo = pN.getByRole("dialog", { name: "Pacientes" });
    await dialogo.waitFor();
    await pN.getByRole("combobox", { name: /Buscar paciente/ }).fill(nombreP);
    await pN.locator(".pac-cuenta", { hasText: `«${nombreP}»` }).waitFor();
    await pN.locator("#pac-lista .pac-fila", { hasText: nombreP }).first().click();
    await pN.getByRole("region", { name: `Ficha de ${nombreP}` }).getByRole("button", { name: "Agendar cita" }).click();
    await pN.locator(".agenda-agendando").waitFor();
    exigir((await pN.locator(".agenda-agendando").textContent())?.includes(nombreP) === true, `desde su ficha, «Agendar cita» regresa a la agenda «agendando a ${nombreP}»`);
    await irAlDia(pN, DIA);
    await clicEnHueco(pN, s2, 14 * 60);
    const conPaciente = pN.getByRole("dialog", { name: "Nueva cita" });
    await conPaciente.waitFor();
    exigir((await conPaciente.locator(".agenda-nueva-paciente").textContent())?.includes(nombreP) === true, "el hueco que toca ya trae al paciente");
    await conPaciente.getByRole("button", { name: "Agendar", exact: true }).click();
    await pN.getByText(/^Cita nueva:/).waitFor();
    const desdeFicha = await n.leer<Fila>("citas", `select=${COLUMNAS}&paciente_id=eq.${p(74)}&inicio=eq.${local(14 * 60).toISOString()}`);
    exigir(desdeFicha.length === 1 && desdeFicha[0]!.sillon_id === s2, "y la base la guardó a las 14:00, en el Sillón 2");
    exigir(!(await pN.locator(".agenda-agendando").isVisible()), "y el modo «agendando a» se termina solo");

    // Un paciente nuevo, dado de alta desde la cita nueva (con el formulario de 1.3)
    const nuevoNombre = `Paciente de la agenda ${Date.now().toString(36)} (ficticio)`;
    await clicEnHueco(pN, s1, 15 * 60 + 30);
    const conAlta = pN.getByRole("dialog", { name: "Nueva cita" });
    await conAlta.waitFor();
    await conAlta.getByRole("button", { name: "Paciente nuevo: darlo de alta" }).click();
    const alta = conAlta.getByRole("form", { name: "Nuevo paciente" });
    await alta.getByLabel("Nombre completo").fill(nuevoNombre);
    await alta.getByLabel("Teléfono (celular)").fill(`000 7${String(Date.now()).slice(-2)} ${String(Date.now()).slice(-4)}`);
    await captura(pN, "6b-alta-desde-la-cita.png");
    await alta.getByRole("button", { name: "Dar de alta" }).click();
    await conAlta.locator(".agenda-nueva-paciente", { hasText: nuevoNombre }).waitFor();
    await conAlta.getByRole("button", { name: "Agendar", exact: true }).click();
    await pN.getByText(/^Cita nueva:/).waitFor();
    const elNuevo = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&nombre=eq.${encodeURIComponent(nuevoNombre)}`);
    const suCita = elNuevo[0] ? await n.leer<Fila>("citas", `select=${COLUMNAS}&paciente_id=eq.${elNuevo[0].id}`) : [];
    exigir(elNuevo.length === 1 && suCita.length === 1 && inicioDe(suCita[0]!) === "15:30", "desde la cita nueva se da de alta al paciente (el formulario de 1.3) y queda agendado a las 15:30");

    // ── 3. En vivo ──
    console.log("\n3. En vivo: la dueña mira Norte en otro navegador (con la computadora en UTC):");
    await irAlDia(pD, DIA);
    await pD.getByText("En vivo", { exact: true }).waitFor({ timeout: 15_000 });
    exigir((await bloque(pD, A).getAttribute("data-inicio")) === "11:30", "con la computadora en UTC ve la cita a las 11:30, la hora de la sucursal");
    const tiempos: number[] = [];
    for (let k = 1; k <= 5; k++) {
      // hacia la izquierda, donde está libre (a la derecha, a las 13:00, está la cita que llegó en vivo)
      const destino = 11 * 60 + 30 - 15 * k;
      const respuesta = pN.waitForResponse((r) => r.url().includes("/rpc/mover_cita") && r.request().method() === "POST");
      await enLaFicha(pN, A, "Mover con el teclado");
      await pN.keyboard.press("ArrowLeft");
      await pN.keyboard.press("Enter");
      const r = await (await respuesta).json();
      if (r?.[0]?.resultado !== "listo") throw new Error(`el movimiento ${k} no entró: ${JSON.stringify(r)}`);
      const t0 = Date.now();
      await pD.locator(`.agenda-cita[data-cita="${A}"][data-inicio="${hora(destino)}"]`).waitFor({ timeout: 10_000 });
      tiempos.push(Date.now() - t0);
      await pN.waitForTimeout(400);
    }
    // una cita nueva y una cancelación, también
    const t0 = Date.now();
    const E = (await agendarPorApi(apiN, { min: 16 * 60, paciente: p(76), sillon: s2 })).data?.[0]?.cita_id ?? "";
    const tNueva = Date.now() - t0;
    await bloque(pD, E).waitFor({ timeout: 10_000 });
    tiempos.push(Date.now() - t0 - tNueva);
    const ordenados = [...tiempos].sort((a, b) => a - b);
    exigir(
      Math.max(...tiempos) < 2000,
      `cada cambio se ve en la otra pantalla en menos de 2 s: ${tiempos.map((t) => `${t} ms`).join(", ")} (mediana ${ordenados[Math.floor(ordenados.length / 2)]} ms, la peor ${Math.max(...tiempos)} ms)`,
    );
    await captura(pD, "7-la-duena-en-vivo.png");

    // Por la API: Centro no le llega a recepción de Norte, y sin el segundo factor no llega nada
    const aal1 = nuevoCliente();
    await aal1.auth.signInWithPassword({ email: de("norte").correo, password: de("norte").contrasena });
    const [oyeN, oyeD, oyeAal1] = await Promise.all([escuchar(apiN, "norte"), escuchar(apiD, "duena"), escuchar(aal1, "aal1")]);
    const enCentro = (await agendarPorApi(apiD, { min: 9 * 60, sucursal: centro, doctor: ruiz, sillon: null, paciente: p(78) })).data?.[0];
    await apiD.rpc("cambiar_estado_cita", { p_cita: enCentro?.cita_id ?? "", p_version: enCentro?.version ?? 1, p_estado: "cancelada" });
    const enNorte = (await agendarPorApi(apiD, { min: 17 * 60, paciente: p(79), sillon: s1 })).data?.[0];
    await espera(4000);
    const suyos = (l: { id: string }[], id?: string) => l.filter((x) => x.id === id).length;
    exigir(suyos(oyeD.llegaron, enCentro?.cita_id) >= 2, `la dueña oye lo de Centro (${suyos(oyeD.llegaron, enCentro?.cita_id)} cambios)`);
    exigir(suyos(oyeN.llegaron, enCentro?.cita_id) === 0 && suyos(oyeN.llegaron, enNorte?.cita_id) >= 1, "recepción de Norte no oye nada de Centro, y sí lo de Norte");
    exigir(oyeAal1.llegaron.length === 0, `con solo la contraseña (aal1) no llega nada (${oyeAal1.llegaron.length})`);
    await Promise.all([oyeN.cerrar(), oyeD.cerrar(), oyeAal1.cerrar()]);

    // ── 3b. Otra sucursal y otro doctor, desde la ficha (la holgura, CRM-H1) ──
    // A las 12:00 en Norte, con el Dr. Solís en el sillón 2. Los lunes, en Centro atienden la Dra. Ruiz (9 a 15) y el
    // Dr. Ibarra (11 a 19); en Norte, el Dr. Solís (10 a 18) y la Dra. Ferrer (9 a 15)
    console.log("\n3b. Desde la ficha, la dueña pasa una cita de Norte a Centro y le cambia el doctor; recepción de Norte mira:");
    const F = (await agendarPorApi(apiN, { min: 12 * 60, dura: 30, paciente: p(77), sillon: s2 })).data?.[0]?.cita_id ?? "";
    if (!F) throw new Error("no entró la cita de 3b");
    await bloque(pN, F).waitFor({ timeout: 10_000 });
    await bloque(pD, F).waitFor({ timeout: 10_000 });
    await enLaFicha(pD, F, "Cambiar doctor o sucursal");
    const cambiar = (pagina: Page) => pagina.locator(`.agenda-ficha[data-ficha="${F}"] form.agenda-cambiar`);
    await cambiar(pD).waitFor();
    await medidas(pD, "«Cambiar doctor o sucursal» en 1280");
    await cambiar(pD).getByLabel("Sucursal").selectOption({ label: "Centro" });
    await cambiar(pD).getByLabel("Doctor").selectOption({ label: "Dra. Ruiz" });
    await captura(pD, "9-cambiar-de-sucursal.png");
    const t1 = Date.now();
    await cambiar(pD).getByRole("button", { name: "Guardar el cambio" }).click();
    const enCentroAhora = await enLaBase(F, (f) => f?.sucursal_id === centro);
    exigir(
      enCentroAhora?.sucursal_id === centro && enCentroAhora.doctor_id === ruiz && enCentroAhora.sillon_id === null && inicioDe(enCentroAhora) === "12:00",
      "es la misma cita (su id), ya en Centro: a las 12:00, con la Dra. Ruiz y sin sillón",
    );
    await bloque(pN, F).waitFor({ state: "detached", timeout: 10_000 });
    const tSalio = Date.now() - t1;
    exigir(tSalio < 3000, `en la pantalla de recepción de Norte sale en vivo, en ${tSalio} ms (Realtime no le avisaba: ahora le llega de qué sucursal salió)`);
    exigir(
      (await bloque(pD, F).count()) === 0 && (await pD.locator(".agenda-aviso", { hasText: "a Centro" }).isVisible()),
      "en la de la dueña, que mira Norte, también sale, con su aviso y «Deshacer»",
    );
    const t2 = Date.now();
    await deshacer(pD, "a Centro");
    await bloque(pN, F).waitFor({ timeout: 10_000 });
    const regresada = await enLaBase(F, (f) => f?.sucursal_id === norte);
    exigir(
      regresada?.doctor_id === solis && regresada.sillon_id === s2,
      `«Deshacer» la regresa a Norte con su doctor y su sillón, y recepción la vuelve a ver en ${Date.now() - t2} ms`,
    );

    // Otro doctor, en la misma sucursal, desde la ficha; y en el teléfono, el mismo formulario
    await quieto(pD, `.agenda-cita[data-cita="${F}"]`);
    await enLaFicha(pD, F, "Cambiar doctor o sucursal");
    await cambiar(pD).waitFor();
    await pD.setViewportSize({ width: 390, height: 844 });
    await pD.waitForTimeout(600);
    await medidas(pD, "«Cambiar doctor o sucursal» en 390");
    await captura(pD, "9-cambiar-390.png");
    await pD.setViewportSize({ width: 1280, height: 800 });
    await pD.waitForTimeout(600);
    await cambiar(pD).getByLabel("Doctor").selectOption({ label: "Dra. Ferrer" });
    await cambiar(pD).getByRole("button", { name: "Guardar el cambio" }).click();
    const conFerrer = await enLaBase(F, (f) => f?.doctor_id === ferrer);
    exigir(conFerrer?.doctor_id === ferrer && conFerrer.sucursal_id === norte && inicioDe(conFerrer) === "12:00", "le cambia el doctor desde la ficha: ahora con la Dra. Ferrer, en Norte y a la misma hora");
    await pN.waitForTimeout(1500); // lo que llega en vivo
    await quieto(pN, `.agenda-cita[data-cita="${F}"]`);
    await bloque(pN, F).click();
    const fichaN = pN.locator(`.agenda-ficha[data-ficha="${F}"]`);
    await fichaN.waitFor();
    exigir((await fichaN.locator(".agenda-ficha-datos").textContent())?.includes("Ferrer") === true, "recepción de Norte ve en su ficha el doctor nuevo");
    // recepción solo agenda en Norte: el formulario no le ofrece otra sucursal
    await fichaN.getByRole("button", { name: "Cambiar doctor", exact: true }).click();
    await cambiar(pN).waitFor();
    exigir((await cambiar(pN).getByLabel("Sucursal").count()) === 0, "a recepción de Norte, que solo agenda en Norte, no le ofrece otra sucursal: «Cambiar doctor»");
    await medidas(pN, "«Cambiar doctor» de recepción en 1280");
    await cambiar(pN).getByRole("button", { name: "Cancelar" }).click();
    await fichaN.getByRole("button", { name: "Cerrar", exact: true }).click();
    await fichaN.waitFor({ state: "detached" });

    // ── 4. Las medidas ──
    console.log("\n4. Las medidas de Día, Semana y Mes:");
    for (const [ancho, alto] of [
      [1280, 800],
      [1194, 834],
      [390, 844],
    ] as const) {
      await pN.setViewportSize({ width: ancho, height: alto });
      await pN.waitForTimeout(600);
      for (const [tecla, vista] of [
        ["d", "Día"],
        ["s", "Semana"],
        ["m", "Mes"],
      ] as const) {
        await pN.getByRole("tab", { name: vista }).click();
        await pN.waitForTimeout(500);
        await medidas(pN, `${vista} en ${ancho}`);
        await captura(pN, `8-${tecla}-${ancho}.png`);
      }
    }
    await pN.getByRole("tab", { name: "Día" }).click();
    exigir(await pN.getByRole("button", { name: "Nueva cita" }).isVisible(), "en el teléfono, el Día es una lista por hora y trae «Nueva cita»");
    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en las páginas", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
  }

  // ── Al final: ninguna cita viva empalmada en toda la empresa ──
  console.log("\n5. En toda la empresa, contado con la llave secreta:");
  const vivas = (await n.leer<Fila>("citas", `select=${COLUMNAS}&${EMPRESA}&estado=in.(agendada,en_sillon,atendida)`)).map((c) => ({ ...c, r: rangoDe(c.rango)! }));
  let empalmes = 0;
  for (let i = 0; i < vivas.length; i++)
    for (let j = i + 1; j < vivas.length; j++) {
      const [a, b] = [vivas[i]!, vivas[j]!];
      if (a.r.inicio < b.r.fin && b.r.inicio < a.r.fin && (a.doctor_id === b.doctor_id || (a.sillon_id && a.sillon_id === b.sillon_id) || a.paciente_id === b.paciente_id)) empalmes++;
    }
  exigir(empalmes === 0, `${vivas.length} citas vivas, 0 pares empalmados por doctor, sillón o paciente`, `${empalmes} pares`);

  guardarCredenciales({ preparados: new Date().toISOString(), usuarios: credenciales.map((c) => ({ ...c, totp: claves[c.clave] ?? null })) });
  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)}. Las citas de la prueba se quedan, para verlas en la app (el lunes ${DIA}); la siguiente corrida las borra.`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
