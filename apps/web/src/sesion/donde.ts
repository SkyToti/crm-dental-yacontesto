/**
 * Dónde trabaja hoy quien entró: la empresa y la sucursal activas (subfase 1.2). Las opciones salen de lo que
 * la base le deja ver: su renglón en cada empresa, las sucursales de esas empresas y sus propias sucursales.
 * El dueño elige entre todas las de su empresa; los demás, solo entre las suyas (docs/decisiones/0005).
 * Elegir no da permisos: es solo qué agenda se muestra. Los permisos ya los decidió la base.
 */
import type { Database } from "@crm/db/tipos";

type Puesto = Database["public"]["Enums"]["puesto"];

export interface Membresia {
  empresa_id: string;
  empresa: string;
  puesto: Puesto;
  nombre: string | null;
  /** el enlace al aviso de privacidad de la clínica (F2.0), para el alta de un paciente; sin él, no se muestra nada */
  aviso?: string | null;
}

export interface Sucursal {
  id: string;
  empresa_id: string;
  nombre: string;
  zona_horaria: string;
  /** desde F2.1, lo pone el dueño en «Clínica»; el consentimiento lo propone como su lugar */
  domicilio?: string | null;
}

export interface Opcion {
  empresa_id: string;
  empresa: string;
  puesto: Puesto;
  nombre: string | null;
  aviso?: string | null;
  sucursales: Sucursal[];
}

export interface Donde {
  opcion: Opcion;
  sucursal: Sucursal;
}

export function opcionesDe(membresias: Membresia[], sucursales: Sucursal[], misSucursales: string[]): Opcion[] {
  return membresias
    .map((m) => ({
      ...m,
      sucursales: sucursales
        .filter((s) => s.empresa_id === m.empresa_id && (m.puesto === "dueno" || misSucursales.includes(s.id)))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }))
    .filter((o) => o.sucursales.length > 0)
    .sort((a, b) => a.empresa.localeCompare(b.empresa, "es"));
}

/** Si hay una sola opción, esa; si eligió antes una que sigue valiendo, esa; si no, hay que preguntar (null) */
export function elegirDonde(opciones: Opcion[], recordada: { empresa: string; sucursal: string } | null): Donde | null {
  const unica = opciones.length === 1 && opciones[0]!.sucursales.length === 1 ? opciones[0]! : null;
  if (unica) return { opcion: unica, sucursal: unica.sucursales[0]! };
  const opcion = opciones.find((o) => o.empresa_id === recordada?.empresa);
  const sucursal = opcion?.sucursales.find((s) => s.id === recordada?.sucursal);
  return opcion && sucursal ? { opcion, sucursal } : null;
}

/**
 * Por qué alguien no tiene dónde trabajar (la holgura, CRM-H1): si el dueño lo dio de baja, la base le deja ver solo sus
 * propios renglones, inactivos, y nada más; si no, es que todavía no tiene sucursal asignada.
 */
export function sinDondeTrabajar(renglones: { activo: boolean }[]): "baja" | "sin_sucursal" {
  return renglones.length > 0 && renglones.every((r) => !r.activo) ? "baja" : "sin_sucursal";
}
