/**
 * Lo que la app le pide a la base después de entrar (subfase 1.2). Todo va con el token de quien entró: lo
 * que la base no le deja ver simplemente no llega (las reglas por fila; docs/decisiones/0005). Aquí no se
 * decide ningún permiso.
 */
import type { Database } from "@crm/db/tipos";
import type { Cliente } from "../supabase";
import type { Membresia, Sucursal } from "../sesion/donde";

export type Puesto = Database["public"]["Enums"]["puesto"];
export type EstadoCita = Database["public"]["Enums"]["estado_cita"];

export const NOMBRE_DEL_PUESTO: Record<Puesto, string> = {
  dueno: "Dueño",
  doctor: "Doctor",
  recepcion: "Recepción",
  asistente: "Asistente de WhatsApp",
};

const falla = (que: string) => new Error(`No pude leer ${que}. Revisa tu conexión e intenta de nuevo.`);

/** Las empresas donde trabaja quien entró (su renglón), las sucursales que ve y las suyas */
export async function dondeTrabajo(supabase: Cliente, usuario: string) {
  const [miembros, sucursales, mias] = await Promise.all([
    supabase.from("miembros").select("empresa_id, puesto, nombre, empresas(nombre)").eq("usuario_id", usuario).eq("activo", true),
    supabase.from("sucursales").select("id, empresa_id, nombre, zona_horaria"),
    supabase.from("miembro_sucursales").select("sucursal_id").eq("usuario_id", usuario),
  ]);
  if (miembros.error || sucursales.error || mias.error) throw falla("dónde trabajas");
  const membresias: Membresia[] = miembros.data.map((m) => ({
    empresa_id: m.empresa_id,
    empresa: m.empresas?.nombre ?? "Empresa",
    puesto: m.puesto,
    nombre: m.nombre,
  }));
  return { membresias, sucursales: sucursales.data as Sucursal[], misSucursales: mias.data.map((s) => s.sucursal_id) };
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
