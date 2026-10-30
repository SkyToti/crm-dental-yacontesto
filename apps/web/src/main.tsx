import { createRoot } from "react-dom/client";
import "./estilos/base.css";
import "./estilos/pantalla.css";
import "./estilos/inicio.css";
import "./estilos/acceso.css";
import "./estilos/clinica.css";
import "./estilos/pacientes.css";
import "./estilos/agenda.css";
import "./estilos/expediente.css";
import "./estilos/bitacora.css";
import "./estilos/configuracion.css";
import "./estilos/cobros.css";
import "./estilos/tablero.css";
import "./estilos/elegir.css";
import App from "./App";

createRoot(document.getElementById("raiz")!).render(<App />);
