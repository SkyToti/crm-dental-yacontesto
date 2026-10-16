// Función de Vercel: POST /api/asistente/v1/recordatorio, aparta el recordatorio de una cita antes de mandarlo, o lo suelta si
// Meta dijo que no (F2.3). El contrato está en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("recordatorio");
