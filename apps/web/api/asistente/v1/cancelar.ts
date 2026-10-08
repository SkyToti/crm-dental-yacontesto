// Función de Vercel: POST /api/asistente/v1/cancelar, cancela una cita de ese teléfono.
// El contrato y lo que hace cada operación están en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("cancelar");
