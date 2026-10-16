/**
 * Lo que la agenda le pide a la base (subfase 1.4). Todo va con el token de quien entró: lo que sus reglas por fila no
 * le dejan ver no llega, ni por la API ni en vivo. Crear, mover y cambiar de estado son funciones de la base
 * (public.agendar_cita, mover_cita y cambiar_estado_cita) que deciden los choques; aquí no se decide nada.
 *
 * Las citas se piden por «inicio» (la columna con índice): con las reglas por fila, un filtro con «&&» no usa el índice
 * (docs/decisiones/0008). Ninguna dura más de 12 h, así que se piden desde 12 h antes del primer día.
 */
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import type { Horario, Lado, PorFecha } from "@crm/dominio/agenda";
import type { Database } from "@crm/db/tipos";
import type { Cliente } from "../supabase";
import { citaDe, type Cita, type FilaCita } from "./logica";

export interface Doctor {
  id: string;
  nombre: string;
  especialidad: string | null;
  usuario_id: string | null;
  activo: boolean;
}
export interface Sillon {
  id: string;
  sucursal_id: string;
  nombre: string;
  activo: boolean;
}
export interface Servicio {
  id: string;
  nombre: string;
  duracion_min: number;
  /** en pesos (numeric en la base): la cita nueva lo muestra (F2.1) */
  precio: number;
  activo: boolean;
}
export interface Catalogo {
  doctores: Doctor[];
  sillones: Sillon[];
  servicios: Servicio[];
  horarios: Horario[];
  /** los días cerrados y abiertos de las sucursales que se ven (F2.1) */
  porFecha: PorFecha;
}

const falla = (que: string) => new Error(`No pude leer ${que}. Revisa tu conexión e intenta de nuevo.`);

/**
 * Los doctores y los servicios de la empresa; los sillones, los horarios y los días cerrados y abiertos (F2.1) de las
 * sucursales que ve quien entró
 */
export async function catalogo(supabase: Cliente, empresa: string): Promise<Catalogo> {
  const [doctores, sillones, servicios, horarios, cerrados, abiertos] = await Promise.all([
    supabase.from("doctores").select("id, nombre, especialidad, usuario_id, activo").eq("empresa_id", empresa).order("nombre"),
    supabase.from("sillones").select("id, sucursal_id, nombre, activo").eq("empresa_id", empresa).order("nombre"),
    supabase.from("servicios").select("id, nombre, duracion_min, precio, activo").eq("empresa_id", empresa).order("nombre"),
    supabase.from("horarios_doctor").select("doctor_id, sucursal_id, dia, abre, cierra").eq("empresa_id", empresa),
    supabase.from("dias_cerrados").select("sucursal_id, doctor_id, desde, hasta, motivo").eq("empresa_id", empresa),
    supabase.from("dias_abiertos").select("sucursal_id, doctor_id, fecha, abre, cierra, motivo").eq("empresa_id", empresa),
  ]);
  if (doctores.error || sillones.error || servicios.error || horarios.error || cerrados.error || abiertos.error) throw falla("los doctores y los horarios");
  return {
    doctores: doctores.data,
    sillones: sillones.data,
    servicios: servicios.data,
    horarios: horarios.data.map((h) => ({ doctor: h.doctor_id, sucursal: h.sucursal_id, dia: h.dia, abre: h.abre, cierra: h.cierra })),
    porFecha: {
      cerrados: cerrados.data.map((c) => ({ sucursal: c.sucursal_id, doctor: c.doctor_id, desde: c.desde, hasta: c.hasta, motivo: c.motivo })),
      abiertos: abiertos.data.map((a) => ({ sucursal: a.sucursal_id, doctor: a.doctor_id, fecha: a.fecha, abre: a.abre, cierra: a.cierra, motivo: a.motivo })),
    },
  };
}

const COLUMNAS =
  "id, version, rango, estado, origen, sucursal_id, doctor_id, sillon_id, paciente_id, servicio_id, motivo_cancelacion, " +
  // F2.3: lo que dijo el paciente y cuándo salió su recordatorio
  "confirmacion, confirmacion_origen, confirmacion_en, recordatorio_en";
/** La API entrega a lo más 1,000 renglones por petición (lo fija Supabase): un mes lleno de una sucursal puede pasar */
const PAGINA = 1000;

/** Las citas de unas sucursales que empiezan en [desde, hasta), en orden, con el nombre de su paciente si se ve */
export async function citasEntre(
  supabase: Cliente,
  sucursales: string[],
  desde: Date,
  hasta: Date,
): Promise<{ citas: Cita[]; nombres: Map<string, string> }> {
  const citas: Cita[] = [];
  const nombres = new Map<string, string>();
  for (let i = 0; ; i += PAGINA) {
    const { data, error } = await supabase
      .from("citas")
      .select(`${COLUMNAS}, pacientes(nombre)`)
      .in("sucursal_id", sucursales)
      .gte("inicio", desde.toISOString())
      .lt("inicio", hasta.toISOString())
      .order("inicio")
      .order("id")
      .range(i, i + PAGINA - 1);
    if (error) throw falla("la agenda");
    for (const f of data) {
      const c = citaDe(f as FilaCita);
      if (c) citas.push(c);
      if (f.pacientes?.nombre) nombres.set(f.paciente_id, f.pacientes.nombre);
    }
    if (data.length < PAGINA) return { citas, nombres };
  }
}

/** Una cita por su id (la de un choque, o la que llegó en vivo de alguien que no estaba), si quien mira la ve */
export async function citaPorId(supabase: Cliente, id: string): Promise<{ cita: Cita; paciente: string | null } | null> {
  const { data } = await supabase.from("citas").select(`${COLUMNAS}, pacientes(nombre)`).eq("id", id).maybeSingle();
  if (!data) return null;
  const cita = citaDe(data as FilaCita);
  return cita && { cita, paciente: data.pacientes?.nombre ?? null };
}

/** Los nombres de unos pacientes (los de las citas que llegaron en vivo). El asistente no ve a nadie: queda vacío */
export async function nombresDe(supabase: Cliente, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data } = await supabase.from("pacientes").select("id, nombre").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id, p.nombre]));
}

// ── Las funciones de la base ───────────────────────────────────────────────────────────────────────

export type Respuesta =
  | { resultado: "listo"; cita: string; version: number }
  | { resultado: "cambio"; cita: string; version: number }
  | { resultado: "fuera_de_horario" }
  | { resultado: "choque"; por: Lado; con: string | null };

type Fila = Database["public"]["Functions"]["agendar_cita"]["Returns"][number];

/** Lo que contestó la función, ya tipado. Si truena (42501: no puede), un error que se puede leer */
function respuesta(r: { data: Fila[] | null; error: { code?: string; message: string } | null }): Respuesta {
  if (r.error) {
    if (r.error.code === "42501") throw new Error("Tu puesto no puede hacer eso en esta sucursal, o la cita ya no la ves.");
    if (r.error.code === "23514" || r.error.code === "22000") throw new Error("Esa hora no tiene sentido: revisa que la cita termine después de empezar y dure menos de 12 horas.");
    throw new Error("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
  }
  const f = r.data?.[0];
  if (!f) throw new Error("La base no contestó. Intenta de nuevo.");
  if (f.resultado === "listo" || f.resultado === "cambio") return { resultado: f.resultado, cita: f.cita_id, version: f.version };
  if (f.resultado === "choque") return { resultado: "choque", por: f.choque_por as Lado, con: f.choque_id ?? null };
  return { resultado: "fuera_de_horario" };
}

export interface CitaNueva {
  sucursal: string;
  doctor: string;
  sillon: string | null;
  paciente: string;
  servicio: string | null;
  inicio: Date;
  fin: Date;
  fueraDeHorario: boolean;
}

export async function agendar(supabase: Cliente, c: CitaNueva): Promise<Respuesta> {
  return respuesta(
    await supabase.rpc("agendar_cita", {
      p_sucursal: c.sucursal,
      p_doctor: c.doctor,
      // la API los acepta vacíos: la base guarda null
      p_sillon: c.sillon as string,
      p_paciente: c.paciente,
      p_servicio: c.servicio as string,
      p_inicio: c.inicio.toISOString(),
      p_fin: c.fin.toISOString(),
      p_fuera_de_horario: c.fueraDeHorario,
    }),
  );
}

/** Mueve una cita: la hora, el doctor, el sillón y, si se pasa, la sucursal (la holgura, CRM-H1; sin ella, se queda) */
export async function mover(
  supabase: Cliente,
  c: { id: string; version: number; doctor: string; sillon: string | null; inicio: Date; fin: Date; fueraDeHorario: boolean; sucursal?: string },
): Promise<Respuesta> {
  return respuesta(
    await supabase.rpc("mover_cita", {
      p_cita: c.id,
      p_version: c.version,
      p_doctor: c.doctor,
      p_sillon: c.sillon as string,
      p_inicio: c.inicio.toISOString(),
      p_fin: c.fin.toISOString(),
      p_fuera_de_horario: c.fueraDeHorario,
      ...(c.sucursal && { p_sucursal: c.sucursal }),
    }),
  );
}

/** Cambia el estado; al cancelar, con su motivo si lo hay (F2.1: la base lo guarda solo en una cancelada) */
export async function cambiarEstado(supabase: Cliente, c: { id: string; version: number }, estado: Cita["estado"], motivo?: string | null): Promise<Respuesta> {
  return respuesta(
    await supabase.rpc("cambiar_estado_cita", { p_cita: c.id, p_version: c.version, p_estado: estado, ...(estado === "cancelada" && motivo && { p_motivo: motivo }) }),
  );
}

/**
 * Anota lo que dijo el paciente (F2.3): recepción, por teléfono, o el doctor. Con la versión que vio la pantalla: si la
 * movieron en otra, «cambio»; si ya empezó o se canceló, «no_se_puede». Cuándo y por dónde los pone la base.
 */
export async function confirmar(supabase: Cliente, c: { id: string; version: number }, respuesta: "confirmada" | "no_puede"): Promise<"listo" | "cambio" | "no_se_puede"> {
  const { data, error } = await supabase.rpc("confirmar_cita", { p_cita: c.id, p_version: c.version, p_respuesta: respuesta });
  if (error) {
    if (error.code === "42501") throw new Error("Tu puesto no puede hacer eso en esta sucursal, o la cita ya no la ves.");
    throw new Error("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
  }
  const r = data?.[0]?.resultado;
  return r === "listo" || r === "cambio" ? r : "no_se_puede";
}

// ── En vivo ────────────────────────────────────────────────────────────────────────────────────────

/** «salio»: la cita se fue a otra sucursal (la holgura, CRM-H1); llega por cambios_de_sucursal, con la de antes */
export type Evento = { tipo: "cambio"; cita: Cita } | { tipo: "baja"; id: string } | { tipo: "salio"; id: string; de: string };
export type EstadoDelCanal = "conectando" | "en_vivo" | "sin_conexion";

/**
 * Escucha las citas de unas sucursales. Realtime revisa cada cambio con el token de quien escucha (sus reglas por
 * fila): lo que no le toca no le llega. Los borrados llegan solo con el id (Realtime no los puede revisar): en la app
 * nadie borra citas; solo la limpieza de las pruebas. Devuelve con qué dejar de escuchar.
 *
 * El token se fija ANTES de suscribirse: Realtime guarda las credenciales con que se suscribió el canal, y darle otro
 * después no las cambia (medido en la nube el 8-oct-2026: suscrito con el token aal1, 0 cambios, aun con setAuth
 * del aal2). Y «en vivo» es cuando Postgres confirma la suscripción, no cuando se une el canal.
 */
export function escucharCitas(
  supabase: Cliente,
  sucursales: string[],
  alEvento: (e: Evento) => void,
  alEstado: (e: EstadoDelCanal) => void,
): () => void {
  const filtro = sucursales.length === 1 ? `sucursal_id=eq.${sucursales[0]}` : `sucursal_id=in.(${sucursales.join(",")})`;
  let dejar = false;
  const canal = supabase
    .channel(`agenda-${sucursales.join("-").slice(0, 60)}-${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "citas", filter: filtro }, (p: RealtimePostgresChangesPayload<FilaCita>) => {
      if (p.eventType === "DELETE") {
        const id = (p.old as Partial<FilaCita>).id;
        if (id) alEvento({ tipo: "baja", id });
        return;
      }
      const cita = citaDe(p.new);
      if (cita) alEvento({ tipo: "cambio", cita });
    })
    // De qué sucursal salió una cita (la holgura, CRM-H1): Realtime no le avisa a la sucursal de antes el cambio de una
    // cita que ya no ve (medido en la nube el 13-oct); este renglón sí lo ve, y con él la pantalla la quita
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "cambios_de_sucursal", filter: filtro.replace("sucursal_id", "de_sucursal") },
      (p: RealtimePostgresChangesPayload<{ cita_id: string; de_sucursal: string }>) => {
        const fila = p.new as Partial<{ cita_id: string; de_sucursal: string }>;
        if (fila.cita_id && fila.de_sucursal) alEvento({ tipo: "salio", id: fila.cita_id, de: fila.de_sucursal });
      },
    )
    .on("system", {}, (p: { extension?: string; status?: string }) => {
      if (p.extension !== "postgres_changes") return;
      alEstado(p.status === "ok" ? "en_vivo" : "sin_conexion");
    });
  void supabase.auth.getSession().then(async ({ data }) => {
    if (dejar) return;
    if (data.session) await supabase.realtime.setAuth(data.session.access_token);
    if (dejar) return;
    canal.subscribe((estado) => {
      if (estado === "CHANNEL_ERROR" || estado === "TIMED_OUT" || estado === "CLOSED") alEstado("sin_conexion");
    });
  });
  return () => {
    dejar = true;
    void supabase.removeChannel(canal);
  };
}
