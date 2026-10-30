/**
 * Lo que el tablero del dueño le pide a la base (F2.5): tres funciones de public que corren con los permisos de quien
 * llama y solo contestan al dueño de esa empresa (cualquier otro puesto, 42501). Las cifras las calcula la base; aquí
 * solo se piden y se traducen sus errores a palabras. Es el único archivo del tablero que habla con la base.
 *
 * Las filas, en tipos.ts (de los tipos generados, con los nulos que el generador no ve).
 */
import type { Cliente } from "../supabase";
import { filaDeOcupacion, type DatosDelTablero, type FilaDinero, type FilaOcupacion, type FilaSemana } from "./tipos";

export type { DatosDelTablero, FilaDinero, FilaOcupacion, FilaSemana };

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

/** Cuánto se espera al tablero antes de darlo por perdido: si el Wi-Fi se cae sin que la petición falle, se colgaría */
export const LIMITE_MS = 15_000;

/** La lectura, o un error con «Intentar otra vez» si no llega a tiempo (la revisión de fe) */
export function conLimite<T>(promesa: Promise<T>, ms = LIMITE_MS): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, falla) => {
    reloj = setTimeout(() => falla(new ErrorDelTablero("El tablero tardó demasiado en llegar. Revisa tu conexión e intenta de nuevo.")), ms);
  });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
}

type FallaDeLaBase = { code?: string; message: string } | null;

function revisar<T>(r: { data: T | null; error: FallaDeLaBase }, que: string): T {
  if (r.error?.code === "42501") throw new ErrorDelTablero("El tablero es solo para el dueño de la clínica.", true);
  if (r.error || r.data === null) throw new ErrorDelTablero(`No pude leer ${que}. Revisa tu conexión e intenta de nuevo.`);
  return r.data;
}

export function fuenteDeLaBase(supabase: Cliente): Fuente {
  return async ({ empresa, lunes, domingo, semanas, sucursal }) => {
    // «Todas las sucursales» no manda la sucursal: la función toma su nulo de fábrica
    const donde = sucursal ? { p_sucursal: sucursal } : {};
    const rango = { p_empresa: empresa, p_desde: lunes, p_hasta: domingo, ...donde };
    const [s, o, d] = await Promise.all([
      supabase.rpc("tablero_semanas", { p_empresa: empresa, p_lunes: lunes, p_semanas: semanas, ...donde }),
      supabase.rpc("tablero_ocupacion", rango),
      supabase.rpc("tablero_dinero", rango),
    ]).catch(() => {
      throw new ErrorDelTablero("No pude leer el tablero. Revisa tu conexión e intenta de nuevo.");
    });
    // una función que devuelve una tabla llega como arreglo, aunque traiga una sola fila
    const dinero: FilaDinero | undefined = revisar(d, "lo cobrado")[0];
    return {
      semanas: revisar(s, "las citas de la semana"),
      ocupacion: revisar(o, "la ocupación").map(filaDeOcupacion),
      dinero: dinero ?? { cobrado: 0, cobros: 0, por_cobrar: 0 },
    };
  };
}
