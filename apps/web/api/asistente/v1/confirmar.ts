// Función de Vercel: POST /api/asistente/v1/confirmar, el «sí» o el «no puedo» del paciente a su cita (F2.3). El contrato
// está en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("confirmar");
