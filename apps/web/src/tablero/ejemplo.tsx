/**
 * La vista de desarrollo del tablero (F2.5): la pantalla tal cual, con los datos FICTICIOS de ejemplo.ts y una clínica
 * de ejemplo de dos sucursales, sin la base ni la sesión. Se abre en `vite dev` en /tablero-ejemplo.html; el build no la
 * compila (solo index.html), así que nada de aquí llega a la app.
 */
import { createRoot } from "react-dom/client";
import { LazyMotion, MotionConfig } from "motion/react";
import "../estilos/base.css";
import "../estilos/pantalla.css";
import "../estilos/inicio.css";
import "../estilos/agenda.css";
import "../estilos/bitacora.css";
import "../estilos/acceso.css";
import "../estilos/tablero.css";
import "../estilos/elegir.css";
import type { Opcion } from "../sesion/donde";
import { fuenteDeEjemplo } from "./ejemplo";
import Tablero from "./Tablero";

const opcion: Opcion = {
  empresa_id: "empresa-de-ejemplo",
  empresa: "Clínica Dental Ejemplo (ficticia)",
  puesto: "dueno",
  nombre: "Dueña de ejemplo (ficticia)",
  sucursales: [
    { id: "centro", empresa_id: "empresa-de-ejemplo", nombre: "Centro", zona_horaria: "America/Mexico_City" },
    { id: "norte", empresa_id: "empresa-de-ejemplo", nombre: "Norte", zona_horaria: "America/Mexico_City" },
  ],
};

createRoot(document.getElementById("raiz")!).render(
  <LazyMotion features={() => import("../motor/funciones").then((r) => r.default)} strict>
    <MotionConfig reducedMotion="user">
      <Tablero
        opcion={opcion}
        fuente={fuenteDeEjemplo}
        procedencia="Datos FICTICIOS de ejemplo, sin la base (vista de desarrollo)"
        alCerrar={() => location.reload()}
      />
    </MotionConfig>
  </LazyMotion>,
);
