import { useEffect, useState } from "react";

/**
 * ¿Hay internet? Lo que dice el navegador, y se actualiza al irse y al volver (subfase 1.7). «Sí» no garantiza que la
 * base conteste (para eso están los errores y el «En vivo» de la agenda), pero «no» es seguro: sin internet no se edita.
 */
export function useEnLinea(): boolean {
  const [enLinea, setEnLinea] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  useEffect(() => {
    const si = () => setEnLinea(true);
    const no = () => setEnLinea(false);
    window.addEventListener("online", si);
    window.addEventListener("offline", no);
    setEnLinea(navigator.onLine);
    return () => {
      window.removeEventListener("online", si);
      window.removeEventListener("offline", no);
    };
  }, []);
  return enLinea;
}
