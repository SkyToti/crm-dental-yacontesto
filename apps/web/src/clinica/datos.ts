/**
 * Lo que la app le pide a la base después de entrar (subfase 1.2). Todo va con el token de quien entró: lo
 * que la base no le deja ver simplemente no llega (las reglas por fila; docs/decisiones/0005). Aquí no se
 * decide ningún permiso.
 */
import type { QueSeRestablece } from "@crm/dominio/accesos";
import type { Database } from "@crm/db/tipos";
import type { Cliente } from "../supabase";
import { sinDondeTrabajar, type Membresia, type Sucursal } from "../sesion/donde";

export type Puesto = Database["public"]["Enums"]["puesto"];
export type EstadoCita = Database["public"]["Enums"]["estado_cita"];

export const NOMBRE_DEL_PUESTO: Record<Puesto, string> = {
  dueno: "Dueño",
  doctor: "Doctor",
  recepcion: "Recepción",
  asistente: "Asistente de WhatsApp",
};

const falla = (que: string) => new Error(`No pude leer ${que}. Revisa tu conexión e intenta de nuevo.`);

/**
 * Las empresas donde trabaja quien entró (su renglón), las sucursales que ve y las suyas. Sus renglones inactivos también
 * llegan (la base le deja ver el suyo): si todos lo están, el dueño lo dio de baja y la pantalla se lo dice (CRM-H1).
 */
export async function dondeTrabajo(supabase: Cliente, usuario: string) {
  const [miembros, sucursales, mias] = await Promise.all([
    supabase.from("miembros").select("empresa_id, puesto, nombre, activo, empresas(nombre, aviso_de_privacidad)").eq("usuario_id", usuario),
    supabase.from("sucursales").select("id, empresa_id, nombre, zona_horaria, domicilio"),
    supabase.from("miembro_sucursales").select("sucursal_id").eq("usuario_id", usuario),
  ]);
  if (miembros.error || sucursales.error || mias.error) throw falla("dónde trabajas");
  const membresias: Membresia[] = miembros.data
    .filter((m) => m.activo)
    .map((m) => ({
      empresa_id: m.empresa_id,
      empresa: m.empresas?.nombre ?? "Empresa",
      puesto: m.puesto,
      nombre: m.nombre,
      aviso: m.empresas?.aviso_de_privacidad ?? null,
    }));
  return {
    membresias,
    sucursales: sucursales.data as Sucursal[],
    misSucursales: mias.data.map((s) => s.sucursal_id),
    sinDonde: sinDondeTrabajar(miembros.data),
  };
}

export interface Persona {
  usuario_id: string;
  nombre: string | null;
  puesto: Puesto;
  activo: boolean;
  sucursales: string[];
  /** su ficha de doctor, si la tiene ligada */
  ficha: string | null;
}

export interface Ficha {
  id: string;
  nombre: string;
  cedula: string | null;
}

/** El equipo de una empresa y las fichas de doctor sin usuario (solo el dueño ve a todo el equipo) */
export async function equipo(supabase: Cliente, empresa: string): Promise<{ personas: Persona[]; fichasLibres: Ficha[] }> {
  const [miembros, asignadas, doctores] = await Promise.all([
    supabase.from("miembros").select("usuario_id, nombre, puesto, activo").eq("empresa_id", empresa).order("creado_en"),
    supabase.from("miembro_sucursales").select("usuario_id, sucursal_id").eq("empresa_id", empresa),
    supabase.from("doctores").select("id, nombre, cedula, usuario_id, activo").eq("empresa_id", empresa).order("nombre"),
  ]);
  if (miembros.error || asignadas.error || doctores.error) throw falla("tu equipo");
  const personas = miembros.data.map((m) => ({
    ...m,
    sucursales: asignadas.data.filter((a) => a.usuario_id === m.usuario_id).map((a) => a.sucursal_id),
    ficha: doctores.data.find((d) => d.usuario_id === m.usuario_id)?.nombre ?? null,
  }));
  const fichasLibres = doctores.data.filter((d) => d.activo && !d.usuario_id).map(({ id, nombre, cedula }) => ({ id, nombre, cedula }));
  return { personas, fichasLibres };
}

export interface LlaveDelAsistente {
  id: string;
  prefijo: string;
  /** la cuenta de asistente que abre */
  usuario_id: string;
  creada_en: string;
  revocada_en: string | null;
  revocada_por: string | null;
}

/** Las llaves de la recepcionista de WhatsApp de la empresa (subfase 1.5): solo el dueño las ve; la más nueva primero */
export async function llavesDelAsistente(supabase: Cliente, empresa: string): Promise<LlaveDelAsistente[]> {
  const { data, error } = await supabase
    .from("llaves_asistente")
    .select("id, prefijo, usuario_id, creada_en, revocada_en, revocada_por")
    .eq("empresa_id", empresa)
    .order("creada_en", { ascending: false });
  if (error) throw falla("las llaves de WhatsApp");
  return data;
}

/**
 * Revoca una llave. La hora y quién los pone la base, que además apaga la cuenta que abre: desde ese instante el bot no
 * ve ni agenda nada (docs/decisiones/0009). null si quedó revocada; si no, por qué.
 */
export async function revocarLlave(supabase: Cliente, id: string): Promise<string | null> {
  const { data, error } = await supabase.from("llaves_asistente").update({ revocada_en: new Date().toISOString() }).eq("id", id).select("id");
  if (error) return error.code === "42501" ? "Esa llave ya estaba revocada." : "No se pudo revocar. Revisa tu conexión e intenta de nuevo.";
  return data.length ? null : "Esa llave no es de tu clínica.";
}

/**
 * Da de baja o reactiva a alguien del equipo (la holgura, CRM-H1): miembros.activo, con el token del dueño. La base decide
 * (solo doctores y recepción, solo de su empresa) y la bitácora lo anota. null si quedó; si no, por qué.
 */
export async function cambiarActivo(supabase: Cliente, empresa: string, usuario: string, activo: boolean): Promise<string | null> {
  const { data, error } = await supabase.from("miembros").update({ activo }).eq("empresa_id", empresa).eq("usuario_id", usuario).select("usuario_id");
  if (error) return "No se pudo. Revisa tu conexión e intenta de nuevo.";
  return data.length ? null : "La base no te deja hacerlo con esa persona.";
}

/**
 * Le restablece a alguien del equipo la contraseña olvidada o el código de la app perdido (la holgura, CRM-H1), por la
 * función de Vercel /api/acceso: primero su renglón con tu token (la base decide y lo anota) y luego Auth. Con la
 * contraseña vuelve la temporal, una sola vez.
 */
export async function restablecerAcceso(
  supabase: Cliente,
  cuerpo: { empresa: string; usuario: string; que: QueSeRestablece },
): Promise<{ contrasena_temporal: string | null } | { error: string }> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch("/api/acceso", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify(cuerpo),
  }).catch(() => null);
  if (!r) return { error: "No se pudo. Revisa tu conexión e intenta de nuevo." };
  const respuesta = (await r.json().catch(() => null)) as { contrasena_temporal?: string; error?: string } | null;
  if (!r.ok) return { error: respuesta?.error ?? "No se pudo. Intenta de nuevo." };
  return { contrasena_temporal: respuesta?.contrasena_temporal ?? null };
}
