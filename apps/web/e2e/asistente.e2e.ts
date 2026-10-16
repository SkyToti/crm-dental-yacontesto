/**
 * La prueba de punta a punta de la subfase 1.5, contra el proyecto de la nube (CRM-DENTAL, datos ficticios):
 *
 *   corepack pnpm --filter @crm/web e2e:asistente
 *
 * 1. YaContesto emite la llave de Norte (packages/db/semilla/llave.ts): una cuenta de asistente con su TOTP, y en la
 *    base solo el hash.
 * 2. La puerta /api/asistente/v1/, con esa llave (el servidor de desarrollo corre las funciones de Vercel): lo abierto y
 *    lo libre de cada doctor, sin nombres; agendar (con su pre-registro), los choques, fuera de horario, buscar, mover,
 *    la versión vieja y cancelar. Cada paso se coteja contra la base con la llave secreta. Con la llave, directo a la
 *    API de datos como el asistente: ni un paciente. Desde F2.2: clinica (el catálogo con su precio exacto, la semana de
 *    Norte y sus días distintos, con su contrato) es lo que dice la base, y crear, buscar y mover dicen el doctor de la
 *    cita, el mismo que tiene en la base. Desde F2.3: por-recordar trae justo las citas de mañana en Norte que dice la
 *    base (con el teléfono y el primer nombre, nada más), el recordatorio se aparta una sola vez, confirmar anota el «sí»
 *    (por WhatsApp, sin subir la versión) y la bitácora lo dice con la cuenta del asistente.
 * 3. Carrera: recepción de Norte (por la API, con aal2) y la puerta van por el mismo hueco a la vez, 5 veces: gana una.
 * 4. En pantalla (Playwright, 1280 × 800): recepción de Norte ve las citas de WhatsApp con su punto, y una nueva le
 *    llega en vivo; ve el pre-registro en Pacientes y lo completa. La dueña revoca la llave en «Personal», y la puerta
 *    contesta 401 desde ese instante.
 * 5. En toda la empresa, 0 citas vivas empalmadas.
 *
 * Trabaja en el miércoles de dentro de 3 semanas en Norte (la de 1.4 usa el lunes y el martes de esa semana). Al
 * empezar borra lo que dejaron las corridas anteriores: las cuentas de asistente emitidas por la prueba, sus citas y sus
 * pre-registros, y las citas de ese miércoles de los usuarios de ejemplo.
 */
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { createServer } from "vite";
import { lunesDe, masDias, minutoLocal } from "@crm/dominio/agenda";
import {
  CITA_BUSCADA,
  CITA_DEL_ASISTENTE,
  RESPUESTA_CLINICA,
  RESPUESTA_CONFIRMAR,
  RESPUESTA_POR_RECORDAR,
  RESPUESTA_RECORDATORIO,
  fechasDistintas,
  horaDelContrato,
  semanaDeLaSucursal,
  type Tramo,
} from "@crm/dominio/asistente";
import { DOMINIO_DEL_ASISTENTE, correoDelAsistente, leerLlave } from "@crm/dominio/llave";
import { totp } from "@crm/dominio/totp";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { emitirLlave } from "@crm/db/semilla/llave";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { guardarCredenciales, prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import { rangoDe } from "../src/datos/rango.ts";
import { bien, capturas, clienteDeLaApi, codigoDe, entrar, esperarAgenda, exigir, fallas, inscribir as inscribirCon, irAlDia, medidas, type ClienteApi } from "./comun.ts";

const CAPTURAS = new URL("../../../capturas/1.5/", import.meta.url);
const { captura, seguir, dejarConstancia } = capturas(CAPTURAS);
const inscribir = (pagina: Page, quien: string) => inscribirCon(pagina, quien, captura);

const n = nube(); // carga .env.local
const PUBLICABLE = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const ZONA = "America/Mexico_City";
const hoy = fechaLocalYMD(new Date(), ZONA);
/** El miércoles de dentro de 3 semanas: la semilla trae la semana actual y la siguiente, y 1.4 usa su lunes y su martes */
const DIA = masDias(lunesDe(masDias(hoy, 21)), 2);
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const local = (min: number, fecha = DIA) => instanteLocal(`${fecha}T${hhmm(min)}:00`, ZONA);
const iso = (min: number, fecha = DIA) => local(min, fecha).toISOString();
/** El motivo del cierre y la apertura de prueba de clinica (F2.2): con él se encuentran y se quitan */
const MOTIVO_DE_LA_PRUEBA = "Prueba de e2e:asistente (ficticio)";
/** El teléfono de la prueba, como lo manda WhatsApp (lada 000: ficticio) */
const TELEFONO = "5210000004201";
const E164 = "+520000004201";

interface Fila {
  id: string;
  version: number;
  rango: string;
  estado: string;
  origen: string;
  doctor_id: string;
  sillon_id: string | null;
  paciente_id: string;
  servicio_id: string | null;
  creada_por: string | null;
}
const COLUMNAS = "id,version,rango,estado,origen,doctor_id,sillon_id,paciente_id,servicio_id,creada_por";
const leerCita = async (id: string) => (await n.leer<Fila>("citas", `select=${COLUMNAS}&id=eq.${id}`))[0] ?? null;

const claves: Record<string, string> = {};

/** Una sesión de la API con el segundo factor (aal2), con el factor que ya inscribió en pantalla */
async function sesionAal2(c: Credencial): Promise<ClienteApi> {
  const cliente = clienteDeLaApi(n.url, PUBLICABLE);
  const { error } = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
  if (error) throw new Error(`${c.clave} no entra: ${error.message}`);
  const { data: f } = await cliente.auth.mfa.listFactors();
  const v = await cliente.auth.mfa.challengeAndVerify({ factorId: f?.totp[0]?.id ?? "", code: await codigoDe(claves[c.clave]!, c.clave) });
  if (v.error) throw new Error(`${c.clave} no pasa su código: ${v.error.message}`);
  return cliente;
}

async function main() {
  console.log(`0. Preparando los usuarios de ejemplo y quitando lo que dejó la corrida anterior (el miércoles de prueba: ${DIA})…`);
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const de = (clave: string) => credenciales.find((c) => c.clave === clave)!;
  // Las cuentas de asistente que emitió la prueba antes: sus citas, sus pre-registros (y las citas de esos), y la cuenta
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
  const dia = { desde: new Date(local(0).getTime() - 12 * 3600_000).toISOString(), hasta: local(0, masDias(DIA, 1)).toISOString() };
  await n.borrar("citas", `${EMPRESA}&creada_por=in.(${credenciales.map((c) => c.usuario_id).join(",")})&inicio=gte.${dia.desde}&inicio=lt.${dia.hasta}`);
  bien(`${viejas.length} cuentas de asistente de corridas anteriores, borradas con lo suyo`);

  const sucursales = await n.leer<{ id: string; nombre: string }>("sucursales", `select=id,nombre&${EMPRESA}`);
  const norte = sucursales.find((s) => s.nombre === "Norte")!.id;
  const doctores = await n.leer<{ id: string; nombre: string; cedula: string }>("doctores", `select=id,nombre,cedula&${EMPRESA}`);
  const ferrer = doctores.find((d) => d.cedula === "0000003")!;
  const solis = doctores.find((d) => d.cedula === "0000004")!;
  const [limpieza] = await n.leer<{ id: string }>("servicios", `select=id&${EMPRESA}&nombre=eq.Limpieza`);
  // Pacientes de la semilla (sin autor) para recepción en la carrera: ese miércoles nadie tiene cita
  const deLaSemilla = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&creado_por=is.null&order=nombre_busqueda&offset=100&limit=10`);

  // ── 1. La llave ──
  console.log("\n1. YaContesto emite la llave de Norte:");
  const emitida = await emitirLlave(n, { empresa: EMPRESA_EJEMPLO, sucursal: "Norte", nombre: "Recepcionista de WhatsApp de Norte (prueba)" });
  const LLAVE = emitida.llave;
  exigir(leerLlave(LLAVE) !== null && LLAVE.startsWith(emitida.prefijo), `la llave tiene su forma y empieza con su prefijo (${emitida.prefijo}…)`);
  const [renglon] = await n.leer<{ hash: string; usuario_id: string; revocada_en: string | null }>("llaves_asistente", `select=hash,usuario_id,revocada_en&id=eq.${emitida.id}`);
  exigir(!!renglon && renglon.hash.length === 64 && !JSON.stringify(renglon).includes(leerLlave(LLAVE)!.contrasena), "en la base solo vive su hash, no la llave ni su contraseña");
  const [cuenta] = await n.leer<{ puesto: string; activo: boolean }>("miembros", `select=puesto,activo&usuario_id=eq.${emitida.usuario}`);
  exigir(cuenta?.puesto === "asistente" && cuenta.activo, "abre una cuenta de asistente, activa");
  const factores = await n.auth.factores(emitida.usuario);
  exigir(factores.length === 1, "y esa cuenta ya tiene su segundo factor inscrito (TOTP)");

  const servidor = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5199 } });
  await servidor.listen();
  const base = servidor.resolvedUrls?.local[0] ?? "http://localhost:5199/";
  const tiempos: number[] = [];
  const respuestas: string[] = [];
  const puerta = async (op: string, cuerpo: unknown, llave = LLAVE) => {
    const t0 = performance.now();
    const r = await fetch(new URL(`api/asistente/v1/${op}`, base), {
      method: "POST",
      headers: { authorization: `Bearer ${llave}`, "content-type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    tiempos.push(performance.now() - t0);
    const texto = await r.text();
    respuestas.push(texto);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- lo que contesta la puerta; cada paso revisa lo suyo
    return { status: r.status, cuerpo: JSON.parse(texto) as any };
  };

  let navegador: Browser | null = null;
  const erroresDeConsola: string[] = [];
  try {
    // ── 2. La puerta ──
    console.log(`\n2. La puerta (${base}api/asistente/v1/), el miércoles ${DIA} en Norte (Ferrer de 9 a 15, Solís de 10 a 18):`);
    const ocupados = await puerta("ocupados", { fecha: DIA });
    exigir(ocupados.status === 200, "ocupados: 200, entrando con la contraseña y el TOTP que trae la llave", JSON.stringify(ocupados.cuerpo));
    exigir(
      JSON.stringify(ocupados.cuerpo.abierto) === JSON.stringify([{ desde: iso(9 * 60), hasta: iso(18 * 60) }]),
      "lo abierto es de 9 a 18 (la unión de los horarios de los dos)",
      JSON.stringify(ocupados.cuerpo.abierto),
    );
    exigir(ocupados.cuerpo.doctores?.length === 2, "y trae lo libre de cada uno de los 2 doctores");
    exigir(!/Ferrer|Solís|Solis|0000003|0000004/.test(JSON.stringify(ocupados.cuerpo)) && !JSON.stringify(ocupados.cuerpo).includes(ferrer.id), "sin nombres ni ids de los doctores");
    const siguiente = await puerta("siguiente-dia", { despues: DIA });
    exigir(siguiente.cuerpo.encontrado === true && siguiente.cuerpo.fecha === masDias(DIA, 1), `el siguiente día con horario es el jueves (${siguiente.cuerpo.fecha})`);

    // F2.2: lo que la recepcionista le dice al paciente de la clínica es lo que dice la base. Con un cierre de Norte y una
    // apertura de Solís en domingo, de prueba (se quitan enseguida), para que los días distintos digan algo
    const MOTIVO = `motivo=eq.${encodeURIComponent(MOTIVO_DE_LA_PRUEBA)}`;
    const cierre = lunesDe(masDias(hoy, 14));
    const domingo = masDias(cierre, 6);
    await n.borrar("dias_cerrados", `${EMPRESA}&${MOTIVO}`);
    await n.borrar("dias_abiertos", `${EMPRESA}&${MOTIVO}`);
    await n.insertar("dias_cerrados", [{ empresa_id: EMPRESA_EJEMPLO, sucursal_id: norte, doctor_id: null, desde: cierre, hasta: cierre, motivo: MOTIVO_DE_LA_PRUEBA }]);
    await n.insertar("dias_abiertos", [{ empresa_id: EMPRESA_EJEMPLO, sucursal_id: norte, doctor_id: solis.id, fecha: domingo, abre: "10:00", cierra: "13:00", motivo: MOTIVO_DE_LA_PRUEBA }]);
    const clinica = await puerta("clinica", { desde: hoy, dias: 30 }).finally(async () => {
      await n.borrar("dias_cerrados", `${EMPRESA}&${MOTIVO}`);
      await n.borrar("dias_abiertos", `${EMPRESA}&${MOTIVO}`);
    });
    const contrato = RESPUESTA_CLINICA.safeParse(clinica.cuerpo);
    exigir(clinica.status === 200 && contrato.success, "clinica: 200, y cumple su contrato (estricto: nada de más)", contrato.success ? "" : JSON.stringify(contrato.error.issues).slice(0, 300));
    const catalogo = await n.leer<{ nombre: string; duracion_min: number; precio: number }>("servicios", `select=nombre,duracion_min,precio&${EMPRESA}&activo=eq.true`);
    const comoTexto = (s: { nombre: string; duracion_min: number; precio: string | number }) => `${s.nombre} · ${s.duracion_min} min · ${Number(s.precio).toFixed(2)}`;
    const dados = (clinica.cuerpo.servicios ?? []).map(comoTexto).sort();
    exigir(
      JSON.stringify(dados) === JSON.stringify(catalogo.map(comoTexto).sort()) && (clinica.cuerpo.servicios ?? []).every((s: { precio: string }) => /^\d+\.\d{2}$/.test(s.precio)),
      `clinica: los ${catalogo.length} servicios activos con su duración y su precio exacto (texto con sus dos decimales), como en la base`,
      `${dados.join(" | ")}`,
    );
    const [horariosN, cerradosN, abiertosN, activosN] = await Promise.all([
      n.leer<{ doctor_id: string; dia: number; abre: string; cierra: string }>("horarios_doctor", `select=doctor_id,dia,abre,cierra&sucursal_id=eq.${norte}`),
      n.leer<{ doctor_id: string | null; desde: string; hasta: string }>("dias_cerrados", `select=doctor_id,desde,hasta&sucursal_id=eq.${norte}`),
      n.leer<{ doctor_id: string; fecha: string; abre: string; cierra: string }>("dias_abiertos", `select=doctor_id,fecha,abre,cierra&sucursal_id=eq.${norte}`),
      n.leer<{ id: string }>("doctores", `select=id&${EMPRESA}&activo=eq.true`),
    ]);
    const horariosDeNorte = horariosN.map((h) => ({ doctor: h.doctor_id, sucursal: norte, dia: h.dia, abre: h.abre, cierra: h.cierra }));
    // lo de la base, más los dos de prueba (que ya se quitaron)
    const porFechaDeNorte = {
      cerrados: [
        ...cerradosN.map((c) => ({ sucursal: norte, doctor: c.doctor_id, desde: c.desde, hasta: c.hasta })),
        { sucursal: norte, doctor: null, desde: cierre, hasta: cierre },
      ],
      abiertos: [
        ...abiertosN.map((a) => ({ sucursal: norte, doctor: a.doctor_id, fecha: a.fecha, abre: a.abre, cierra: a.cierra })),
        { sucursal: norte, doctor: solis.id, fecha: domingo, abre: "10:00", cierra: "13:00" },
      ],
    };
    const enHoras = (tramos: readonly Tramo[]) => tramos.map((t) => ({ abre: horaDelContrato(t.desde), cierra: horaDelContrato(t.hasta) }));
    const activos = activosN.map((d) => d.id);
    const semanaDeLaBase = semanaDeLaSucursal({ sucursal: norte, horarios: horariosDeNorte, doctores: activos }).map((d) => ({ dia: d.dia, abierto: enHoras(d.abierto) }));
    exigir(JSON.stringify(clinica.cuerpo.semana) === JSON.stringify(semanaDeLaBase), "clinica: la semana de Norte es la de sus horarios en la base", JSON.stringify(clinica.cuerpo.semana));
    exigir(
      JSON.stringify(clinica.cuerpo.semana?.[2]?.abierto) === JSON.stringify([{ abre: "09:00", cierra: "18:00" }]),
      "el miércoles, de 9:00 a 18:00 (lo mismo que dice ocupados)",
    );
    const fechasDeLaBase = fechasDistintas({ sucursal: norte, horarios: horariosDeNorte, porFecha: porFechaDeNorte, doctores: activos, desde: hoy, dias: 30 }).map((f) => ({ fecha: f.fecha, abierto: enHoras(f.abierto) }));
    exigir(JSON.stringify(clinica.cuerpo.fechas) === JSON.stringify(fechasDeLaBase), `clinica: los días distintos de los próximos 30 son los de la base (${fechasDeLaBase.length})`, JSON.stringify(clinica.cuerpo.fechas));
    exigir(
      JSON.stringify(clinica.cuerpo.fechas?.find((f: { fecha: string }) => f.fecha === cierre)?.abierto) === "[]" &&
        JSON.stringify(clinica.cuerpo.fechas?.find((f: { fecha: string }) => f.fecha === domingo)?.abierto) === JSON.stringify([{ abre: "10:00", cierra: "13:00" }]),
      `entre ellos, el cierre de Norte del lunes ${cierre} y la apertura de Solís del domingo ${domingo}, de 10:00 a 13:00`,
    );
    exigir(
      !/Ferrer|Solís|Solis|motivo/i.test(JSON.stringify(clinica.cuerpo)) && !JSON.stringify(clinica.cuerpo).includes(MOTIVO_DE_LA_PRUEBA),
      "sin nombres de doctores ni motivos de cierre",
    );
    const doctorDe = (id?: string) => doctores.find((d) => d.id === id)?.nombre ?? null;

    const crear = (cambios: Record<string, unknown> = {}) =>
      puerta("crear", { telefono: TELEFONO, nombre: "Paciente WhatsApp (ficticia)", servicio: "limpieza", inicio: iso(10 * 60), duracion_min: 45, ...cambios });
    const primera = await crear();
    exigir(primera.cuerpo.resultado === "listo", "crear: entra a las 10:00", JSON.stringify(primera.cuerpo));
    const cita1 = primera.cuerpo.cita as { id: string; version: number; servicio: string };
    const f1 = await leerCita(cita1.id);
    exigir(
      f1?.origen === "whatsapp" && f1.creada_por === emitida.usuario && f1.sillon_id === null && f1.servicio_id === limpieza?.id && f1.estado === "agendada",
      "en la base: de WhatsApp, la creó la cuenta del asistente, sin sillón, con su servicio (ligado por nombre) y agendada",
    );
    const [pre] = await n.leer<{ nombre: string; telefono: string; pre_registro: boolean; creado_por: string }>(
      "pacientes",
      `select=nombre,telefono,pre_registro,creado_por&id=eq.${f1?.paciente_id}`,
    );
    exigir(pre?.pre_registro === true && pre.telefono === E164 && pre.creado_por === emitida.usuario, `el paciente nuevo entró como pre-registro, con su teléfono en E.164 (${pre?.telefono})`);
    exigir(
      CITA_DEL_ASISTENTE.safeParse(primera.cuerpo.cita).success && !!primera.cuerpo.cita.doctor && primera.cuerpo.cita.doctor === doctorDe(f1?.doctor_id),
      `crear dice con qué doctor quedó (F2.2): «${primera.cuerpo.cita.doctor}», el de la cita en la base`,
    );

    const otraVez = await crear();
    exigir(otraVez.cuerpo.resultado === "choque" && otraVez.cuerpo.por === "paciente", "otra vez el mismo paciente a la misma hora: choque por el paciente");
    const hermana = await crear({ nombre: "Hermana WhatsApp (ficticia)" });
    const f2 = hermana.cuerpo.cita ? await leerCita(hermana.cuerpo.cita.id) : null;
    exigir(hermana.cuerpo.resultado === "listo" && !!f2 && f2.doctor_id !== f1?.doctor_id, "su hermana (el mismo teléfono) a la misma hora: entra con el otro doctor");
    exigir((await crear({ nombre: "Tercera WhatsApp (ficticia)" })).cuerpo.por === "doctor", "una tercera a esa hora: choque por el doctor (los dos ocupados)");
    exigir((await crear({ inicio: iso(19 * 60) })).cuerpo.resultado === "fuera_de_horario", "a las 19:00: fuera de horario");
    const nPacientes = await n.contar("pacientes", `${EMPRESA}&telefono=eq.${encodeURIComponent(E164)}`);
    exigir(nPacientes === 2, `fuera de horario y los choques del doctor no dejaron pre-registros de más: ${nPacientes} con ese teléfono`);

    const buscadas = await puerta("buscar", { telefono: TELEFONO });
    // Las dos empiezan a las 10:00: la base las ordena por hora y luego por id
    exigir(
      JSON.stringify(buscadas.cuerpo.citas.map((c: { id: string }) => c.id).sort()) === JSON.stringify([cita1.id, f2?.id].sort()),
      "buscar: las 2 citas del teléfono (la suya y la de su hermana)",
    );
    const doctoresDeBuscar = buscadas.cuerpo.citas.map((c: { id: string; doctor: string | null }) => c.doctor === doctorDe(c.id === cita1.id ? f1?.doctor_id : f2?.doctor_id));
    exigir(
      // desde F2.3, la cita de buscar trae además su confirmación y su recordatorio (CITA_BUSCADA)
      doctoresDeBuscar.length === 2 && doctoresDeBuscar.every(Boolean) && buscadas.cuerpo.citas.every((c: unknown) => CITA_BUSCADA.safeParse(c).success),
      "y cada una con su doctor, el de la base (con el otro doctor, la de su hermana)",
      JSON.stringify(buscadas.cuerpo.citas.map((c: { doctor: string | null }) => c.doctor)),
    );
    const movida = await puerta("mover", { telefono: TELEFONO, cita: cita1.id, version: 1, inicio: iso(12 * 60), duracion_min: 45 });
    const fm = await leerCita(cita1.id);
    exigir(movida.cuerpo.resultado === "listo" && fm?.version === 2 && minutoLocal(rangoDe(fm.rango)!.inicio, ZONA) === 12 * 60, "mover: a las 12:00, con la versión 2");
    exigir(!!movida.cuerpo.cita?.doctor && movida.cuerpo.cita.doctor === doctorDe(fm?.doctor_id), `y dice con qué doctor quedó: «${movida.cuerpo.cita?.doctor}», el de la base`);
    exigir((await puerta("mover", { telefono: TELEFONO, cita: cita1.id, version: 1, inicio: iso(13 * 60), duracion_min: 45 })).cuerpo.resultado === "cambio", "con la versión vieja: «cambio», y no la toca");
    exigir((await puerta("cancelar", { telefono: TELEFONO, cita: f2?.id })).cuerpo.resultado === "listo" && (await leerCita(f2!.id))?.estado === "cancelada", "cancelar la de su hermana");
    exigir((await puerta("mover", { telefono: "5210000009999", cita: cita1.id, inicio: iso(13 * 60), duracion_min: 45 })).status === 404, "con otro teléfono, esa cita no existe: 404");
    const [valoracion] = await n.leer<{ id: string }>("servicios", `select=id&${EMPRESA}&nombre=eq.${encodeURIComponent("Valoración")}`);
    const otroServicio = await puerta("mover", { telefono: TELEFONO, cita: cita1.id, version: 2, inicio: iso(12 * 60 + 30), duracion_min: 30, servicio: "valoracion" });
    const fs = await leerCita(cita1.id);
    exigir(
      otroServicio.cuerpo.cita?.servicio === "Valoración" && fs?.servicio_id === valoracion?.id && fs?.version === 4 && minutoLocal(rangoDe(fs.rango)!.inicio, ZONA) === 12 * 60 + 30,
      "mover con otro servicio: a las 12:30 y ya como Valoración (la versión sube dos veces: la hora y el servicio)",
      JSON.stringify(otroServicio.cuerpo),
    );

    // Con la llave, directo a la API de datos como el asistente: lo que tendría quien la robe
    const partes = leerLlave(LLAVE)!;
    const comoAsistente = clienteDeLaApi(n.url, PUBLICABLE);
    await comoAsistente.auth.signInWithPassword({ email: correoDelAsistente(partes.id), password: partes.contrasena });
    const { data: fa } = await comoAsistente.auth.mfa.listFactors();
    await comoAsistente.auth.mfa.challengeAndVerify({ factorId: fa?.totp[0]?.id ?? "", code: totp(partes.totp) });
    const { data: susPacientes } = await comoAsistente.from("pacientes").select("id, nombre");
    const { data: suAgenda } = await comoAsistente.from("citas").select("id").eq("sucursal_id", norte).limit(5);
    exigir((susPacientes ?? []).length === 0 && (suAgenda ?? []).length > 0, "con la llave, como el asistente: ve la agenda de Norte y ni un paciente");
    exigir(!respuestas.some((r) => r.includes("WhatsApp (ficticia)")), "y ninguna respuesta de la puerta trae un nombre de paciente");

    // ── F2.3: el recordatorio del día anterior y lo que contesta el paciente (docs/decisiones/0016) ──
    const manana = masDias(hoy, 1);
    console.log(`\n   F2.3, el recordatorio y la confirmación (mañana, ${manana}, en Norte):`);
    // Una cita de mañana para el teléfono de la prueba (su pre-registro), puesta directo en la base: mañana puede no haber
    // horario en Norte y la puerta no agenda fuera de él. A las 20:00, donde no estorba a nadie de la semilla
    const deManana = crypto.randomUUID();
    await n.insertar("citas", [
      {
        id: deManana,
        empresa_id: EMPRESA_EJEMPLO,
        sucursal_id: norte,
        doctor_id: solis.id,
        paciente_id: f1!.paciente_id,
        rango: `[${local(20 * 60, manana).toISOString()},${local(20 * 60 + 30, manana).toISOString()})`,
        estado: "agendada",
      },
    ]);
    try {
      const lista = await puerta("por-recordar", {});
      const contratoDeLaLista = RESPUESTA_POR_RECORDAR.safeParse(lista.cuerpo);
      exigir(lista.status === 200 && contratoDeLaLista.success, "por-recordar: 200, y cumple su contrato (estricto: nada de más)", contratoDeLaLista.success ? "" : JSON.stringify(contratoDeLaLista.error.issues).slice(0, 300));
      exigir(lista.cuerpo.fecha === manana && lista.cuerpo.zona === ZONA, `la lista es de mañana (${lista.cuerpo.fecha}) en la hora de Norte`);
      const laDeLaPrueba = (lista.cuerpo.citas ?? []).find((c: { id: string }) => c.id === deManana);
      exigir(laDeLaPrueba?.telefono === E164 && laDeLaPrueba?.nombre === "Paciente", `trae la de la prueba con su teléfono en E.164 y solo el primer nombre («${laDeLaPrueba?.nombre}»)`);
      // lo que dice la base: las agendadas de mañana en Norte sin recordatorio ni respuesta, de pacientes con teléfono
      const deLaBase = await n.leer<{ id: string; paciente_id: string }>(
        "citas",
        `select=id,paciente_id&sucursal_id=eq.${norte}&estado=eq.agendada&inicio=gte.${local(0, manana).toISOString()}&inicio=lt.${local(0, masDias(manana, 1)).toISOString()}&confirmacion=is.null&recordatorio_en=is.null`,
      );
      const pacientesDeLaBase = [...new Set(deLaBase.map((c) => c.paciente_id))];
      const conTelefono = pacientesDeLaBase.length ? await n.leer<{ id: string }>("pacientes", `select=id&id=in.(${pacientesDeLaBase.join(",")})&telefono=not.is.null`) : [];
      const esperadas = deLaBase.filter((c) => conTelefono.some((p) => p.id === c.paciente_id)).map((c) => c.id).sort();
      exigir(
        JSON.stringify((lista.cuerpo.citas ?? []).map((c: { id: string }) => c.id).sort()) === JSON.stringify(esperadas),
        `y son justo las ${esperadas.length} de mañana en Norte que dice la base, sin recordatorio ni respuesta`,
      );
      exigir(!/\(ficticia\)|\(ficticio\)/.test(JSON.stringify(lista.cuerpo)), "ningún nombre completo de paciente");

      const apartar = await puerta("recordatorio", { cita: deManana, version: 1, accion: "apartar" });
      exigir(apartar.status === 200 && RESPUESTA_RECORDATORIO.safeParse(apartar.cuerpo).success && apartar.cuerpo.resultado === "listo", "recordatorio: la aparta antes de mandarla");
      exigir((await puerta("recordatorio", { cita: deManana, version: 1, accion: "apartar" })).cuerpo.resultado === "ya", "otro corrido que llega después: «ya» (no sale dos veces)");
      const [apartada] = await n.leer<{ recordatorio_en: string | null; version: number }>("citas", `select=recordatorio_en,version&id=eq.${deManana}`);
      exigir(!!apartada?.recordatorio_en && apartada.version === 1, "en la base, con su hora, y la versión no subió");
      exigir(!((await puerta("por-recordar", {})).cuerpo.citas ?? []).some((c: { id: string }) => c.id === deManana), "y ya no sale en la lista de por recordar");

      exigir((await puerta("confirmar", { telefono: "5210000009999", cita: deManana, respuesta: "confirmada" })).status === 404, "confirmar con otro teléfono: 404");
      const confirmar = await puerta("confirmar", { telefono: TELEFONO, cita: deManana, version: 1, respuesta: "confirmada" });
      exigir(confirmar.status === 200 && RESPUESTA_CONFIRMAR.safeParse(confirmar.cuerpo).success && confirmar.cuerpo.resultado === "listo", "confirmar: el «sí» del paciente queda anotado");
      const [confirmada] = await n.leer<{ confirmacion: string | null; confirmacion_origen: string | null; version: number }>("citas", `select=confirmacion,confirmacion_origen,version&id=eq.${deManana}`);
      exigir(confirmada?.confirmacion === "confirmada" && confirmada.confirmacion_origen === "whatsapp" && confirmada.version === 1, "en la base: confirmada, por WhatsApp (lo pone la base), sin subir la versión");
      const enBuscar = ((await puerta("buscar", { telefono: TELEFONO })).cuerpo.citas ?? []).find((c: { id: string }) => c.id === deManana);
      exigir(enBuscar?.confirmacion === "confirmada" && !!enBuscar.recordatorio && CITA_BUSCADA.safeParse(enBuscar).success, "buscar la trae confirmada y con su recordatorio");
      const bitacora = await n.leer<{ usuario_id: string; campos: string[] }>("bitacora", `select=usuario_id,campos&tabla=eq.public.citas&fila_id=eq.${deManana}&operacion=eq.cambio&order=id`);
      exigir(
        bitacora.length === 2 && bitacora.every((r) => r.usuario_id === emitida.usuario) && bitacora[0]!.campos.includes("recordatorio_en") && bitacora[1]!.campos.includes("confirmacion"),
        "la bitácora anota el recordatorio y la confirmación con la cuenta del asistente",
        JSON.stringify(bitacora),
      );
    } finally {
      await n.borrar("citas", `id=eq.${deManana}`);
    }

    // ── 3. La carrera ──
    console.log("\n3. Carrera: recepción de Norte (por la API) y la puerta van por el mismo hueco a la vez (de 15:00 en adelante solo atiende Solís):");
    navegador = await chromium.launch();
    const pN = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pN);
    pN.on("pageerror", (e) => erroresDeConsola.push(`norte: ${e.message}`));
    await pN.goto(base);
    await entrar(pN, de("norte").correo, de("norte").contrasena);
    claves.norte = await inscribir(pN, "norte");
    await esperarAgenda(pN);
    const apiN = await sesionAal2(de("norte"));
    let unaSola = 0;
    for (let i = 0; i < 5; i++) {
      const desde = 15 * 60 + i * 30;
      const [r, p] = await Promise.all([
        apiN.rpc("agendar_cita", {
          p_sucursal: norte,
          p_doctor: solis.id,
          p_sillon: null as unknown as string,
          p_paciente: deLaSemilla[i]!.id,
          p_servicio: null as unknown as string,
          p_inicio: iso(desde),
          p_fin: iso(desde + 30),
        }),
        crear({ nombre: `Carrera ${i + 1} (ficticia)`, inicio: iso(desde), duracion_min: 30 }),
      ]);
      const recepcion = r.data?.[0]?.resultado;
      if ([recepcion, p.cuerpo.resultado].filter((x) => x === "listo").length === 1 && [recepcion, p.cuerpo.resultado].includes("choque")) unaSola++;
    }
    exigir(unaSola === 5, `en ${unaSola} de 5 rondas ganó una sola y la otra recibió el choque`);

    // ── 4. En pantalla ──
    console.log(`\n4. En pantalla: recepción de Norte, el miércoles ${DIA}:`);
    await irAlDia(pN, DIA);
    const deWhatsapp = pN.locator(".agenda-cita:has(.agenda-cita-whatsapp)");
    await deWhatsapp.first().waitFor();
    const conPunto = await deWhatsapp.count();
    exigir(conPunto >= 1, `las citas de WhatsApp se ven con su punto (${conPunto} en pantalla)`);
    exigir((await pN.locator(`[data-cita="${cita1.id}"]`).getAttribute("aria-label"))?.includes("agendada por WhatsApp") ?? false, "y su etiqueta dice «agendada por WhatsApp»");
    await captura(pN, "1-agenda-con-whatsapp.png");

    // Una nueva por la puerta: le llega en vivo
    const t0 = Date.now();
    const enVivo = await crear({ nombre: "En Vivo WhatsApp (ficticia)", inicio: iso(13 * 60 + 30), duracion_min: 45 });
    const nueva = pN.locator(`[data-cita="${enVivo.cuerpo.cita?.id}"]`);
    await nueva.waitFor({ timeout: 10_000 });
    const ms = Date.now() - t0;
    exigir(enVivo.cuerpo.resultado === "listo" && (await nueva.locator(".agenda-cita-whatsapp").count()) === 1, `una cita nueva de WhatsApp aparece en su pantalla en vivo, con el punto (${ms} ms desde que la puerta la recibió)`);
    await captura(pN, "2-llega-en-vivo.png");
    await medidas(pN, "el Día con las citas de WhatsApp en 1280");

    // El pre-registro en Pacientes, y recepción lo completa
    await pN.getByRole("button", { name: "Pacientes" }).click();
    const campo = pN.getByRole("combobox", { name: /Buscar paciente/ });
    await campo.fill("0000004201");
    const fila = pN.locator(".pac-fila", { hasText: "Paciente WhatsApp (ficticia)" });
    await fila.waitFor();
    exigir((await fila.textContent())?.includes("pre-registro de WhatsApp") ?? false, "en Pacientes, la fila dice «pre-registro de WhatsApp»");
    await fila.click();
    const ficha = pN.getByRole("region", { name: "Ficha de Paciente WhatsApp (ficticia)" });
    await ficha.waitFor();
    exigir(await ficha.locator(".pac-pre").isVisible(), "y la ficha pide completarlo");
    await captura(pN, "3-pre-registro.png");
    await medidas(pN, "la ficha del pre-registro en 1280");
    await ficha.getByRole("button", { name: "Editar sus datos" }).click();
    const edicion = pN.getByRole("form", { name: "Editar a Paciente WhatsApp (ficticia)" });
    // Su hermana tiene el mismo teléfono: al guardar, el aviso de 1.3 pide confirmar que es otra persona
    await edicion.getByRole("button", { name: "Guardar los cambios" }).click();
    await edicion.getByRole("checkbox", { name: /Es otra persona con el mismo teléfono/ }).check();
    await edicion.getByRole("button", { name: "Guardar los cambios" }).click();
    await pN.getByText("Se guardaron los cambios de Paciente WhatsApp (ficticia).").waitFor();
    const [completado] = await n.leer<{ pre_registro: boolean }>("pacientes", `select=pre_registro&id=eq.${f1?.paciente_id}`);
    exigir(completado?.pre_registro === false && !(await pN.locator(".pac-pre").isVisible()), "al guardar sus datos, recepción lo completa: la marca se va");
    await pN.keyboard.press("Escape");

    // La dueña revoca la llave
    console.log("\n   La dueña revoca la llave en «Personal»:");
    const pD = await (await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: "es-MX", timezoneId: ZONA })).newPage();
    seguir(pD);
    pD.on("pageerror", (e) => erroresDeConsola.push(`dueña: ${e.message}`));
    await pD.goto(base);
    await entrar(pD, de("duena").correo, de("duena").contrasena);
    claves.duena = await inscribir(pD, "duena");
    await pD.getByRole("heading", { name: "¿Dónde trabajas hoy?" }).waitFor();
    await pD.getByRole("button", { name: /^Norte/ }).click();
    await esperarAgenda(pD);
    await pD.getByRole("button", { name: "Personal" }).click();
    const personal = pD.getByRole("dialog", { name: "Personal" });
    await personal.waitFor();
    const suLlave = personal.locator(".llave", { hasText: emitida.prefijo });
    await suLlave.waitFor();
    exigir((await suLlave.textContent())?.includes("Vigente") ?? false, `ve la llave ${emitida.prefijo}… de Norte, vigente`);
    await captura(pD, "4-personal-llaves.png");
    await medidas(pD, "Personal con las llaves en 1280");
    await suLlave.getByRole("button", { name: `Revocar la llave ${emitida.prefijo}` }).click();
    await suLlave.getByRole("button", { name: "Sí, revocarla" }).click();
    await personal.getByRole("status").filter({ hasText: "ya no agenda" }).waitFor();
    const [revocada] = await n.leer<{ revocada_en: string | null; revocada_por: string | null }>("llaves_asistente", `select=revocada_en,revocada_por&id=eq.${emitida.id}`);
    const [apagada] = await n.leer<{ activo: boolean }>("miembros", `select=activo&usuario_id=eq.${emitida.usuario}`);
    exigir(!!revocada?.revocada_en && revocada.revocada_por === de("duena").usuario_id && apagada?.activo === false, "en la base: revocada por la dueña, y la cuenta del asistente apagada");
    exigir((await suLlave.textContent())?.includes("Revocada") ?? false, "y en la pantalla dice «Revocada»");
    await captura(pD, "5-llave-revocada.png");
    const despues = await puerta("ocupados", { fecha: DIA });
    exigir(despues.status === 401 && /revocada/.test(despues.cuerpo.error ?? ""), `con la llave revocada la puerta contesta 401 («${despues.cuerpo.error}»)`);
    const { data: yaNada } = await comoAsistente.from("citas").select("id").eq("sucursal_id", norte).limit(5);
    exigir((yaNada ?? []).length === 0, "y la sesión que el asistente ya tenía abierta tampoco ve nada: lo decide la base");
    exigir(erroresDeConsola.length === 0, "sin errores de JavaScript en las páginas", erroresDeConsola.join(" | "));
  } catch (e) {
    await dejarConstancia();
    throw e;
  } finally {
    await navegador?.close();
    await servidor.close();
  }

  // ── 5. Al final: ninguna cita viva empalmada en toda la empresa ──
  console.log("\n5. En toda la empresa, contado con la llave secreta:");
  const vivas = (await n.leer<Fila>("citas", `select=${COLUMNAS}&${EMPRESA}&estado=in.(agendada,en_sillon,atendida)`)).map((c) => ({ ...c, r: rangoDe(c.rango)! }));
  let empalmes = 0;
  for (let i = 0; i < vivas.length; i++)
    for (let j = i + 1; j < vivas.length; j++) {
      const [a, b] = [vivas[i]!, vivas[j]!];
      if (a.r.inicio < b.r.fin && b.r.inicio < a.r.fin && (a.doctor_id === b.doctor_id || (a.sillon_id && a.sillon_id === b.sillon_id) || a.paciente_id === b.paciente_id)) empalmes++;
    }
  exigir(empalmes === 0, `${vivas.length} citas vivas, 0 pares empalmados por doctor, sillón o paciente`, `${empalmes} pares`);
  const ordenados = [...tiempos].sort((a, b) => a - b);
  console.log(`   La puerta contestó ${tiempos.length} veces: la mediana, ${Math.round(ordenados[Math.floor(ordenados.length / 2)]!)} ms; la más lenta, ${Math.round(ordenados.at(-1)!)} ms (la primera entra a Auth).`);

  guardarCredenciales({ preparados: new Date().toISOString(), usuarios: credenciales.map((c) => ({ ...c, totp: claves[c.clave] ?? null })) });
  console.log(fallas.length === 0 ? "\nTODO EN VERDE." : `\n${fallas.length} FALLA(S):\n - ${fallas.join("\n - ")}`);
  console.log(`Capturas en ${fileURLToPath(CAPTURAS)}. Las citas de la prueba se quedan, para verlas en la app (el miércoles ${DIA} en Norte); la siguiente corrida las borra.`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch(async (e: Error) => {
  console.error(`\nLa prueba tronó: ${e.stack ?? e.message}`);
  process.exit(1);
});
