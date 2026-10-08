import { useEffect, useRef, useState } from "react";
import { restanteSinUso, SEGUNDOS_DE_AVISO } from "@crm/dominio/accesos";
import { leerUltimoUso, marcarUso } from "./uso";

const EVENTOS = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

/**
 * Cierra la sesión tras MINUTOS_SIN_USO sin que nadie toque la pantalla, el teclado o el ratón. Devuelve los
 * segundos que faltan cuando ya está por cerrarse (para el aviso) o null. Cuenta con el reloj de pared, no con
 * temporizadores: si la computadora se suspendió o la pestaña estuvo oculta, al volver se revisa en el acto.
 * Varias pestañas comparten el último uso (localStorage): usar una mantiene viva la otra.
 */
export function useSinUso(activo: boolean, alVencer: () => void): number | null {
  const [aviso, setAviso] = useState<number | null>(null);
  const vencer = useRef(alVencer);
  vencer.current = alVencer;

  useEffect(() => {
    if (!activo) {
      setAviso(null);
      return;
    }
    let ultimo = leerUltimoUso() ?? Date.now();
    const marcar = () => {
      const ahora = Date.now();
      if (ahora - ultimo < 1000) return; // basta con anotarlo una vez por segundo
      ultimo = ahora;
      marcarUso(ahora);
    };
    let cerrado = false;
    const revisar = () => {
      if (cerrado) return;
      ultimo = Math.max(ultimo, leerUltimoUso() ?? 0);
      const restante = restanteSinUso(ultimo, Date.now());
      if (restante === 0) {
        cerrado = true;
        setAviso(null);
        vencer.current();
        return;
      }
      setAviso(restante <= SEGUNDOS_DE_AVISO * 1000 ? Math.ceil(restante / 1000) : null);
    };
    for (const e of EVENTOS) window.addEventListener(e, marcar, { passive: true, capture: true });
    document.addEventListener("visibilitychange", revisar);
    const intervalo = window.setInterval(revisar, 1000);
    revisar();
    return () => {
      for (const e of EVENTOS) window.removeEventListener(e, marcar, { capture: true });
      document.removeEventListener("visibilitychange", revisar);
      window.clearInterval(intervalo);
    };
  }, [activo]);

  return aviso;
}
