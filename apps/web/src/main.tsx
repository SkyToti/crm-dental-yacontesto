import { createRoot } from "react-dom/client";
import "./estilos/base.css";
import "./estilos/pantalla.css";
import "./estilos/inicio.css";
import App from "./App";

createRoot(document.getElementById("raiz")!).render(<App />);
