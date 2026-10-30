/**
 * Los gráficos del tablero (F2.5), con el lenguaje de los del prototipo (graficos/graficos.tsx): trazo de 1 px dibujado
 * en píxeles del mosaico, una línea base, el punto del inicio y el punto lima en la semana elegida. Al pasar el ratón,
 * la sonda dice el valor de la semana más cercana. Las semanas van de la más vieja (izquierda) a la elegida (derecha).
 */
import type { ReactNode } from "react";
import { semanaCorta } from "./logica";

const LIMA = "#dff41c";
const f1 = (n: number) => n.toFixed(1);

export interface Lienzo {
  w: number;
  h: number;
  /** dónde está el ratón sobre el gráfico (px del gráfico) */
  sonda: { x: number; y: number } | null;
}

function Rotulo({ x, y, children, ancla = "middle", fuerte }: { x: number; y: number; children: ReactNode; ancla?: "start" | "middle" | "end"; fuerte?: boolean }) {
  return (
    <text className="tab-rotulo" x={f1(x)} y={f1(y)} textAnchor={ancla} data-fuerte={fuerte || undefined}>
      {children}
    </text>
  );
}

function PuntoLima({ x, y, r = 4 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={f1(x)} cy={f1(y)} r={r * 2.6} fill={LIMA} opacity={0.22} />
      <circle cx={f1(x)} cy={f1(y)} r={r} fill={LIMA} />
    </g>
  );
}

/** La sonda del prototipo: una línea punteada, un anillo y una etiqueta blanca sobre el punto más cercano en x */
function Sonda({ sonda, candidatos, w, h }: { sonda: Lienzo["sonda"]; candidatos: { x: number; y: number; texto: string }[]; w: number; h: number }) {
  if (!sonda || !candidatos.length) return null;
  const mejor = candidatos.reduce((a, c) => (Math.abs(c.x - sonda.x) < Math.abs(a.x - sonda.x) ? c : a));
  const tw = mejor.texto.length * 6.6 + 20;
  const lx = Math.max(0, Math.min(w - tw, mejor.x - tw / 2));
  const ly = mejor.y - 38 >= -6 ? mejor.y - 38 : mejor.y + 14;
  return (
    <g pointerEvents="none">
      <line x1={f1(mejor.x)} x2={f1(mejor.x)} y1="0" y2={f1(h)} stroke="currentColor" strokeOpacity={0.4} strokeDasharray="2 3" />
      <circle cx={f1(mejor.x)} cy={f1(mejor.y)} r={6} fill="none" stroke="currentColor" strokeWidth={1.2} />
      <g transform={`translate(${f1(lx)} ${f1(ly)})`}>
        <rect width={f1(tw)} height="24" rx="7" className="tab-sonda-fondo" />
        <text x={f1(tw / 2)} y="16" textAnchor="middle" className="tab-sonda-texto">
          {mejor.texto}
        </text>
      </g>
    </g>
  );
}

/** La escala de las semanas: dónde cae cada una en x y cada valor en y */
function escala(w: number, h: number, n: number, max: number) {
  const x0 = 10;
  const x1 = w - 10;
  const arriba = 12;
  const base = h - 24;
  return {
    x0,
    x1,
    base,
    x: (i: number) => (n <= 1 ? x1 : x0 + ((x1 - x0) * i) / (n - 1)),
    y: (v: number) => base - ((base - arriba) * v) / Math.max(max, 1),
  };
}

/** Las semanas de los extremos, abajo: la más vieja a la izquierda y la elegida a la derecha */
function Extremos({ semanas, x0, x1, h }: { semanas: string[]; x0: number; x1: number; h: number }) {
  if (!semanas.length) return null;
  return (
    <>
      {semanas.length > 1 && (
        <Rotulo x={x0} y={h - 4} ancla="start">
          {semanaCorta(semanas[0]!)}
        </Rotulo>
      )}
      <Rotulo x={x1} y={h - 4} ancla="end" fuerte>
        {semanaCorta(semanas.at(-1)!)}
      </Rotulo>
    </>
  );
}

export interface Serie {
  valores: number[];
  /** la segunda serie va punteada y más tenue */
  tenue?: boolean;
}

/**
 * Líneas por semana: la primera serie llena, la segunda punteada. El punto lima va en la última semana de la primera.
 * `textos(i)` es lo que dice la sonda de la semana i.
 */
export function LineasPorSemana({ w, h, sonda, semanas, series, etiqueta, textos }: Lienzo & { semanas: string[]; series: Serie[]; etiqueta: string; textos: (i: number) => string }) {
  if (w < 40 || h < 40 || !semanas.length) return null;
  const e = escala(w, h, semanas.length, Math.max(...series.flatMap((s) => s.valores)));
  const camino = (v: number[]) => v.map((y, i) => `${i ? "L" : "M"}${f1(e.x(i))} ${f1(e.y(y))}`).join("");
  const primera = series[0]!.valores;
  return (
    <svg className="tab-grafico" width={w} height={h} viewBox={`0 0 ${f1(w)} ${f1(h)}`} role="img" aria-label={etiqueta}>
      <line x1={e.x0} y1={f1(e.base)} x2={e.x1} y2={f1(e.base)} stroke="currentColor" strokeOpacity={0.34} strokeWidth={1} />
      {series.map((s, k) => (
        <path
          key={k}
          d={camino(s.valores)}
          fill="none"
          stroke="currentColor"
          strokeOpacity={s.tenue ? 0.55 : 0.82}
          strokeWidth={1}
          strokeDasharray={s.tenue ? "3 3" : undefined}
          strokeLinejoin="round"
        />
      ))}
      {primera.slice(0, -1).map((v, i) => (
        <circle key={i} cx={f1(e.x(i))} cy={f1(e.y(v))} r={i === 0 ? 3.4 : 1.8} fill="currentColor" />
      ))}
      <PuntoLima x={e.x(primera.length - 1)} y={e.y(primera.at(-1)!)} />
      <Extremos semanas={semanas} x0={e.x0} x1={e.x1} h={h} />
      <Sonda sonda={sonda} w={w} h={h} candidatos={primera.map((v, i) => ({ x: e.x(i), y: e.y(v), texto: textos(i) }))} />
    </svg>
  );
}

/** Una línea vertical por semana, tan alta como su valor, con su punto arriba; la elegida, en lima */
export function TrazosPorSemana({ w, h, sonda, semanas, valores, etiqueta, textos }: Lienzo & { semanas: string[]; valores: number[]; etiqueta: string; textos: (i: number) => string }) {
  if (w < 40 || h < 40 || !semanas.length) return null;
  const e = escala(w, h, semanas.length, Math.max(...valores));
  return (
    <svg className="tab-grafico" width={w} height={h} viewBox={`0 0 ${f1(w)} ${f1(h)}`} role="img" aria-label={etiqueta}>
      <line x1={e.x0} y1={f1(e.base)} x2={e.x1} y2={f1(e.base)} stroke="currentColor" strokeOpacity={0.34} strokeWidth={1} />
      {valores.map((v, i) => {
        const ultimo = i === valores.length - 1;
        return (
          <g key={i}>
            <line x1={f1(e.x(i))} x2={f1(e.x(i))} y1={f1(e.base)} y2={f1(e.y(v))} stroke="currentColor" strokeOpacity={0.78} strokeWidth={1} />
            {ultimo ? <PuntoLima x={e.x(i)} y={e.y(v)} r={3.6} /> : <circle cx={f1(e.x(i))} cy={f1(e.y(v))} r={2.6} fill="currentColor" />}
          </g>
        );
      })}
      <Extremos semanas={semanas} x0={e.x0} x1={e.x1} h={h} />
      <Sonda sonda={sonda} w={w} h={h} candidatos={valores.map((v, i) => ({ x: e.x(i), y: e.y(v), texto: textos(i) }))} />
    </svg>
  );
}
