// Función de Vercel: POST /api/asistente/v1/crear, agenda una cita (y da de alta el pre-registro si hace falta).
// El contrato y lo que hace cada operación están en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("crear");
