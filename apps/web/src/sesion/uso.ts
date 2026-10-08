/**
 * El último uso de la pantalla, para cerrar la sesión sola tras unos minutos sin uso (subfase 1.2). Supabase
 * solo caduca sesiones por inactividad en el plan Pro (REVISION-STACK [22]), así que lo hace la app.
 *
 * Se guarda en localStorage y no en memoria: si alguien recarga o vuelve a abrir la pestaña después de un
 * rato, la sesión que quedó guardada ya no sirve. Sin registro, se cuenta como vencida.
 */
import { restanteSinUso } from "@crm/dominio/accesos";
import { almacenLocal } from "./recientes";

const CLAVE = "crm.ultimo-uso";

export function leerUltimoUso(): number | null {
  try {
    const n = Number(almacenLocal()?.getItem(CLAVE));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function marcarUso(cuando = Date.now()): void {
  try {
    almacenLocal()?.setItem(CLAVE, String(cuando));
  } catch {
    // sin almacén, cuenta solo el reloj de esta pestaña (useSinUso)
  }
}

/** ¿La sesión guardada ya se debía haber cerrado? */
export function sesionVencida(ahora = Date.now()): boolean {
  const ultimo = leerUltimoUso();
  return ultimo === null || restanteSinUso(ultimo, ahora) === 0;
}
