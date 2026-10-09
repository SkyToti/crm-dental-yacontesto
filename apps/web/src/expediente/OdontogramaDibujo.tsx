/**
 * El dibujo del odontograma (subfase 1.6): el Odontograma.tsx del prototipo con sus colores de clinica.ts, ahora con los
 * temporales. Notación FDI (NOM-013-SSA2-2015, 9.2.2.8): cada pieza con sus cinco caras; mesial mira a la línea media;
 * arriba la cara vestibular queda hacia arriba y abajo, hacia abajo. Conducto, raíz y ápice se dibujan hacia el lado de
 * la raíz; la ausencia y la extracción, con una X; lo de la pieza completa, con un anillo. Rojo = por tratar, azul =
 * realizado; el halo lima, la pieza elegida. Va en una tarjeta clara, como en papel: así se leen el rojo y el azul.
 */
import type { KeyboardEvent } from "react";
import { ABAJO, ARRIBA, NOMBRE_CARA, NOMBRE_ESTADO, NOMBRE_HALLAZGO, nombrePieza, type Cara, type Denticion, type EstadoMarca, type Marca } from "@crm/dominio/odontograma";

/** Un rojo y un azul que un dentista lee como clínicos, dentro de la paleta (clinica.ts del prototipo) */
export const COLOR_CLINICO = { rojo: "#c4412f", azul: "#2f5fb3" } as const;
export const colorDe = (e: EstadoMarca) => (e === "realizado" ? COLOR_CLINICO.azul : COLOR_CLINICO.rojo);

interface Fila {
  piezas: readonly number[];
  arriba: boolean;
}

function filasDe(denticion: Denticion): Fila[] {
  if (denticion === "permanente") return [{ piezas: ARRIBA.permanente, arriba: true }, { piezas: ABAJO.permanente, arriba: false }];
  if (denticion === "temporal") return [{ piezas: ARRIBA.temporal, arriba: true }, { piezas: ABAJO.temporal, arriba: false }];
  return [
    { piezas: ARRIBA.permanente, arriba: true },
    { piezas: ARRIBA.temporal, arriba: true },
    { piezas: ABAJO.temporal, arriba: false },
    { piezas: ABAJO.permanente, arriba: false },
  ];
}

interface Props {
  marcas: readonly Marca[];
  denticion: Denticion;
  elegida: number | null;
  alElegir: (pieza: number) => void;
  /** el ancho de su lugar (se mide afuera: si no, el SVG ensancha a su contenedor y se persiguen) */
  ancho: number;
  etiqueta: string;
}

const f = (n: number) => n.toFixed(1);

/** El segmento de anillo entre dos ángulos (grados, 0 = derecha, en sentido horario) */
function sector(cx: number, cy: number, r1: number, r2: number, a0: number, a1: number) {
  const p = (r: number, a: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(r2, a0);
  const [x1, y1] = p(r2, a1);
  const [x2, y2] = p(r1, a1);
  const [x3, y3] = p(r1, a0);
  return `M${f(x0!)} ${f(y0!)} A${f(r2)} ${f(r2)} 0 0 1 ${f(x1!)} ${f(y1!)} L${f(x2!)} ${f(y2!)} A${f(r1)} ${f(r1)} 0 0 0 ${f(x3!)} ${f(y3!)} Z`;
}

export default function OdontogramaDibujo({ marcas, denticion, elegida, alElegir, ancho: exterior, etiqueta }: Props) {
  const ancho = Math.max(200, exterior - 20);
  // en el teléfono el paso baja hasta 16 px para que quepan las 16 piezas
  const paso = Math.max(16, Math.min(40, (ancho - 16) / 16.6));
  const R = paso * 0.4;
  const banda = paso * 2.6;
  const filas = filasDe(denticion);
  const alto = banda * filas.length;
  const x0 = (ancho - paso * 16 - paso * 0.6) / 2 + paso / 2;
  const porZona = new Map(marcas.map((m) => [`${m.pieza}:${m.cara ?? "*"}`, m]));
  const de = (pieza: number, cara: Cara | null) => porZona.get(`${pieza}:${cara ?? "*"}`);
  const relleno = (m?: Marca) => (m ? colorDe(m.estado) : "transparent");
  const ultimaDeArriba = filas.filter((x) => x.arriba).length;

  const pieza = (n: number, i: number, fila: Fila, k: number) => {
    // los temporales (10 por fila) van al centro, alineados con los permanentes
    const ranura = fila.piezas.length === 16 ? i : i + 3;
    const cx = x0 + ranura * paso + (ranura >= 8 ? paso * 0.6 : 0);
    const cy = k * banda + banda / 2 + (fila.arriba ? paso * 0.25 : -paso * 0.25);
    const izquierda = ranura < 8; // cuadrantes 1, 4, 5 y 8: su mesial mira a la derecha (a la línea media)
    const arribaCara: Cara = fila.arriba ? "vestibular" : "palatina";
    const abajoCara: Cara = fila.arriba ? "palatina" : "vestibular";
    const caras: [Cara, number, number][] = [
      [arribaCara, 225, 315],
      [izquierda ? "mesial" : "distal", -45, 45],
      [abajoCara, 45, 135],
      [izquierda ? "distal" : "mesial", 135, 225],
    ];
    const propias = marcas.filter((m) => m.pieza === n);
    const completa = de(n, null);
    const ausente = completa && (completa.hallazgo === "ausente" || completa.hallazgo === "extraccion") ? completa : undefined;
    const raizY = fila.arriba ? -1 : 1;
    const conducto = de(n, "conducto");
    const raiz = de(n, "raiz");
    const apice = de(n, "periapical");
    const cervical = de(n, "cervical");
    const lineaRaiz = conducto ?? raiz ?? apice;
    const esElegida = elegida === n;
    const resumen = propias.length
      ? propias.map((m) => `${m.cara ? NOMBRE_CARA[m.cara] : "pieza completa"}: ${NOMBRE_HALLAZGO[m.hallazgo]}, ${NOMBRE_ESTADO[m.estado]}`).join("; ")
      : "sin marcas";
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        alElegir(n);
      }
    };
    return (
      <g
        key={n}
        className="odo-pieza"
        data-pieza={n}
        data-elegida={esElegida || undefined}
        data-marcada={propias.length > 0 || undefined}
        role="button"
        tabIndex={0}
        aria-pressed={esElegida}
        aria-label={`Pieza ${n}, ${nombrePieza(n)}: ${resumen}`}
        onClick={() => alElegir(n)}
        onKeyDown={tecla}
      >
        {esElegida && <circle cx={f(cx)} cy={f(cy)} r={f(R + paso * 0.18)} className="odo-halo" />}
        <circle cx={f(cx)} cy={f(cy)} r={f(paso * 0.5)} fill="transparent" />
        {lineaRaiz && !ausente && (
          <g>
            <line
              x1={f(cx)}
              y1={f(cy + raizY * R * 0.2)}
              x2={f(cx)}
              y2={f(cy + raizY * (R + paso * 0.34))}
              stroke={colorDe(lineaRaiz.estado)}
              strokeWidth={2}
            />
            {apice && <circle cx={f(cx)} cy={f(cy + raizY * (R + paso * 0.42))} r={f(paso * 0.1)} fill={relleno(apice)} stroke={colorDe(apice.estado)} strokeWidth={1} />}
          </g>
        )}
        {caras.map(([s, a0, a1]) => (
          <path key={s} d={sector(cx, cy, R * 0.42, R, a0, a1)} fill={relleno(de(n, s))} className="odo-cara" data-cara={s} />
        ))}
        <circle cx={f(cx)} cy={f(cy)} r={f(R * 0.42)} fill={relleno(de(n, "oclusal"))} className="odo-cara" data-cara="oclusal" />
        {cervical && <path d={sector(cx, cy, R + 1.5, R + 3.5, fila.arriba ? 200 : 20, fila.arriba ? 340 : 160)} fill={relleno(cervical)} stroke="none" />}
        {completa && !ausente && <circle cx={f(cx)} cy={f(cy)} r={f(R + 2.5)} fill="none" stroke={colorDe(completa.estado)} strokeWidth={1.8} />}
        {ausente && (
          <g stroke={colorDe(ausente.estado)} strokeWidth={1.8} strokeLinecap="round">
            <line x1={f(cx - R)} y1={f(cy - R)} x2={f(cx + R)} y2={f(cy + R)} />
            <line x1={f(cx + R)} y1={f(cy - R)} x2={f(cx - R)} y2={f(cy + R)} />
          </g>
        )}
        <text x={f(cx)} y={f(fila.arriba ? cy - R - paso * 0.52 : cy + R + paso * 0.8)} textAnchor="middle" className="odo-numero">
          {n}
        </text>
      </g>
    );
  };

  return (
    <div className="odontograma">
      <svg width={ancho} height={alto} viewBox={`0 0 ${f(ancho)} ${f(alto)}`} role="group" aria-label={etiqueta}>
        <line x1={f(ancho / 2)} y1={f(paso * 0.3)} x2={f(ancho / 2)} y2={f(alto - paso * 0.3)} className="odo-eje" />
        <line x1={f(x0 - paso * 0.5)} y1={f(ultimaDeArriba * banda)} x2={f(ancho - x0 + paso * 0.5)} y2={f(ultimaDeArriba * banda)} className="odo-eje" />
        {filas.map((fila, k) => fila.piezas.map((n, i) => pieza(n, i, fila, k)))}
      </svg>
      <ul className="odo-leyenda" aria-label="Qué significa cada color">
        <li>
          <span className="odo-muestra" style={{ background: COLOR_CLINICO.rojo }} /> por tratar
        </li>
        <li>
          <span className="odo-muestra" style={{ background: COLOR_CLINICO.azul }} /> realizado
        </li>
        <li>
          <span className="odo-muestra odo-muestra-anillo" /> la pieza completa
        </li>
        <li>
          <span className="odo-muestra odo-muestra-lima" /> la pieza elegida
        </li>
      </ul>
    </div>
  );
}
