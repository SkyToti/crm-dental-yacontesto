/**
 * La cuenta de un paciente y la caja en palabras (F2.4), sin React y sin la base: lo prueba cobros.test.ts. Los montos
 * van en centavos (@crm/dominio/dinero); los totales de verdad los suma la base.
 */
import { centavosDe, descuentoPorPorcentaje, pesos, sumar, type Metodo } from "@crm/dominio/dinero";
import type { Database } from "@crm/db/tipos";

// el tipo, de los tipos de la base y no de ./datos: así la prueba de punta a punta usa estas palabras sin cargar el cliente de Vite
type EstadoPresupuesto = Database["public"]["Enums"]["estado_presupuesto"];

export const ESTADO_DEL_PRESUPUESTO: Record<EstadoPresupuesto, string> = {
  propuesto: "Propuesto",
  aceptado: "Aceptado",
  cancelado: "Cancelado",
};

/** «Debe $400.00», «Tiene $150.00 a favor» o «Al corriente», con su tono para el color */
export function saldoEnPalabras(saldo: number): { texto: string; tono: "debe" | "a_favor" | "al_corriente" } {
  if (saldo > 0) return { texto: `Debe ${pesos(saldo)}`, tono: "debe" };
  if (saldo < 0) return { texto: `Tiene ${pesos(-saldo)} a favor`, tono: "a_favor" };
  return { texto: "Al corriente", tono: "al_corriente" };
}

/** Lo contado contra lo cobrado en efectivo: «Cuadra», «Faltan $0.30», «Sobran $50.00» */
export function diferenciaEnPalabras(diferencia: number): string {
  if (diferencia === 0) return "Cuadra";
  return diferencia < 0 ? `Faltan ${pesos(-diferencia)}` : `Sobran ${pesos(diferencia)}`;
}

const FRASE: Record<Metodo, string> = { efectivo: "en efectivo", tarjeta: "con tarjeta", transferencia: "por transferencia" };
export const metodoEnFrase = (m: Metodo) => FRASE[m];

/**
 * Los presupuestos que se confunden en la cuenta y en «A qué presupuesto se abona»: el mismo día y el mismo total. A
 * esos se les pone la hora; si no, recepción no sabría a cuál abona (lo vio una captura de F2.4: dos de $1,365.00 del
 * 16 oct). `dia` es la fecha en la zona de la sucursal.
 */
export function seConfunden<T extends { id: string; total: number }>(lista: readonly T[], dia: (p: T) => string): Set<string> {
  const porClave = new Map<string, string[]>();
  for (const p of lista) {
    const clave = `${dia(p)} ${p.total}`;
    porClave.set(clave, [...(porClave.get(clave) ?? []), p.id]);
  }
  return new Set([...porClave.values()].filter((ids) => ids.length > 1).flat());
}

/**
 * El descuento como lo escribe quien arma el presupuesto, en centavos: en pesos («150», «$1,000.50») o en porcentaje del
 * precio («10%», «33.3 %»). Vacío es cero; lo que no se entiende (o pasa del 100 %) es null.
 */
export function descuentoEscrito(texto: string, precio: number): number | null {
  const t = texto.trim();
  if (!t) return 0;
  const porcentaje = t.match(/^(\d+(?:\.\d+)?)\s*%$/);
  if (porcentaje) return descuentoPorPorcentaje(precio, Number(porcentaje[1]));
  return centavosDe(t);
}

/**
 * Lo que suma un presupuesto mientras se arma, para enseñarlo antes de guardar: el precio del catálogo (centavos) menos el
 * descuento de cada partida. Lo que no se entiende no suma; al guardar, la revisión lo marca y la base suma de verdad.
 */
export function totalDelArmado(
  partidas: readonly { servicio: string; descuento: string }[],
  catalogo: ReadonlyMap<string, number>,
): { subtotal: number; descuento: number; total: number } {
  const elegidas = partidas.filter((p) => catalogo.has(p.servicio));
  const subtotal = sumar(elegidas.map((p) => catalogo.get(p.servicio)!));
  const descuento = sumar(
    elegidas.map((p) => {
      const precio = catalogo.get(p.servicio)!;
      return Math.min(descuentoEscrito(p.descuento, precio) ?? 0, precio);
    }),
  );
  return { subtotal, descuento, total: subtotal - descuento };
}
