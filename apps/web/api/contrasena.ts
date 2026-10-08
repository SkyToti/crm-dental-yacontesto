// Función de Vercel: POST /api/contrasena, cambiar la contraseña temporal (el detalle está en servidor/contrasena.ts).
import { cambiarContrasena } from "../servidor/contrasena";
import { entornoDelProceso } from "../servidor/entorno";
import { fallo } from "../servidor/http";

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      return await cambiarContrasena(request, entornoDelProceso());
    } catch (e) {
      console.error(`contrasena: ${(e as Error).message}`);
      return fallo(500, "La función no está bien configurada.");
    }
  },
};
