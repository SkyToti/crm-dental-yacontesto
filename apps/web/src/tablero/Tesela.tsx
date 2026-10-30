/**
 * Un mosaico del tablero (F2.5), el del prototipo (mosaico/Tesela.tsx) en gris cálido: las sucursales todavía no tienen
 * su color (DISENO.md §3, regla 3). El degradado de manchas con grano, la cifra grande y ligera con su etiqueta chica,
 * el gráfico de línea fina y la nota de qué cuenta. Sin la ↗ de abrir: el tablero todavía no tiene detalles.
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import Cifra from "../ui/Cifra";
import { fondoDeCarril, GRIS_CALIDO } from "../ui/color";
import { granoURL, useMedida } from "../ui/medida";
import type { Lienzo } from "./graficos";

interface Props {
  id: string;
  /** qué plantilla de manchas lleva (se turnan entre los mosaicos) */
  n: number;
  etiqueta: string;
  cifra: string;
  unidad?: string;
  sub?: ReactNode;
  /** a la derecha de la cifra: el estado del momento */
  estado?: ReactNode;
  /** el gráfico, con el tamaño de su caja y la sonda */
  grafico?: (m: Lienzo) => ReactNode;
  /** debajo del gráfico: su leyenda */
  pie?: ReactNode;
  nota: ReactNode;
  /** la primera vez: la cifra cuenta desde 0 */
  estreno?: boolean;
  children?: ReactNode;
}

export default function Tesela({ id, n, etiqueta, cifra, unidad, sub, estado, grafico, pie, nota, estreno, children }: Props) {
  const [refT, mt] = useMedida<HTMLElement>();
  const [ref, m] = useMedida<HTMLDivElement>();
  const [sonda, setSonda] = useState<Lienzo["sonda"]>(null);
  const sondear = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    const caja = ref.current?.getBoundingClientRect();
    if (!caja) return;
    const x = e.clientX - caja.left;
    const y = e.clientY - caja.top;
    setSonda(x >= -8 && y >= -8 && x <= caja.width + 8 && y <= caja.height + 8 ? { x, y } : null);
  };
  const fondo: CSSProperties = mt.w ? { backgroundImage: fondoDeCarril(GRIS_CALIDO, n, mt.w, mt.h) } : {};
  return (
    <article
      ref={refT}
      className="tab-tesela"
      data-tesela={id}
      style={{ gridArea: id }}
      aria-label={etiqueta}
      onPointerMove={grafico ? sondear : undefined}
      onPointerLeave={() => setSonda(null)}
    >
      <div className="tab-fondo" style={fondo} aria-hidden="true" />
      <div className="tab-grano" style={{ backgroundImage: `url(${granoURL()})` }} aria-hidden="true" />
      <header className="tab-cabeza">
        <div>
          <h2 className="tab-etiqueta">{etiqueta}</h2>
          <p className="tab-cifra">
            <Cifra valor={cifra} desdeCero={estreno} />
            {unidad && <span className="tab-unidad"> {unidad}</span>}
          </p>
          {sub && <p className="tab-sub">{sub}</p>}
        </div>
        {estado && <p className="tab-estado">{estado}</p>}
      </header>
      {grafico && (
        <div className="tab-lienzo" ref={ref}>
          {m.w > 0 && grafico({ w: m.w, h: m.h, sonda })}
        </div>
      )}
      {children}
      {pie && <div className="tab-pie">{pie}</div>}
      <p className="tab-nota">{nota}</p>
    </article>
  );
}
