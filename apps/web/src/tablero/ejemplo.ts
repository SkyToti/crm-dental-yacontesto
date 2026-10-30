/**
 * Datos de ejemplo del tablero, FICTICIOS (regla 8): para ver la pantalla sin la base, en la vista de desarrollo
 * (tablero-ejemplo.html). Salen de una cuenta fija a partir del lunes, así que cada semana trae siempre los mismos.
 * Nada de aquí llega al build de la app: solo lo importa ejemplo.tsx.
 */
import { masDias } from "@crm/dominio/agenda";
import type { DatosDelTablero, FilaOcupacion, FilaSemana, Fuente } from "./datos";

/** Un número de 0 a 1 que depende solo del texto (siempre el mismo para la misma semana) */
function azar(texto: string): number {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10_000) / 10_000;
}

const DOCTORES = ["Dra. Elena Ruiz (ficticia)", "Dr. Martín Soto (ficticio)", "Dra. Paula Vega (ficticia)"];
// Centro con dos sillones y Norte con uno, que se llama igual que uno de Centro
const SILLONES = ["Sillón 1", "Sillón 2", "Sillón 1"];

function semana(lunes: string, factor: number): FilaSemana {
  const r = (k: string) => azar(lunes + k);
  const citas = Math.round((38 + 22 * r("c")) * factor);
  const no_llego = Math.round(citas * (0.04 + 0.08 * r("n")));
  const por_whatsapp = Math.round(citas * (0.22 + 0.25 * r("w")));
  const por_doctor = Math.round(citas * 0.05);
  return {
    semana: lunes,
    citas,
    atendidas: citas - no_llego - Math.round(citas * 0.1 * r("a")),
    no_llego,
    canceladas: Math.round(citas * 0.08 * r("x")),
    por_whatsapp,
    por_recepcion: citas - por_whatsapp - por_doctor,
    por_doctor,
    pacientes_nuevos: Math.round((3 + 9 * r("p")) * factor),
  };
}

export const fuenteDeEjemplo: Fuente = async ({ lunes, semanas, sucursal }) => {
  await new Promise((r) => setTimeout(r, 350));
  const factor = sucursal ? 0.55 : 1;
  const filas = Array.from({ length: semanas }, (_, i) => semana(masDias(lunes, 7 * (i - semanas + 1)), factor));
  const ocupacion: FilaOcupacion[] = [
    ...DOCTORES.map((nombre, i) => {
      const disponibles = [2400, 1800, 1200][i]! * factor;
      return {
        tipo: "doctor" as const,
        id: `d${i}`,
        nombre,
        sucursal_id: null,
        minutos_disponibles: disponibles,
        minutos_ocupados: Math.round((disponibles * (0.35 + 0.55 * azar(lunes + nombre))) / 15) * 15,
      };
    }),
    ...SILLONES.map((nombre, i) => ({
      tipo: "sillon" as const,
      id: `s${i}`,
      nombre,
      sucursal_id: i === 2 ? "norte" : "centro",
      minutos_disponibles: null,
      minutos_ocupados: Math.round((1500 * factor * (0.3 + 0.7 * azar(lunes + nombre))) / 15) * 15,
    })),
  ];
  const datos: DatosDelTablero = {
    semanas: filas,
    ocupacion,
    dinero: {
      // como texto, como lo puede mandar PostgREST
      cobrado: `${Math.round(18_000 * factor * (0.6 + 0.8 * azar(lunes + "$")))}.50`,
      cobros: Math.round(14 * factor + 6 * azar(lunes + "#")),
      por_cobrar: "23480.00",
    },
  };
  return datos;
};
