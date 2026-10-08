/**
 * El día en el teléfono (subfase 1.4): la lista por hora, como en el prototipo. Cada cita abre su ficha (una hoja
 * desde abajo), con sus acciones; en el teléfono no se arrastra.
 */
import { ESTADO, type Textos } from "./Dia";
import { hh, type Cita } from "./logica";

interface Props {
  grupos: [number, Cita[]][];
  minutos: Map<string, { desde: number; hasta: number }>;
  /** la hora de ahora, si el día es hoy */
  horaAhora: number | null;
  textos: Textos;
  doctor: (c: Cita) => string;
  sillon: (c: Cita) => string;
  choques: Set<string>;
  alAbrir: (c: Cita) => void;
}

export default function ListaDia({ grupos, minutos, horaAhora, textos, doctor, sillon, choques, alAbrir }: Props) {
  if (grupos.length === 0) return <div className="agenda-vacia">Este día no hay citas.</div>;
  return (
    <ol className="agenda-lista">
      {grupos.map(([h, cs]) => (
        <li key={h} className="agenda-lista-hora" data-ahora={horaAhora === h || undefined}>
          <span className="agenda-lista-h">{hh(h * 60)}</span>
          <ul>
            {cs.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="agenda-lista-cita"
                  data-cita={c.id}
                  data-estado={c.estado}
                  data-choque={choques.has(c.id) || undefined}
                  onClick={() => alAbrir(c)}
                >
                  <span className="agenda-lista-quien">
                    {hh(minutos.get(c.id)!.desde)} · {textos.paciente(c)}
                  </span>
                  <span className="agenda-lista-que">
                    {[textos.servicio(c), sillon(c), doctor(c), c.estado !== "agendada" ? ESTADO[c.estado] : null].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
