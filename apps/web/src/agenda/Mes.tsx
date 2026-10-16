/**
 * El mes de una sucursal (subfase 1.4): cuánto se llena cada día (una línea por sillón) y cuántas citas tiene. Un día
 * en que no atiende nadie (o cerrado por fecha, F2.1) dice «cerrado». Es la VistaMes del prototipo con las citas y los horarios de la base; los
 * minutos que cuentan son los que atiende alguien ese día (la unión de los horarios). Tocar un día abre su Día.
 */
import { bloquesDeLaFecha, cierreDe, esViva, ocupacion, type Horario, type PorFecha } from "@crm/dominio/agenda";
import { DIA_CORTO, citasPorDia, diaLargo, diasDelMes, type Cita } from "./logica";

interface Props {
  fecha: string;
  hoy: string;
  zona: string;
  sucursal: string;
  sillones: { id: string; nombre: string }[];
  horarios: Horario[];
  porFecha: PorFecha;
  citas: Cita[];
  alElegir: (fecha: string) => void;
}

export default function Mes({ fecha, hoy, zona, sucursal, sillones, horarios, porFecha, citas, alElegir }: Props) {
  // cada cita se convierte a la hora de la sucursal una vez, no una por día (1.7: eran 400 ms por pintada en el iPhone)
  const porDia = citasPorDia(
    citas.filter((c) => c.sucursal === sucursal),
    zona,
  );
  const celdas = diasDelMes(fecha).map((d) => {
    const delDia = porDia.get(d.fecha) ?? [];
    const bloques = bloquesDeLaFecha(horarios, porFecha, sucursal, d.fecha);
    const vivas = delDia.filter(({ c }) => esViva(c.estado));
    const lineas = ocupacion(
      vivas.map(({ c, m }) => ({ sillon: c.sillon, desde: m.desde, hasta: m.hasta, estado: c.estado })),
      sillones.map((s) => s.id),
      bloques,
    );
    const motivo = cierreDe(porFecha, sucursal, d.fecha)?.motivo ?? null;
    return { ...d, citas: vivas.length, cerrado: bloques.length === 0 && vivas.length === 0, motivo, lineas };
  });
  const delMes = celdas.filter((c) => !c.fuera);
  const total = delMes.reduce((n, c) => n + c.citas, 0);
  const lleno = Math.max(1, ...delMes.map((c) => c.citas));
  const semanas = celdas.length / 7;

  return (
    <div className="agenda-mes">
      <div className="agenda-resumen">
        <p className="agenda-cifra">
          <span className="agenda-cifra-valor">{total.toLocaleString("es-MX")}</span>
          <span className="agenda-cifra-etiqueta">citas en el mes</span>
        </p>
        <p className="agenda-cifra">
          <span className="agenda-cifra-valor">{delMes.filter((c) => !c.cerrado).length}</span>
          <span className="agenda-cifra-etiqueta">días con consulta</span>
        </p>
      </div>
      <div className="agenda-mes-rejilla" style={{ gridTemplateRows: `auto repeat(${semanas}, minmax(0, 1fr))` }}>
        {DIA_CORTO.map((d) => (
          <p key={d} className="agenda-mes-dia" aria-hidden="true">
            {d}
          </p>
        ))}
        {celdas.map((c) => {
          const promedio = c.lineas.length ? c.lineas.reduce((a, o) => a + o, 0) / c.lineas.length : 0;
          const fuerza = 0.45 + 0.55 * (c.citas / lleno);
          return (
            <button
              key={c.fecha}
              type="button"
              className="agenda-mes-celda"
              data-fecha={c.fecha}
              data-fuera={c.fuera || undefined}
              data-cerrado={c.cerrado || undefined}
              data-hoy={c.fecha === hoy || undefined}
              data-pasado={c.fecha < hoy || undefined}
              disabled={c.fuera}
              onClick={() => alElegir(c.fecha)}
              aria-label={`${diaLargo(c.fecha, hoy)}: ${c.cerrado ? `cerrado${c.motivo ? ` (${c.motivo})` : ""}` : `${c.citas} ${c.citas === 1 ? "cita" : "citas"}`}`}
              title={c.cerrado && c.motivo ? `Cerrado: ${c.motivo}` : undefined}
            >
              <span className="agenda-mes-num">{c.num}</span>
              {!c.fuera && c.citas > 0 && (
                <>
                  <span className="agenda-mes-citas">
                    {c.citas}
                    <span className="agenda-mes-citas-p"> {c.citas === 1 ? "cita" : "citas"}</span>
                  </span>
                  <span className="agenda-mes-lineas" aria-hidden="true" style={{ opacity: fuerza }}>
                    {c.lineas.map((o, i) => (
                      <span key={i} className="agenda-mes-linea">
                        <span style={{ width: `${Math.round(o * 100)}%` }} />
                      </span>
                    ))}
                  </span>
                  <span className="agenda-mes-linea agenda-mes-media" aria-hidden="true" style={{ opacity: fuerza }}>
                    <span style={{ width: `${Math.round(promedio * 100)}%` }} />
                  </span>
                </>
              )}
              {!c.fuera && c.cerrado && <span className="agenda-mes-citas">cerrado</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
