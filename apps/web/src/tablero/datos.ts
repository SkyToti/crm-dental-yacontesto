/**
 * Lo que el tablero del dueño le pide a la base (F2.5): tres funciones de public que corren con los permisos de quien
 * llama y solo contestan al dueño de esa empresa (cualquier otro puesto, 42501). Las cifras las calcula la base; aquí
 * solo se piden y se traducen sus errores a palabras. Es el único archivo del tablero que habla con la base.
 *
 * Las filas son las del contrato de F2.5 (CRM-DENTAL/.pruebas/f2.5-contrato.md). TODO(F2.5): cuando las funciones
 * estén en packages/db/tipos.ts, estos tipos salen de ahí y `rpc` deja de ir sin tipos.
 */
import type { Cliente } from "../supabase";

/** Una semana, de lunes a domingo en la zona de cada sucursal (tablero_semanas) */
export interface FilaSemana {
  /** el lunes, «2026-10-26» */
  semana: string;
  /** sin las canceladas */
  citas: number;
  atendidas: number;
  /** las inasistencias */
  no_llego: number;
  canceladas: number;
  /** de `citas`, por quién la agendó */
  por_whatsapp: number;
  por_recepcion: number;
  por_doctor: number;
  /** pacientes cuya primera cita (no cancelada) de toda la empresa empieza esa semana */
  pacientes_nuevos: number;
}

/** Un doctor o un sillón con horario o con citas en el rango (tablero_ocupacion) */
export interface FilaOcupacion {
  tipo: "doctor" | "sillon";
  id: string;
  nombre: string;
  /** la del sillón; del doctor, nulo */
  sucursal_id: string | null;
  minutos_ocupados: number;
  /** del sillón, nulo: no hay de dónde sacarlo */
  minutos_disponibles: number | null;
}

/** Lo cobrado en el rango y lo que falta por cobrar hoy en toda la empresa (tablero_dinero): numeric, número o texto */
export interface FilaDinero {
  cobrado: number | string;
  cobros: number;
  por_cobrar: number | string;
}

export interface DatosDelTablero {
  semanas: FilaSemana[];
  ocupacion: FilaOcupacion[];
  dinero: FilaDinero;
}

export interface Pedido {
  empresa: string;
  /** el lunes de la semana elegida: la última fila de las semanas, y el rango de la ocupación y del dinero */
  lunes: string;
  /** el domingo de esa semana */
  domingo: string;
  semanas: number;
  /** nulo: todas las sucursales */
  sucursal: string | null;
}

/** De dónde salen los datos: la base, o los de ejemplo de la vista de desarrollo (ejemplo.ts) */
export type Fuente = (p: Pedido) => Promise<DatosDelTablero>;

/** Un error de la base dicho en palabras; `permiso`: quien llama no es el dueño de esa empresa */
export class ErrorDelTablero extends Error {
  constructor(
    mensaje: string,
    readonly permiso = false,
  ) {
    super(mensaje);
  }
}

type Respuesta = { data: unknown; error: { code?: string; message: string } | null };
type Rpc = (funcion: string, argumentos: Record<string, unknown>) => PromiseLike<Respuesta>;

function revisar(r: Respuesta, que: string): unknown {
  if (!r.error) return r.data;
  if (r.error.code === "42501") throw new ErrorDelTablero("El tablero es solo para el dueño de la clínica.", true);
  throw new ErrorDelTablero(`No pude leer ${que}. Revisa tu conexión e intenta de nuevo.`);
}

export function fuenteDeLaBase(supabase: Cliente): Fuente {
  const rpc = supabase.rpc.bind(supabase) as unknown as Rpc;
  return async ({ empresa, lunes, domingo, semanas, sucursal }) => {
    const rango = { p_empresa: empresa, p_desde: lunes, p_hasta: domingo, p_sucursal: sucursal };
    const [s, o, d] = await Promise.all([
      rpc("tablero_semanas", { p_empresa: empresa, p_lunes: lunes, p_semanas: semanas, p_sucursal: sucursal }),
      rpc("tablero_ocupacion", rango),
      rpc("tablero_dinero", rango),
    ]).catch(() => {
      throw new ErrorDelTablero("No pude leer el tablero. Revisa tu conexión e intenta de nuevo.");
    });
    const filasDinero = revisar(d, "lo cobrado");
    // una función que devuelve una tabla llega como arreglo, aunque traiga una sola fila
    const dinero = (Array.isArray(filasDinero) ? filasDinero[0] : filasDinero) as FilaDinero | undefined;
    return {
      semanas: revisar(s, "las citas de la semana") as FilaSemana[],
      ocupacion: revisar(o, "la ocupación") as FilaOcupacion[],
      dinero: dinero ?? { cobrado: 0, cobros: 0, por_cobrar: 0 },
    };
  };
}
