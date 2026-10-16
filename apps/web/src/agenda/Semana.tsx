/**
 * La semana (subfase 1.4): dónde está cada doctor cada día, con sus horas y cuántas citas tiene. Es la VistaSemana del
 * prototipo con los horarios de la base: el doctor que rota se ve en una sucursal un día y en otra al siguiente. Cada
 * quien ve los horarios de sus sucursales (la dueña, todos): lo que no ve, no aparece, y la nota lo dice.
 * Desde F2.1, con los días cerrados y abiertos de cada fecha: quien no viene ese día no aparece, y una apertura sí.
 * Tocar un día abre el Día de esa sucursal.
 */
import { diaIsoDe, esViva, horariosDeLaFecha, minutosDe, type Horario, type PorFecha } from "@crm/dominio/agenda";
import { GRIS_CALIDO, fondoDeCarril } from "../ui/color";
import type { Doctor } from "./datos";
import { DIA_CORTO, doctorCorto, hh, minutosEnElDia, type Cita } from "./logica";

interface Props {
  dias: string[];
  hoy: string;
  zona: string;
  doctores: Doctor[];
  horarios: Horario[];
  porFecha: PorFecha;
  sucursales: { id: string; nombre: string }[];
  citas: Cita[];
  telefono: boolean;
  /** el dueño ve todas las sucursales; los demás, las suyas (y la nota lo dice) */
  todas: boolean;
  alElegir: (fecha: string, sucursal: string) => void;
}

interface Celda {
  sucursal: string;
  nombre: string;
  desde: number;
  hasta: number;
  citas: number;
}

export default function Semana({ dias, hoy, zona, doctores, horarios, porFecha, sucursales, citas, telefono, todas, alElegir }: Props) {
  const nombreDe = (id: string) => sucursales.find((s) => s.id === id)?.nombre ?? "Sucursal";
  // los horarios que valen cada fecha en las sucursales que se ven (F2.1)
  const deLaFecha = (dia: string) => sucursales.flatMap((s) => horariosDeLaFecha(horarios, porFecha, s.id, dia));
  // el domingo solo si alguien atiende o hay citas
  const columnas = dias.filter((d) => diaIsoDe(d) !== 7 || deLaFecha(d).length > 0 || citas.some((c) => minutosEnElDia(c, d, zona).desde >= 0 && minutosEnElDia(c, d, zona).desde < 1440));

  const celdasDe = (doctor: string, dia: string): Celda[] => {
    const del = deLaFecha(dia).filter((h) => h.doctor === doctor);
    const porSucursal = new Map<string, Celda>();
    for (const h of del) {
      const a = porSucursal.get(h.sucursal);
      const desde = minutosDe(h.abre);
      const hasta = minutosDe(h.cierra);
      porSucursal.set(h.sucursal, a ? { ...a, desde: Math.min(a.desde, desde), hasta: Math.max(a.hasta, hasta) } : { sucursal: h.sucursal, nombre: nombreDe(h.sucursal), desde, hasta, citas: 0 });
    }
    for (const c of citas) {
      if (c.doctor !== doctor || !esViva(c.estado)) continue;
      const m = minutosEnElDia(c, dia, zona);
      if (m.desde < 0 || m.desde >= 1440) continue;
      const celda = porSucursal.get(c.sucursal) ?? { sucursal: c.sucursal, nombre: nombreDe(c.sucursal), desde: m.desde, hasta: m.hasta, citas: 0 };
      porSucursal.set(c.sucursal, { ...celda, citas: celda.citas + 1 });
    }
    return [...porSucursal.values()].sort((a, b) => a.desde - b.desde);
  };

  const filas = doctores
    .filter((d) => d.activo || citas.some((c) => c.doctor === d.id))
    .map((d) => ({ d, celdas: columnas.map((dia) => celdasDe(d.id, dia)) }))
    .filter((f) => f.celdas.some((c) => c.length > 0));
  const rotan = filas.filter((f) => new Set(f.celdas.flat().map((c) => c.sucursal)).size > 1).length;

  if (filas.length === 0) return <div className="agenda-vacia">Esta semana nadie atiende en tus sucursales.</div>;

  // quien no es dueño ve los horarios de sus sucursales: un día en blanco puede ser que atiende en otra
  const nota = !todas && <p className="agenda-semana-nota">Ves los horarios de tus sucursales: un día en blanco puede ser que atiende en otra.</p>;

  if (telefono) {
    return (
      <div className="agenda-semana">
        {nota}
        <ul className="agenda-semana-lista" aria-label="Dónde está cada doctor">
          {filas.map(({ d, celdas }) => (
            <li key={d.id} className="agenda-semana-fila">
              <span className="agenda-quien-texto">
                <span className="agenda-quien-nombre">{doctorCorto(d.nombre)}</span>
                <span className="agenda-quien-que">{d.especialidad ?? "Doctor"}</span>
              </span>
              <span className="agenda-semana-dias">
                {celdas.map((cs, i) => {
                  const dia = columnas[i]!;
                  return (
                    <button
                      key={dia}
                      type="button"
                      className="agenda-semana-chip"
                      data-libre={cs.length === 0 || undefined}
                      data-hoy={dia === hoy || undefined}
                      disabled={cs.length === 0}
                      onClick={() => cs[0] && alElegir(dia, cs[0].sucursal)}
                      aria-label={`${DIA_CORTO[diaIsoDe(dia) - 1]} ${Number(dia.slice(8))}: ${cs.length ? cs.map((c) => `${c.nombre}, ${hh(c.desde)} a ${hh(c.hasta)}`).join("; ") : "no atiende"}`}
                    >
                      {DIA_CORTO[diaIsoDe(dia) - 1]![0]}
                    </button>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="agenda-semana">
      <div className="agenda-resumen">
        <p className="agenda-cifra">
          <span className="agenda-cifra-valor">{filas.length}</span>
          <span className="agenda-cifra-etiqueta">{filas.length === 1 ? "doctor" : "doctores"}</span>
        </p>
        <p className="agenda-cifra">
          <span className="agenda-cifra-valor">{new Set(filas.flatMap((f) => f.celdas.flat().map((c) => c.sucursal))).size}</span>
          <span className="agenda-cifra-etiqueta">{new Set(filas.flatMap((f) => f.celdas.flat().map((c) => c.sucursal))).size === 1 ? "sucursal" : "sucursales"}</span>
        </p>
        {rotan > 0 && (
          <p className="agenda-cifra">
            <span className="agenda-cifra-valor">{rotan}</span>
            <span className="agenda-cifra-etiqueta">{rotan === 1 ? "rota entre ellas" : "rotan entre ellas"}</span>
          </p>
        )}
      </div>
      <div className="agenda-rejilla" style={{ gridTemplateColumns: `minmax(150px, 210px) repeat(${columnas.length}, minmax(0, 1fr))` }} role="table" aria-label="Dónde está cada doctor esta semana">
        <div role="row" className="agenda-rejilla-fila">
          <span role="columnheader" className="agenda-dia-nombre" />
          {columnas.map((dia) => (
            <span key={dia} role="columnheader" className="agenda-dia-nombre" data-hoy={dia === hoy || undefined}>
              {DIA_CORTO[diaIsoDe(dia) - 1]} {Number(dia.slice(8))}
              {dia === hoy && <span className="agenda-dia-hoy"> · hoy</span>}
            </span>
          ))}
        </div>
        {filas.map(({ d, celdas }, fi) => (
          <div key={d.id} role="row" className="agenda-rejilla-fila">
            <span role="rowheader" className="agenda-quien">
              <span className="agenda-quien-texto">
                <span className="agenda-quien-nombre">{doctorCorto(d.nombre)}</span>
                <span className="agenda-quien-que">{d.especialidad ?? "Doctor"}</span>
              </span>
            </span>
            {celdas.map((cs, i) => {
              const dia = columnas[i]!;
              return (
                <span key={dia} role="cell" className="agenda-celdas">
                  {cs.length === 0 ? (
                    // «no atiende» como texto para quien lee la pantalla: un aria-label en un span sin rol no vale (Lighthouse,
                    // aria-prohibited-attr; 1.7)
                    <span className="agenda-celda" data-libre="" data-hoy={dia === hoy || undefined}>
                      <span className="sr-only">no atiende</span>
                    </span>
                  ) : (
                    cs.map((c) => (
                      <button
                        key={c.sucursal}
                        type="button"
                        className="agenda-celda"
                        data-hoy={dia === hoy || undefined}
                        onClick={() => alElegir(dia, c.sucursal)}
                        aria-label={`${doctorCorto(d.nombre)}, ${DIA_CORTO[diaIsoDe(dia) - 1]} ${Number(dia.slice(8))}: ${c.nombre}, de ${hh(c.desde)} a ${hh(c.hasta)}, ${c.citas} ${c.citas === 1 ? "cita" : "citas"}. Abrir el día`}
                      >
                        <span className="agenda-celda-fondo" style={{ backgroundImage: fondoDeCarril(GRIS_CALIDO, fi + i, 240, 70) }} aria-hidden="true" />
                        <span className="agenda-celda-u">{c.nombre}</span>
                        <span className="agenda-celda-h">
                          <span>
                            {hh(c.desde)}–{hh(c.hasta)}
                          </span>
                          {c.citas > 0 && (
                            <>
                              <span className="agenda-celda-sep"> · </span>
                              <span>
                                {c.citas} {c.citas === 1 ? "cita" : "citas"}
                              </span>
                            </>
                          )}
                        </span>
                      </button>
                    ))
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {nota}
    </div>
  );
}
