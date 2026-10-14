// Función de Vercel: POST /api/acceso, restablecer la contraseña o el código de la app de alguien del equipo (la holgura,
// CRM-H1; el detalle está en servidor/acceso.ts).
import { restablecerAcceso } from "../servidor/acceso";
import { entornoDelProceso } from "../servidor/entorno";
import { fallo } from "../servidor/http";

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      return await restablecerAcceso(request, entornoDelProceso());
    } catch (e) {
      console.error(`acceso: ${(e as Error).message}`);
      return fallo(500, "La función no está bien configurada.");
    }
  },
};
