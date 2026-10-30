/**
 * Las filas de las tres funciones del tablero (F2.5), de los tipos generados (@crm/db/tipos). Aparte de datos.ts, sin
 * nada del cliente de Supabase: también las usa la prueba de punta a punta (e2e/tablero.e2e.ts), que corre en Node.
 *
 * El generador no sabe qué columnas de lo que devuelve una función pueden venir nulas, ni los valores de un texto: aquí se
 * corrigen a mano, para que nadie se olvide del nulo (CRM-DENTAL/.pruebas/f2.5-contrato.md).
 */
import type { Database } from "@crm/db/tipos";

type Funciones = Database["public"]["Functions"];
type Fila<F extends keyof Funciones> = Funciones[F]["Returns"] extends (infer R)[] ? R : never;

/**
 * Una semana, de lunes a domingo en la zona de cada sucursal (tablero_semanas): `semana` es su lunes; `citas`, sin las
 * canceladas; `por_*`, de `citas`, por quién la agendó; `pacientes_nuevos`, los que tuvieron su primera cita (no
 * cancelada) de toda la empresa esa semana.
 */
export type FilaSemana = Fila<"tablero_semanas">;

/** Un doctor o un sillón con horario o con citas en el rango (tablero_ocupacion) */
export type FilaOcupacion = Omit<Fila<"tablero_ocupacion">, "tipo" | "sucursal_id" | "minutos_disponibles"> & {
  tipo: "doctor" | "sillon";
  /** la del sillón; del doctor, nula */
  sucursal_id: string | null;
  /** del sillón, nulo: no hay horario de dónde sacarlo */
  minutos_disponibles: number | null;
};

/**
 * Lo cobrado en el rango y lo que falta por cobrar hoy en toda la empresa (tablero_dinero). Es numeric: PostgREST lo
 * manda como número, pero se acepta también el texto, y se cuenta en centavos con centavosDeLaBase.
 */
export type FilaDinero = Omit<Fila<"tablero_dinero">, "cobrado" | "por_cobrar"> & { cobrado: number | string; por_cobrar: number | string };

export interface DatosDelTablero {
  semanas: FilaSemana[];
  ocupacion: FilaOcupacion[];
  dinero: FilaDinero;
}

/** Lo que manda la base de la ocupación, con su `tipo` revisado (un texto en los tipos generados) */
export function filaDeOcupacion(f: Fila<"tablero_ocupacion">): FilaOcupacion {
  if (f.tipo !== "doctor" && f.tipo !== "sillon") throw new Error(`la base mandó una ocupación de tipo «${f.tipo}»`);
  return { ...f, tipo: f.tipo };
}
