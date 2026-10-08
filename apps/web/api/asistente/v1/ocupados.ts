// Función de Vercel: POST /api/asistente/v1/ocupados, lo abierto de la sucursal un día y lo libre de cada doctor.
// El contrato y lo que hace cada operación están en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("ocupados");
