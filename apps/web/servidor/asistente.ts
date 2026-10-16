/**
 * La puerta de la recepcionista de WhatsApp: el contrato HTTP /api/asistente/v1/ (subfase 1.5; docs/decisiones/0009).
 *
 * El bot (recepcionista-ia-whatsapp, con CRM_URL y CRM_LLAVE) agenda directo en el CRM. Cada operación entra como el
 * asistente de esa llave (sesionAsistente.ts: aal2, sin la llave secreta) y pasa por las funciones de la agenda de 1.4
 * (agendar_cita, mover_cita y cambiar_estado_cita), así que manda la regla por fila del asistente (solo dentro del
 * horario; nunca «en sillón» ni «atendida») y la bitácora lo anota. Solo toca la agenda; nunca el expediente.
 *
 *   POST /api/asistente/v1/<operación>      Authorization: Bearer <la llave>      el cuerpo y la respuesta, en JSON
 *
 *   ocupados       { fecha }                                        → { fecha, zona, abierto, doctores: [{ libres }] }
 *   siguiente-dia  { despues, dias? }                               → { encontrado: true, fecha, saltados, zona, abierto,
 *                                                                       doctores } o { encontrado: false, dias }
 *   crear          { telefono, nombre, servicio, inicio, duracion_min }
 *                                                                   → { resultado: "listo", cita }, { resultado: "choque",
 *                                                                       por: "doctor" | "paciente" } o
 *                                                                       { resultado: "fuera_de_horario" }
 *   buscar         { telefono }                                     → { citas }
 *   mover          { telefono, cita, version?, inicio, duracion_min, servicio? }
 *                                                                   → lo mismo que crear, o { resultado: "cambio" }
 *   cancelar       { telefono, cita, version? }                     → { resultado: "listo" | "cambio" | "no_se_puede" }
 *   clinica        { desde, dias? }                                 → { zona, servicios: [{ nombre, duracion_min, precio }],
 *                                                                       semana: [{ dia, abierto }], fechas: [{ fecha, abierto }] }
 *   por-recordar   {}                                               → { fecha, zona, citas: [{ id, version, inicio, fin,
 *                                                                       telefono, nombre }] }
 *   recordatorio   { cita, version, accion: "apartar" | "soltar" }  → { resultado: "listo" | "ya" | "cambio" | "no_se_puede" }
 *   confirmar      { telefono, cita, version?, respuesta: "confirmada" | "no_puede" }
 *                                                                   → { resultado: "listo" | "cambio" | "no_se_puede" }
 *
 * - Las horas son instantes ISO con su zona; las fechas, AAAA-MM-DD en la zona de la sucursal (va en `zona`).
 * - Una cita es { id, version, inicio, fin, servicio, doctor }, y un rango, { desde, hasta }.
 * - Lo libre va por doctor y sin nombres (por qué, en @crm/dominio/asistente).
 * - Desde F2.1, con los días cerrados y abiertos de la sucursal: un día cerrado no se ofrece (ocupados, siguiente-dia) y se
 *   contesta «fuera_de_horario»; una apertura sí se ofrece. El contrato no cambia, y el bot tampoco.
 * - Desde F2.2 (docs/decisiones/0015), lo que el bot le dice al paciente sale de aquí:
 *   - clinica: los servicios activos por nombre, con su duración y su precio como texto exacto («650.00»); la semana de la
 *     sucursal (dia 1 = lunes … 7 = domingo; abierto, la unión de los turnos de sus doctores activos, [{ abre, cierra }] en
 *     «HH:MM» de la sucursal, con «24:00» si cierra a medianoche); y los días de [desde, desde + dias) en que lo abierto
 *     no es el de la semana. Sin motivos de cierre, sin doctores, sin ids;
 *   - la cita de crear, mover y buscar trae `doctor`: el nombre de su ficha («Dra. Elena Ruiz Campos»), o null. Nunca el
 *     de un paciente.
 *   Lo que contesta se describe con Zod en @crm/dominio/asistente (RESPUESTA_CLINICA y CITA_DEL_ASISTENTE, estrictos).
 * - Desde F2.3 (docs/decisiones/0016), los recordatorios del día anterior y lo que contesta el paciente:
 *   - por-recordar: las citas de MAÑANA de la sucursal (cuál es mañana lo decide la base, en la hora de la sucursal), sin
 *     recordatorio ni respuesta, con el teléfono en E.164 y el PRIMER nombre del paciente: es lo único que la frontera del
 *     asistente creció, y solo de un día;
 *   - recordatorio: aparta el recordatorio de una cita antes de mandarlo (solo un corrido gana: el otro oye «ya») o lo suelta
 *     si Meta dijo que no;
 *   - confirmar: el «sí» o el «no puedo» del paciente, solo en citas de ese teléfono, como cancelar;
 *   - la cita de buscar trae además `confirmacion` y `recordatorio` (CITA_BUSCADA). Mover o cancelar la cita los borra.
 * - El teléfono va siempre en el cuerpo, nunca en la URL: las URL quedan en los registros.
 * - Errores, como { error }: 400 (los datos), 401 (la llave no sirve o la revocaron), 404 (esa cita no es de ese
 *   teléfono o ya no está agendada), 405, 409 (la cuenta del asistente no tiene una sola sucursal), 503 (Supabase Auth
 *   pidió esperar) y 502 (la base o Auth fallaron). Nada se da por libre si algo no se pudo leer.
 */
import type { PostgrestError } from "@supabase/supabase-js";
import { masDias, type Horario, type PorFecha } from "@crm/dominio/agenda";
import {
  ESQUEMAS_DEL_ASISTENTE,
  aInstante,
  candidatos,
  diaDelAsistente,
  fechasDistintas,
  horaDelContrato,
  semanaDeLaSucursal,
  siguienteDiaConHorario,
  telefonoDeWhatsapp,
  type CitaBuscada,
  type CitaDelAsistente,
  type CitaOcupada,
  type DiaDelAsistente,
  type OperacionDelAsistente,
  type RespuestaClinica,
  type RespuestaPorRecordar,
  type Tramo,
} from "@crm/dominio/asistente";
import { normalizarNombre } from "@crm/dominio/pacientes";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { rangoDe } from "../src/datos/rango";
import { entornoPublico, type EntornoPublico } from "./entorno";
import { cuerpoJson, fallo, json } from "./http";
import { olvidarSesion, sesionDelAsistente } from "./sesionAsistente";
import { clienteComo, type Cliente } from "./supabase";

export type Operacion = OperacionDelAsistente;
type Datos<O extends Operacion> = ReturnType<(typeof ESQUEMAS_DEL_ASISTENTE)[O]["parse"]>;

interface Contexto {
  como: Cliente;
  empresa: string;
  sucursal: string;
  zona: string;
}

/** Lo que dijo la base, ya en la respuesta de la puerta */
class FalloDeLaBase extends Error {
  constructor(readonly respuesta: Response) {
    super("la base dijo que no");
  }
}

export async function atenderAsistente(op: Operacion, request: Request, entorno: EntornoPublico): Promise<Response> {
  if (request.method !== "POST") return fallo(405, "Esta función solo recibe POST.");
  const llave = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!llave) return fallo(401, "Falta la llave del asistente.");

  // Dos vueltas como máximo: si la base dice que el token guardado ya no sirve, se vuelve a entrar una vez
  for (let vuelta = 0; ; vuelta++) {
    const sesion = await sesionDelAsistente(llave, entorno);
    if (sesion instanceof Response) return sesion;
    const como = clienteComo(entorno, sesion.token);
    const ctx = await contextoDe(como, sesion.usuario);
    if (ctx instanceof Response) {
      if (ctx.status === 401) olvidarSesion(llave);
      if (ctx.status === 401 && ctx.headers.get("x-token-vencido") && vuelta === 0) continue;
      return ctx;
    }
    try {
      return await operar(op, { como, ...ctx }, await cuerpoJson(request));
    } catch (e) {
      if (e instanceof FalloDeLaBase) return e.respuesta;
      throw e;
    }
  }
}

/**
 * Quién es la cuenta: su empresa, que siga activa (revocar la llave la apaga) y su única sucursal, con su zona. Se
 * revisa en cada petición: con la cuenta apagada, la base le daría 0 horarios, y la puerta contestaría «cerrado».
 */
async function contextoDe(como: Cliente, usuario: string): Promise<Omit<Contexto, "como"> | Response> {
  const [m, ms, s] = await Promise.all([
    como.from("miembros").select("empresa_id, puesto, activo").eq("usuario_id", usuario),
    como.from("miembro_sucursales").select("sucursal_id").eq("usuario_id", usuario),
    como.from("sucursales").select("id, zona_horaria"),
  ]);
  const error = m.error ?? ms.error ?? s.error;
  if (error) return falloDeLaBase(error);
  const yo = (m.data ?? []).find((x) => x.puesto === "asistente");
  if (!yo) return fallo(401, "La llave no abre una cuenta de asistente.");
  if (!yo.activo) return fallo(401, "La llave fue revocada: la cuenta del asistente está apagada.");
  const mias = ms.data ?? [];
  if (mias.length !== 1) return fallo(409, "La cuenta del asistente debe atender una sola sucursal.");
  const sucursal = (s.data ?? []).find((x) => x.id === mias[0]!.sucursal_id);
  if (!sucursal) return fallo(502, "No veo la sucursal del asistente.");
  return { empresa: yo.empresa_id, sucursal: sucursal.id, zona: sucursal.zona_horaria };
}

// ── Las operaciones ──────────────────────────────────────────────────────────────────────────────────

async function operar(op: Operacion, ctx: Contexto, cuerpo: unknown): Promise<Response> {
  const leido = ESQUEMAS_DEL_ASISTENTE[op].safeParse(cuerpo ?? {});
  if (!leido.success) return fallo(400, `Revisa los datos: ${leido.error.issues.map((i) => `${i.path.join(".") || "cuerpo"}: ${i.message}`).join("; ")}`);
  const datos = leido.data as Record<string, unknown>;
  const tel = typeof datos.telefono === "string" ? telefonoDeWhatsapp(datos.telefono) : undefined;
  if (tel === null) return fallo(400, "Ese teléfono no se entiende: va con su código de país, como lo manda WhatsApp.");

  switch (op) {
    case "ocupados": {
      const d = datos as Datos<"ocupados">;
      return json(200, { fecha: d.fecha, zona: ctx.zona, ...enInstantes(d.fecha, await dia(ctx, d.fecha), ctx.zona) });
    }
    case "siguiente-dia": {
      const d = datos as Datos<"siguiente-dia">;
      const { horarios, porFecha, doctores } = await horariosYDoctores(ctx);
      const s = siguienteDiaConHorario({ despues: d.despues, dias: d.dias, sucursal: ctx.sucursal, horarios, porFecha, doctores: doctores.map((x) => x.id) });
      if (!s) return json(200, { encontrado: false, dias: d.dias });
      return json(200, { encontrado: true, fecha: s.fecha, saltados: s.saltados, zona: ctx.zona, ...enInstantes(s.fecha, await dia(ctx, s.fecha), ctx.zona) });
    }
    case "crear":
      return crear(ctx, tel!, datos as Datos<"crear">);
    case "buscar":
      return json(200, { citas: await conSuDoctor(ctx, await citasDelTelefono(ctx, tel!)) });
    case "mover":
      return mover(ctx, tel!, datos as Datos<"mover">);
    case "cancelar":
      return cancelar(ctx, tel!, datos as Datos<"cancelar">);
    case "clinica":
      return json(200, await clinica(ctx, datos as Datos<"clinica">));
    case "por-recordar":
      return json(200, await porRecordar(ctx));
    case "recordatorio": {
      const d = datos as Datos<"recordatorio">;
      const resultado = await leer(ctx.como.rpc("recordatorio_de_cita", { p_cita: d.cita, p_version: d.version, p_apartar: d.accion === "apartar" }));
      return json(200, { resultado });
    }
    case "confirmar":
      return confirmar(ctx, tel!, datos as Datos<"confirmar">);
  }
}

/**
 * Las citas de mañana para el recordatorio (F2.3): lo que da la base, que decide cuál es mañana y solo deja ver el teléfono
 * y el primer nombre de quien tiene cita. La `fecha` es para que el bot sepa de qué día son.
 */
async function porRecordar(ctx: Contexto): Promise<RespuestaPorRecordar> {
  const filas = await leer(ctx.como.rpc("citas_por_recordar", { p_empresa: ctx.empresa }));
  return {
    fecha: masDias(fechaLocalYMD(new Date(), ctx.zona), 1),
    zona: ctx.zona,
    citas: filas.map((c) => ({
      id: c.cita_id,
      version: c.version,
      inicio: new Date(c.inicio).toISOString(),
      fin: new Date(c.fin).toISOString(),
      telefono: c.telefono,
      nombre: c.nombre,
    })),
  };
}

/** Lo que contestó el paciente (F2.3), como cancelar: solo una cita de ese teléfono, con su versión */
async function confirmar(ctx: Contexto, tel: string, d: Datos<"confirmar">): Promise<Response> {
  const actual = (await citasDelTelefono(ctx, tel)).find((c) => c.id === d.cita);
  if (!actual) return fallo(404, "Esa cita no es de ese teléfono, o ya no está agendada.");
  if (d.version !== undefined && d.version !== actual.version) return json(200, { resultado: "cambio" });
  const [r] = await leer(ctx.como.rpc("confirmar_cita", { p_cita: d.cita, p_version: actual.version, p_respuesta: d.respuesta }));
  return json(200, { resultado: r?.resultado === "listo" || r?.resultado === "cambio" ? r.resultado : "no_se_puede" });
}

const porNombre = new Intl.Collator("es", { sensitivity: "base" });
/** El nombre de la ficha de un doctor (F2.2), o null si no está en la lista */
const nombreDe = (doctores: readonly { id: string; nombre: string }[], id: string) => doctores.find((x) => x.id === id)?.nombre ?? null;

/**
 * Lo que la recepcionista le dice al paciente de la clínica (F2.2): el catálogo con su duración y su precio, la semana de
 * la sucursal y los días distintos de la ventana. Es lo que el asistente ya lee en la base con su regla por fila, sin
 * motivos de cierre, ids ni nombres. Si algo no se pudo leer, 502: el bot usa su copia o dice que no lo tiene a la mano.
 */
async function clinica(ctx: Contexto, d: Datos<"clinica">): Promise<RespuestaClinica> {
  const [{ horarios, porFecha, doctores }, servicios] = await Promise.all([
    horariosYDoctores(ctx),
    // el precio como texto: el numeric de la base no pasa por un número de JavaScript, y no se redondea
    leer(ctx.como.from("servicios").select("nombre, duracion_min, precio::text").eq("activo", true)),
  ]);
  const activos = doctores.map((x) => x.id);
  const enHoras = (tramos: readonly Tramo[]) => tramos.map((t) => ({ abre: horaDelContrato(t.desde), cierra: horaDelContrato(t.hasta) }));
  return {
    zona: ctx.zona,
    servicios: [...servicios]
      .sort((a, b) => porNombre.compare(a.nombre, b.nombre))
      .map((s) => ({ nombre: s.nombre, duracion_min: s.duracion_min, precio: s.precio })),
    semana: semanaDeLaSucursal({ sucursal: ctx.sucursal, horarios, doctores: activos }).map((x) => ({ dia: x.dia, abierto: enHoras(x.abierto) })),
    fechas: fechasDistintas({ sucursal: ctx.sucursal, horarios, porFecha, doctores: activos, desde: d.desde, dias: d.dias }).map((x) => ({
      fecha: x.fecha,
      abierto: enHoras(x.abierto),
    })),
  };
}

/**
 * Las citas de buscar, cada una con el nombre de su doctor (F2.2) y, desde F2.3, lo que contestó el paciente y cuándo
 * salió su recordatorio. Se leen como el asistente: de citas, su doctor y esas dos columnas (la regla por fila: las de su
 * sucursal, y citas_del_telefono solo da esas), y de doctores, su nombre, también el de uno que ya no está activo. Sin
 * citas, no se pregunta nada más.
 */
async function conSuDoctor(ctx: Contexto, citas: Omit<CitaDelAsistente, "doctor">[]): Promise<CitaBuscada[]> {
  if (citas.length === 0) return [];
  const filas = await leer(ctx.como.from("citas").select("id, doctor_id, confirmacion, recordatorio_en").in("id", citas.map((c) => c.id)));
  const ids = [...new Set(filas.map((f) => f.doctor_id))];
  const doctores = ids.length === 0 ? [] : await leer(ctx.como.from("doctores").select("id, nombre").in("id", ids));
  const suFila = new Map(filas.map((f) => [f.id, f]));
  return citas.map((c) => {
    const f = suFila.get(c.id);
    return {
      ...c,
      doctor: f ? nombreDe(doctores, f.doctor_id) : null,
      confirmacion: f?.confirmacion ?? null,
      recordatorio: f?.recordatorio_en ? new Date(f.recordatorio_en).toISOString() : null,
    };
  });
}

// La base acepta null en el sillón y el servicio aunque el tipo generado no lo diga (igual que la app, src/agenda/datos.ts)
const quizas = (v: string | null) => v as string;

async function crear(ctx: Contexto, tel: string, d: Datos<"crear">): Promise<Response> {
  const inicio = new Date(d.inicio);
  const fin = new Date(inicio.getTime() + d.duracion_min * 60_000);
  const [{ horarios, porFecha, doctores }, citas, servicios] = await Promise.all([
    horariosYDoctores(ctx),
    citasDelDia(ctx, fechaLocalYMD(inicio, ctx.zona)),
    leer(ctx.como.from("servicios").select("id, nombre").eq("activo", true)),
  ]);
  const quienes = candidatos({ inicio, fin, zona: ctx.zona, sucursal: ctx.sucursal, horarios, porFecha, doctores, citas });
  if (!quienes.conHorario) return json(200, { resultado: "fuera_de_horario" });
  if (quienes.libres.length === 0) return json(200, { resultado: "choque", por: "doctor" });

  // El servicio se liga por su nombre (sin acentos ni mayúsculas); si el catálogo no lo tiene, la cita entra sin él
  const servicio = servicios.find((s) => normalizarNombre(s.nombre) === normalizarNombre(d.servicio)) ?? null;
  const paciente = await leer(ctx.como.rpc("paciente_del_asistente", { p_empresa: ctx.empresa, p_telefono: tel, p_nombre: d.nombre }));
  for (const doctor of quienes.libres) {
    const [r] = await leer(
      ctx.como.rpc("agendar_cita", {
        p_sucursal: ctx.sucursal,
        p_doctor: doctor,
        p_sillon: quizas(null),
        p_paciente: paciente,
        p_servicio: quizas(servicio?.id ?? null),
        p_inicio: inicio.toISOString(),
        p_fin: fin.toISOString(),
      }),
    );
    if (r?.resultado === "listo") {
      const cita: CitaDelAsistente = {
        id: r.cita_id,
        version: r.version,
        inicio: inicio.toISOString(),
        fin: fin.toISOString(),
        servicio: servicio?.nombre ?? null,
        // F2.2: con quién quedó, para que el bot se lo diga al paciente
        doctor: nombreDe(doctores, doctor),
      };
      return json(200, { resultado: "listo", cita });
    }
    if (r?.resultado === "choque" && r.choque_por === "paciente") return json(200, { resultado: "choque", por: "paciente" });
    // Chocó con otra cita de ese doctor (la agendaron en el último instante) o su horario cambió: el siguiente
  }
  return json(200, { resultado: "choque", por: "doctor" });
}

async function mover(ctx: Contexto, tel: string, d: Datos<"mover">): Promise<Response> {
  const actual = (await citasDelTelefono(ctx, tel)).find((c) => c.id === d.cita);
  if (!actual) return fallo(404, "Esa cita no es de ese teléfono, o ya no está agendada.");
  if (d.version !== undefined && d.version !== actual.version) return json(200, { resultado: "cambio" });
  const [fila] = await leer(ctx.como.from("citas").select("doctor_id, sillon_id").eq("id", d.cita));
  if (!fila) return fallo(404, "Esa cita no es de ese teléfono, o ya no está agendada.");

  const inicio = new Date(d.inicio);
  const fin = new Date(inicio.getTime() + d.duracion_min * 60_000);
  const [{ horarios, porFecha, doctores }, citas] = await Promise.all([horariosYDoctores(ctx), citasDelDia(ctx, fechaLocalYMD(inicio, ctx.zona))]);
  const quienes = candidatos({ inicio, fin, zona: ctx.zona, sucursal: ctx.sucursal, horarios, porFecha, doctores, citas, excepto: d.cita, preferido: fila.doctor_id });
  if (!quienes.conHorario) return json(200, { resultado: "fuera_de_horario" });
  if (quienes.libres.length === 0) return json(200, { resultado: "choque", por: "doctor" });

  // El mismo doctor si está libre (candidatos lo pone primero); el sillón se queda si sigue libre, y si no, la cita va
  // a «Sin sillón» y recepción le pone otro
  for (const doctor of quienes.libres) {
    for (const sillon of fila.sillon_id ? [fila.sillon_id, null] : [null]) {
      const [r] = await leer(
        ctx.como.rpc("mover_cita", {
          p_cita: d.cita,
          p_version: actual.version,
          p_doctor: doctor,
          p_sillon: quizas(sillon),
          p_inicio: inicio.toISOString(),
          p_fin: fin.toISOString(),
        }),
      );
      if (r?.resultado === "listo") {
        const movida: CitaDelAsistente = { ...actual, version: r.version, inicio: inicio.toISOString(), fin: fin.toISOString(), doctor: nombreDe(doctores, doctor) };
        return json(200, { resultado: "listo", cita: d.servicio === undefined ? movida : await cambiarServicio(ctx, movida, d.servicio) });
      }
      if (r?.resultado === "cambio") return json(200, { resultado: "cambio" });
      if (r?.resultado === "choque" && r.choque_por === "paciente") return json(200, { resultado: "choque", por: "paciente" });
      if (!(r?.resultado === "choque" && r.choque_por === "sillon")) break;
    }
  }
  return json(200, { resultado: "choque", por: "doctor" });
}

/**
 * El paciente pidió otro servicio (el bot ya mandó su duración, y la cita ya se movió con ella): se liga por nombre,
 * como al crear, con la versión que dejó mover_cita y como el asistente (su regla por fila y la bitácora). Si alguien la
 * cambió en ese instante, la cita se queda con el servicio de antes: lo dice la versión que regresa.
 */
async function cambiarServicio<C extends { id: string; version: number; servicio: string | null }>(ctx: Contexto, cita: C, servicio: string): Promise<C> {
  const servicios = await leer(ctx.como.from("servicios").select("id, nombre").eq("activo", true));
  const elegido = servicios.find((s) => normalizarNombre(s.nombre) === normalizarNombre(servicio)) ?? null;
  const [hecha] = await leer(
    ctx.como.from("citas").update({ servicio_id: quizas(elegido?.id ?? null) }).eq("id", cita.id).eq("version", cita.version).select("version"),
  );
  return hecha ? { ...cita, version: hecha.version, servicio: elegido?.nombre ?? null } : cita;
}

async function cancelar(ctx: Contexto, tel: string, d: Datos<"cancelar">): Promise<Response> {
  const actual = (await citasDelTelefono(ctx, tel)).find((c) => c.id === d.cita);
  if (!actual) return fallo(404, "Esa cita no es de ese teléfono, o ya no está agendada.");
  if (d.version !== undefined && d.version !== actual.version) return json(200, { resultado: "cambio" });
  // con su motivo (F2.1): recepción ve en la ficha de la cita por qué se canceló
  const { data, error } = await ctx.como.rpc("cambiar_estado_cita", { p_cita: d.cita, p_version: actual.version, p_estado: "cancelada", p_motivo: MOTIVO_DE_WHATSAPP });
  // Ya en el sillón o atendida: la regla por fila del asistente no lo deja (42501), y eso lo decide recepción
  if (error?.code === "42501") return json(200, { resultado: "no_se_puede" });
  if (error) throw new FalloDeLaBase(falloDeLaBase(error));
  const r = data?.[0];
  if (r?.resultado === "listo") return json(200, { resultado: "listo" });
  return json(200, { resultado: r?.resultado === "cambio" ? "cambio" : "no_se_puede" });
}

// ── Lo que se le pide a la base, como el asistente ───────────────────────────────────────────────────

/** El resultado de una consulta, o el fallo de la base ya como respuesta (lo atrapa atenderAsistente) */
async function leer<T>(consulta: PromiseLike<{ data: T | null; error: PostgrestError | null }>): Promise<NonNullable<T>> {
  const { data, error } = await consulta;
  if (error) throw new FalloDeLaBase(falloDeLaBase(error));
  if (data === null || data === undefined) throw new FalloDeLaBase(fallo(502, "La base no contestó nada."));
  return data as NonNullable<T>;
}

/** El motivo con que el asistente cancela: lo pidió el paciente por WhatsApp (F2.1) */
export const MOTIVO_DE_WHATSAPP = "El paciente la canceló por WhatsApp";

/** Los horarios de la sucursal, sus días cerrados y abiertos (F2.1) y los doctores activos: si algo no se pudo leer, nada se ofrece */
async function horariosYDoctores(ctx: Contexto): Promise<{ horarios: Horario[]; porFecha: PorFecha; doctores: { id: string; nombre: string }[] }> {
  const [horarios, cerrados, abiertos, doctores] = await Promise.all([
    leer(ctx.como.from("horarios_doctor").select("doctor_id, sucursal_id, dia, abre, cierra").eq("sucursal_id", ctx.sucursal)),
    leer(ctx.como.from("dias_cerrados").select("sucursal_id, doctor_id, desde, hasta").eq("sucursal_id", ctx.sucursal)),
    leer(ctx.como.from("dias_abiertos").select("sucursal_id, doctor_id, fecha, abre, cierra").eq("sucursal_id", ctx.sucursal)),
    leer(ctx.como.from("doctores").select("id, nombre").eq("activo", true)),
  ]);
  return {
    horarios: horarios.map((h) => ({ doctor: h.doctor_id, sucursal: h.sucursal_id, dia: h.dia, abre: h.abre, cierra: h.cierra })),
    porFecha: {
      cerrados: cerrados.map((c) => ({ sucursal: c.sucursal_id, doctor: c.doctor_id, desde: c.desde, hasta: c.hasta })),
      abiertos: abiertos.map((a) => ({ sucursal: a.sucursal_id, doctor: a.doctor_id, fecha: a.fecha, abre: a.abre, cierra: a.cierra })),
    },
    doctores,
  };
}

/**
 * Las citas vivas de la sucursal que tocan ese día. Se piden por `inicio` (desde 12 h antes de su medianoche: ninguna
 * dura más), nunca con && sobre el rango: con las reglas por fila, && no entra al índice (CLAUDE.md, invariante 4e).
 */
async function citasDelDia(ctx: Contexto, dia: string): Promise<CitaOcupada[]> {
  const desde = new Date(instanteLocal(`${dia}T00:00:00`, ctx.zona).getTime() - 12 * 3600_000);
  const hasta = instanteLocal(`${masDias(dia, 1)}T00:00:00`, ctx.zona);
  const filas = await leer(
    ctx.como
      .from("citas")
      .select("id, doctor_id, rango")
      .eq("sucursal_id", ctx.sucursal)
      .in("estado", ["agendada", "en_sillon", "atendida"])
      .gte("inicio", desde.toISOString())
      .lt("inicio", hasta.toISOString()),
  );
  return filas.map((f) => {
    const r = rangoDe(f.rango);
    if (!r) throw new FalloDeLaBase(fallo(502, "La base mandó un rango de cita que no se entiende."));
    return { id: f.id, doctor: f.doctor_id, inicio: r.inicio, fin: r.fin };
  });
}

async function dia(ctx: Contexto, fecha: string): Promise<DiaDelAsistente> {
  const [{ horarios, porFecha, doctores }, citas] = await Promise.all([horariosYDoctores(ctx), citasDelDia(ctx, fecha)]);
  return diaDelAsistente({ fecha, zona: ctx.zona, sucursal: ctx.sucursal, horarios, porFecha, doctores: doctores.map((d) => d.id), citas });
}

async function citasDelTelefono(ctx: Contexto, tel: string) {
  const filas = await leer(ctx.como.rpc("citas_del_telefono", { p_empresa: ctx.empresa, p_telefono: tel }));
  return filas.map((c) => ({
    id: c.cita_id,
    version: c.version,
    inicio: new Date(c.inicio).toISOString(),
    fin: new Date(c.fin).toISOString(),
    servicio: c.servicio ?? null,
  }));
}

/** Lo abierto y lo libre de cada doctor, en instantes ISO; los doctores, sin nombre ni id */
function enInstantes(fecha: string, d: DiaDelAsistente, zona: string) {
  const rango = (t: Tramo) => ({ desde: aInstante(fecha, t.desde, zona).toISOString(), hasta: aInstante(fecha, t.hasta, zona).toISOString() });
  return { abierto: d.abierto.map(rango), doctores: d.doctores.map((x) => ({ libres: x.libres.map(rango) })) };
}

/** Lo que dijo la base, en palabras para el bot */
function falloDeLaBase(e: PostgrestError): Response {
  // El token ya no sirve (venció o lo cerraron): se avisa para entrar otra vez
  if (e.code === "PGRST301" || e.code === "PGRST303") {
    return Response.json({ error: "La sesión del asistente venció." }, { status: 401, headers: { "cache-control": "no-store", "x-token-vencido": "1" } });
  }
  if (e.code === "42501") return fallo(403, "La base no deja al asistente hacer eso.");
  if (e.code === "22023") return fallo(400, e.message); // los mensajes de las funciones del asistente ya vienen en español
  return fallo(502, "La base no pudo contestar. Intenta de nuevo.");
}

/** La función de Vercel de cada operación: api/asistente/v1/<operación>.ts solo la exporta */
export const funcionDelAsistente = (op: Operacion) => ({
  async fetch(request: Request): Promise<Response> {
    try {
      return await atenderAsistente(op, request, entornoPublico());
    } catch (e) {
      console.error(`asistente/${op}: ${(e as Error).message}`);
      return fallo(500, "La función no está bien configurada.");
    }
  },
});
