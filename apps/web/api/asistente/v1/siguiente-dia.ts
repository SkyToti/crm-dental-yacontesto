// Función de Vercel: POST /api/asistente/v1/siguiente-dia, el primer día con horario después de una fecha.
// El contrato y lo que hace cada operación están en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("siguiente-dia");
