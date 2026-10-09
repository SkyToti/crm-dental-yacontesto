/**
 * El service worker de la app instalable (subfase 1.7; vite.config.ts). Lo registra al abrir y, cuando hay una versión
 * nueva de la app, lo dice abajo con «Actualizar»: la versión nueva no entra sola, para que nadie pierda un formulario
 * a medias por una recarga. Mientras, la versión de antes sigue completa (sus pantallas siguen en la caché).
 */
import { useRegisterSW } from "virtual:pwa-register/react";

export default function VersionNueva() {
  const {
    needRefresh: [hayNueva, setHayNueva],
    updateServiceWorker,
  } = useRegisterSW();
  if (!hayNueva) return null;
  return (
    <div className="aviso-version" role="status">
      <span>Hay una versión nueva del CRM.</span>
      <button type="button" className="boton" onClick={() => void updateServiceWorker(true)}>
        Actualizar
      </button>
      <button type="button" className="boton-texto aviso-version-luego" onClick={() => setHayNueva(false)}>
        Luego
      </button>
    </div>
  );
}
