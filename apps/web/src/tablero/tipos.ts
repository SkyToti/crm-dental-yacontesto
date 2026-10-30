/**
 * Las filas de las tres funciones del tablero (F2.5), como las define el contrato de F2.5
 * (CRM-DENTAL/.pruebas/f2.5-contrato.md). Aparte de datos.ts, sin nada del cliente de Supabase: también las usa la
 * prueba de punta a punta (e2e/tablero.e2e.ts), que corre en Node. TODO(F2.5): cuando las funciones estén en
 * packages/db/tipos.ts, salen de ahí.
 */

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
