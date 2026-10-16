// Función de Vercel: POST /api/asistente/v1/clinica, lo que la recepcionista le dice al paciente de la clínica (F2.2): el
// catálogo con su duración y su precio, la semana de la sucursal y sus días distintos. El contrato está en servidor/asistente.ts.
import { funcionDelAsistente } from "../../../servidor/asistente";

export default funcionDelAsistente("clinica");
