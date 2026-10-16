/**
 * Lo que «Clínica» le pide a la base (F2.1; docs/decisiones/0014). Todo va con el token del dueño: la base decide (la matriz
 * 0005: el dueño da de alta y cambia lo de su empresa y sus sucursales) y la bitácora anota cada cambio con su nombre. Aquí
 * no se decide ningún permiso. Cada escritura devuelve null si quedó, o por qué no, en palabras para el dueño.
 */
import { instanteLocal } from "@crm/dominio/tiempo";
import { masDias } from "@crm/dominio/agenda";
import type { Cliente } from "../supabase";

export interface SucursalDeLaClinica {
  id: string;
  nombre: string;
  zona_horaria: string;
  domicilio: string | null;
}
export interface DoctorDeLaClinica {
  id: string;
  nombre: string;
  activo: boolean;
}
export interface TurnoDeLaClinica {
  id: string;
  doctor_id: string;
  sucursal_id: string;
  dia: number;
  abre: string;
  cierra: string;
}
export interface CierreDeLaClinica {
  id: string;
  sucursal_id: string;
  doctor_id: string | null;
  desde: string;
  hasta: string;
  motivo: string | null;
}
export interface AperturaDeLaClinica {
  id: string;
  sucursal_id: string;
  doctor_id: string;
  fecha: string;
  abre: string;
  cierra: string;
  motivo: string | null;
}
export interface ServicioDeLaClinica {
  id: string;
  nombre: string;
  duracion_min: number;
  precio: number;
  activo: boolean;
}
export interface SillonDeLaClinica {
  id: string;
  sucursal_id: string;
  nombre: string;
  activo: boolean;
}
export interface LaClinica {
  aviso: string | null;
  sucursales: SucursalDeLaClinica[];
  doctores: DoctorDeLaClinica[];
  horarios: TurnoDeLaClinica[];
  cerrados: CierreDeLaClinica[];
  abiertos: AperturaDeLaClinica[];
  servicios: ServicioDeLaClinica[];
  sillones: SillonDeLaClinica[];
}

/** Todo lo de la clínica que se configura, de una vez */
export async function leerLaClinica(supabase: Cliente, empresa: string): Promise<LaClinica> {
  const [e, sucursales, doctores, horarios, cerrados, abiertos, servicios, sillones] = await Promise.all([
    supabase.from("empresas").select("aviso_de_privacidad").eq("id", empresa).maybeSingle(),
    supabase.from("sucursales").select("id, nombre, zona_horaria, domicilio").eq("empresa_id", empresa).order("creada_en"),
    supabase.from("doctores").select("id, nombre, activo").eq("empresa_id", empresa).order("nombre"),
    supabase.from("horarios_doctor").select("id, doctor_id, sucursal_id, dia, abre, cierra").eq("empresa_id", empresa).order("dia").order("abre"),
    supabase.from("dias_cerrados").select("id, sucursal_id, doctor_id, desde, hasta, motivo").eq("empresa_id", empresa).order("desde"),
    supabase.from("dias_abiertos").select("id, sucursal_id, doctor_id, fecha, abre, cierra, motivo").eq("empresa_id", empresa).order("fecha").order("abre"),
    supabase.from("servicios").select("id, nombre, duracion_min, precio, activo").eq("empresa_id", empresa).order("nombre"),
    supabase.from("sillones").select("id, sucursal_id, nombre, activo").eq("empresa_id", empresa).order("nombre"),
  ]);
  const error = e.error ?? sucursales.error ?? doctores.error ?? horarios.error ?? cerrados.error ?? abiertos.error ?? servicios.error ?? sillones.error;
  if (error) throw new Error("No pude leer la clínica. Revisa tu conexión e intenta de nuevo.");
  return {
    aviso: e.data?.aviso_de_privacidad ?? null,
    sucursales: sucursales.data ?? [],
    doctores: doctores.data ?? [],
    horarios: horarios.data ?? [],
    cerrados: cerrados.data ?? [],
    abiertos: abiertos.data ?? [],
    servicios: servicios.data ?? [],
    sillones: sillones.data ?? [],
  };
}

type Fallo = { code?: string; message: string } | null;

/** Lo que dijo la base, en palabras; null si quedó */
function enPalabras(error: Fallo, que: { repetido?: string; empalme?: string } = {}): string | null {
  if (!error) return null;
  if (error.code === "23505") return que.repetido ?? "Ya hay uno con ese nombre.";
  if (error.code === "23P01") return que.empalme ?? "Se empalma con otro horario.";
  if (error.code === "23514" || error.code === "22007" || error.code === "22008") return "La base no lo aceptó: revisa los datos.";
  if (error.code === "42501") return "Tu puesto no puede cambiar eso.";
  return "No se pudo. Revisa tu conexión e intenta de nuevo.";
}
/** Un cambio a un renglón: si no cambió ninguno, la base no le dejó (o ya no existe) */
const unRenglon = (r: { error: Fallo; data: unknown[] | null }, que?: Parameters<typeof enPalabras>[1]) =>
  enPalabras(r.error, que) ?? ((r.data?.length ?? 0) === 0 ? "La base no te deja cambiarlo (o ya no existe)." : null);

// ── Las sucursales ──────────────────────────────────────────────────────────────────────────────────

const SUCURSAL_REPETIDA = { repetido: "Ya hay una sucursal con ese nombre en tu clínica." };

export async function darDeAltaSucursal(supabase: Cliente, empresa: string, s: { nombre: string; domicilio: string | null; zona_horaria: string }) {
  return enPalabras((await supabase.from("sucursales").insert({ empresa_id: empresa, ...s })).error, SUCURSAL_REPETIDA);
}

/** El nombre y el domicilio; la zona se elige al darla de alta (cambiarla movería a la vista las citas ya agendadas) */
export async function cambiarSucursal(supabase: Cliente, id: string, s: { nombre: string; domicilio: string | null }) {
  return unRenglon(await supabase.from("sucursales").update(s).eq("id", id).select("id"), SUCURSAL_REPETIDA);
}

// ── Los turnos de cada doctor ───────────────────────────────────────────────────────────────────────

const EMPALME_DE_TURNO = { empalme: "Se empalma con otro turno de ese doctor el mismo día (en esta u otra sucursal): un doctor no está en dos lugares." };

/** Un turno para uno o más días de la semana: un renglón de horarios_doctor por día */
export async function agregarTurnos(supabase: Cliente, empresa: string, doctor: string, t: { sucursal: string; dias: number[]; abre: string; cierra: string }) {
  const filas = t.dias.map((dia) => ({ empresa_id: empresa, doctor_id: doctor, sucursal_id: t.sucursal, dia, abre: t.abre, cierra: t.cierra }));
  return enPalabras((await supabase.from("horarios_doctor").insert(filas)).error, EMPALME_DE_TURNO);
}
export async function cambiarTurno(supabase: Cliente, id: string, t: { abre: string; cierra: string }) {
  return unRenglon(await supabase.from("horarios_doctor").update(t).eq("id", id).select("id"), EMPALME_DE_TURNO);
}
export async function quitarTurno(supabase: Cliente, id: string) {
  return unRenglon(await supabase.from("horarios_doctor").delete().eq("id", id).select("id"));
}

// ── Lo de por fecha ─────────────────────────────────────────────────────────────────────────────────

/** Un cierre de uno o varios días, en una o varias sucursales: un renglón por sucursal */
export async function cerrarDias(supabase: Cliente, empresa: string, c: { sucursales: string[]; doctor: string | null; desde: string; hasta: string; motivo: string | null }) {
  const filas = c.sucursales.map((s) => ({ empresa_id: empresa, sucursal_id: s, doctor_id: c.doctor, desde: c.desde, hasta: c.hasta, motivo: c.motivo }));
  return enPalabras((await supabase.from("dias_cerrados").insert(filas)).error);
}
export async function quitarCierre(supabase: Cliente, id: string) {
  return unRenglon(await supabase.from("dias_cerrados").delete().eq("id", id).select("id"));
}
export async function abrirDia(
  supabase: Cliente,
  empresa: string,
  a: { sucursal: string; doctor: string; fecha: string; abre: string; cierra: string; motivo: string | null },
) {
  const fila = { empresa_id: empresa, sucursal_id: a.sucursal, doctor_id: a.doctor, fecha: a.fecha, abre: a.abre, cierra: a.cierra, motivo: a.motivo };
  return enPalabras((await supabase.from("dias_abiertos").insert(fila)).error, { empalme: "Ese doctor ya tiene otra apertura a esa hora ese día (en esta u otra sucursal)." });
}
export async function quitarApertura(supabase: Cliente, id: string) {
  return unRenglon(await supabase.from("dias_abiertos").delete().eq("id", id).select("id"));
}

/**
 * Cuántas citas vivas hay en esos días (en la hora de cada sucursal), para decirlo antes de cerrar: no se cancelan solas.
 * null si no se pudo contar. Se piden por «inicio», como la agenda (CLAUDE.md, invariante 4e).
 */
export async function citasVivasEntre(
  supabase: Cliente,
  sucursales: SucursalDeLaClinica[],
  doctor: string | null,
  desde: string,
  hasta: string,
): Promise<number | null> {
  let total = 0;
  for (const s of sucursales) {
    let consulta = supabase
      .from("citas")
      .select("id", { count: "exact", head: true })
      .eq("sucursal_id", s.id)
      .in("estado", ["agendada", "en_sillon", "atendida"])
      .gte("inicio", instanteLocal(`${desde}T00:00:00`, s.zona_horaria).toISOString())
      .lt("inicio", instanteLocal(`${masDias(hasta, 1)}T00:00:00`, s.zona_horaria).toISOString());
    if (doctor) consulta = consulta.eq("doctor_id", doctor);
    const { count, error } = await consulta;
    if (error || count === null) return null;
    total += count;
  }
  return total;
}

// ── Los servicios y los sillones: nada se borra, se archiva ─────────────────────────────────────────

const SERVICIO_REPETIDO = { repetido: "Ya hay un servicio con ese nombre." };

export async function darDeAltaServicio(supabase: Cliente, empresa: string, s: { nombre: string; duracion_min: number; precio: string }) {
  // el precio va como texto («650.00»): el numeric de la base lo guarda tal cual, sin pasar por un número de JavaScript
  return enPalabras((await supabase.from("servicios").insert({ empresa_id: empresa, ...s, precio: s.precio as unknown as number })).error, SERVICIO_REPETIDO);
}
export async function cambiarServicio(supabase: Cliente, id: string, s: { nombre: string; duracion_min: number; precio: string }) {
  return unRenglon(await supabase.from("servicios").update({ ...s, precio: s.precio as unknown as number }).eq("id", id).select("id"), SERVICIO_REPETIDO);
}
export async function archivarServicio(supabase: Cliente, id: string, activo: boolean) {
  return unRenglon(await supabase.from("servicios").update({ activo }).eq("id", id).select("id"));
}

const SILLON_REPETIDO = { repetido: "Ya hay un sillón con ese nombre en esa sucursal." };

export async function darDeAltaSillon(supabase: Cliente, empresa: string, sucursal: string, nombre: string) {
  return enPalabras((await supabase.from("sillones").insert({ empresa_id: empresa, sucursal_id: sucursal, nombre })).error, SILLON_REPETIDO);
}
export async function cambiarSillon(supabase: Cliente, id: string, nombre: string) {
  return unRenglon(await supabase.from("sillones").update({ nombre }).eq("id", id).select("id"), SILLON_REPETIDO);
}
export async function archivarSillon(supabase: Cliente, id: string, activo: boolean) {
  return unRenglon(await supabase.from("sillones").update({ activo }).eq("id", id).select("id"));
}

// ── El aviso de privacidad ──────────────────────────────────────────────────────────────────────────

/** El dueño lo cambia, sin quitarlo (la base no lo deja vacío: la clínica lo necesita para recabar datos) */
export async function cambiarAviso(supabase: Cliente, empresa: string, enlace: string) {
  return unRenglon(await supabase.from("empresas").update({ aviso_de_privacidad: enlace }).eq("id", empresa).select("id"));
}
