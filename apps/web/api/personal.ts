// Función de Vercel: POST /api/personal, el alta de personal (el detalle está en servidor/alta.ts).
// Vercel toma la firma web estándar (export default { fetch }) en proyectos que no son Next.js.
import { darDeAlta } from "../servidor/alta";
import { entornoDelProceso } from "../servidor/entorno";
import { fallo } from "../servidor/http";

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      return await darDeAlta(request, entornoDelProceso());
    } catch (e) {
      console.error(`personal: ${(e as Error).message}`);
      return fallo(500, "La función no está bien configurada.");
    }
  },
};
