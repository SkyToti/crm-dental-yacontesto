// Función de Vercel: POST /api/asistente/v1/por-recordar, las citas de mañana para el recordatorio (F2.3): el teléfono y el
// primer nombre de quien tiene cita mañana en la sucursal (docs/decisiones/0016). El contrato está en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("por-recordar");
