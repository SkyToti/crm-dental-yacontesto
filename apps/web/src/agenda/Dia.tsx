/**
 * El día de una sucursal (subfase 1.4): los sillones por hora, con sus citas. Es la VistaDia del prototipo
 * (agenda/Agenda.tsx) con los datos de la base:
 *   - lo que no atiende nadie (o el doctor del filtro) va apagado y no se puede agendar ahí;
 *   - una cita se arrastra con la sombra de dónde caería, y la sombra se pone en ámbar si chocaría, antes de soltar;
 *   - al soltar decide la base (mover_cita): la pantalla solo avisa antes.
 * Las horas son las de la sucursal, aunque la computadora esté en otra zona.
 */
import { useRef, useState, type PointerEvent as EventoPuntero } from "react";
import { m as motion } from "motion/react";
import type { Bloque } from "@crm/dominio/agenda";
import { CRECER } from "../motor/movimiento";
import { GRIS_CALIDO, fondoDeCarril } from "../ui/color";
import { granoURL, useMedida } from "../ui/medida";
import { conGuiones, destinoDelArrastre, escalaDelDia, hh, iniciales, limitar, tamDelBloque, tapadaPorAhora, type Carril, type Cita } from "./logica";

export const ESTADO: Record<Cita["estado"], string> = {
  agendada: "Agendada",
  en_sillon: "En el sillón",
  atendida: "Atendida",
  no_llego: "No llegó",
  cancelada: "Cancelada",
};

export interface Textos {
  paciente: (c: Cita) => string;
  pacienteCorto: (c: Cita) => string;
  servicio: (c: Cita) => string | null;
}

/** Lo que dice la sombra al arrastrar: dónde caería y, si chocaría o se saldría del horario, con qué */
export interface Previa {
  texto: string;
  choca: boolean;
  fuera: boolean;
}

interface Props {
  carriles: Carril[];
  citas: Cita[];
  /** los minutos de cada cita en el día que se ve */
  minutos: Map<string, { desde: number; hasta: number }>;
  bloques: Bloque[];
  tramo: { desde: number; hasta: number };
  /** el minuto de ahora si el día es hoy; null si es otro día */
  ahora: number | null;
  /** el día ya pasó: todo va como pasado */
  pasado: boolean;
  filtro: string | null;
  textos: Textos;
  choques: Set<string>;
  abierta: string | null;
  pendientes: Set<string>;
  moviendo: { id: string; desde: number; carril: number } | null;
  prever: (c: Cita, desde: number, carril: number) => Previa;
  alAbrir: (c: Cita) => void;
  alMover: (c: Cita, desde: number, carril: number) => void;
  alHueco: (carril: number, desde: number) => void;
  /** sin internet (1.7): se ve, pero no se arrastra ni se agenda en un hueco */
  soloLectura?: boolean;
}

const IZQ = 96;
const SEP = 10;
const ARRIBA = 30;

export default function Dia(p: Props) {
  const [ref, m] = useMedida<HTMLDivElement>();
  const n = p.carriles.length;
  // a la derecha, lo que mide media etiqueta de hora: la última («18:00») no se corta en la orilla
  const e = escalaDelDia(p.tramo, m.w, IZQ, 22);
  // los carriles llenan el alto; si no caben, el lienzo se desplaza (nunca menos de 96 px por carril)
  const alto = n ? limitar((m.h - ARRIBA) / n - SEP, 96, 260) : 0;
  const pasoCarril = alto + SEP;
  const horas = Array.from({ length: (p.tramo.hasta - p.tramo.desde) / 60 + 1 }, (_, i) => p.tramo.desde + i * 60);
  // lo abierto: los horarios del doctor del filtro, o de todos
  const abiertos = p.filtro ? p.bloques.filter((b) => b.doctor === p.filtro) : p.bloques;
  const cerrados = tramosCerrados(abiertos, p.tramo);

  // arrastrar: el bloque sigue al puntero con una transformación; al soltar decide la base
  const arrastre = useRef<{ c: Cita; x0: number; y0: number; desde: number; dura: number; carril: number; movio: boolean; el: HTMLElement } | null>(null);
  // el clic que llega justo después de soltar no abre la ficha
  const suprimirHasta = useRef(0);
  const [previa, setPrevia] = useState<(Previa & { id: string; desde: number; carril: number; dura: number }) | null>(null);
  const previaRef = useRef(previa);
  previaRef.current = previa;

  const carrilDe = (c: Cita) => Math.max(0, p.carriles.findIndex((k) => k.id === c.sillon));
  const destino = (a: NonNullable<typeof arrastre.current>, ev: { clientX: number; clientY: number }) =>
    destinoDelArrastre({ desde: a.desde, dura: a.dura, carril: a.carril }, ev.clientX - a.x0, ev.clientY - a.y0, e.pxPorMin, pasoCarril, n, p.tramo);

  const soltarArrastre = (a: NonNullable<typeof arrastre.current>) => {
    a.el.style.translate = "";
    delete a.el.dataset.arrastrando;
    setPrevia(null);
  };

  // la línea de ahora, si cae en lo que se ve; su pastilla tapa la etiqueta de la hora vecina, que entonces no se pinta
  const ahoraSeVe = p.ahora !== null && p.ahora >= p.tramo.desde && p.ahora <= p.tramo.hasta;
  const xAhora = ahoraSeVe && p.ahora !== null ? e.x(p.ahora) : null;

  return (
    <div className="agenda-lienzo" ref={ref} data-filtro={p.filtro ?? undefined} data-solo-lectura={p.soloLectura || undefined}>
      {m.w > 0 && (
        <div className="agenda-lienzo-adentro" style={{ height: ARRIBA + n * pasoCarril }}>
          <div className="agenda-horas" aria-hidden="true">
            {horas.map((h) => (
              <span key={h} className="agenda-hora" style={{ left: e.x(h) }} data-tapada={tapadaPorAhora(e.x(h), xAhora) || undefined}>
                {hh(h)}
              </span>
            ))}
          </div>
          {p.carriles.map((k, i) => {
            const enCarril = p.citas.filter((c) => (p.moviendo?.id === c.id ? p.moviendo.carril : carrilDe(c)) === i);
            const nombre = k.nombre.match(/^(.*\S)\s+(\d+)$/);
            return (
              <section
                key={k.id ?? "sin"}
                className="agenda-carril"
                data-carril={k.id ?? "sin"}
                style={{ top: ARRIBA + i * pasoCarril, height: alto }}
                aria-label={k.nombre}
                onClick={(ev) => {
                  if (p.soloLectura || (ev.target as HTMLElement).closest(".agenda-cita")) return;
                  const r = ev.currentTarget.getBoundingClientRect();
                  const minuto = Math.floor(e.minDe(ev.clientX - r.left) / 15) * 15;
                  p.alHueco(i, limitar(minuto, p.tramo.desde, p.tramo.hasta - 15));
                }}
              >
                <div className="agenda-carril-fondo" style={{ backgroundImage: fondoDeCarril(GRIS_CALIDO, i, m.w, alto) }} aria-hidden="true" />
                <div className="agenda-carril-grano" style={{ backgroundImage: `url(${granoURL()})` }} aria-hidden="true" />
                {cerrados.map(([a, b]) => (
                  <div key={a} className="agenda-cerrado" style={{ left: e.x(a), width: e.x(b) - e.x(a) }} aria-hidden="true" />
                ))}
                {(p.pasado || p.ahora !== null) && (
                  <div
                    className="agenda-pasado"
                    style={{ width: p.pasado ? m.w : Math.max(0, Math.min(m.w, e.x(limitar(p.ahora ?? 0, p.tramo.desde, p.tramo.hasta)))) }}
                    aria-hidden="true"
                  />
                )}
                <p className="agenda-sillon">
                  {nombre ? (
                    <>
                      {nombre[1]} <span className="agenda-sillon-n">{nombre[2]}</span>
                    </>
                  ) : (
                    k.nombre
                  )}
                </p>
                {enCarril.map((c) => {
                  const min = p.minutos.get(c.id)!;
                  const desde = p.moviendo?.id === c.id ? p.moviendo.desde : min.desde;
                  const dura = min.hasta - min.desde;
                  return (
                    <BloqueCita
                      key={c.id}
                      c={c}
                      textos={p.textos}
                      desde={desde}
                      x={e.x(desde)}
                      w={e.x(desde + dura) - e.x(desde)}
                      abierta={p.abierta === c.id}
                      choque={p.choques.has(c.id)}
                      moviendo={p.moviendo?.id === c.id}
                      pendiente={p.pendientes.has(c.id)}
                      atenuada={!!p.filtro && c.doctor !== p.filtro}
                      onPointerDown={(ev) => {
                        if (ev.button !== 0 || p.moviendo || p.soloLectura) return;
                        arrastre.current = { c, x0: ev.clientX, y0: ev.clientY, desde: min.desde, dura, carril: i, movio: false, el: ev.currentTarget };
                        try {
                          ev.currentTarget.setPointerCapture(ev.pointerId);
                        } catch {
                          // un puntero sintético no siempre se deja capturar: no pasa nada
                        }
                      }}
                      onPointerMove={(ev) => {
                        const a = arrastre.current;
                        if (!a) return;
                        const dx = ev.clientX - a.x0;
                        const dy = ev.clientY - a.y0;
                        if (!a.movio && Math.hypot(dx, dy) < 5) return;
                        a.movio = true;
                        a.el.dataset.arrastrando = "1";
                        a.el.style.translate = `${dx}px ${dy}px`;
                        const d = destino(a, ev);
                        const pv = previaRef.current;
                        if (!pv || pv.desde !== d.desde || pv.carril !== d.carril) setPrevia({ id: c.id, ...d, dura: a.dura, ...p.prever(c, d.desde, d.carril) });
                      }}
                      onPointerUp={(ev) => {
                        const a = arrastre.current;
                        arrastre.current = null;
                        if (!a) return;
                        soltarArrastre(a);
                        if (!a.movio) return;
                        suprimirHasta.current = performance.now() + 300;
                        const d = destino(a, ev);
                        if (d.desde !== a.desde || d.carril !== a.carril) p.alMover(c, d.desde, d.carril);
                      }}
                      onPointerCancel={() => {
                        const a = arrastre.current;
                        arrastre.current = null;
                        if (a) soltarArrastre(a);
                      }}
                      alAbrir={() => {
                        if (performance.now() < suprimirHasta.current) return;
                        p.alAbrir(c);
                      }}
                    />
                  );
                })}
              </section>
            );
          })}
          {previa && (
            <div
              className="agenda-previa"
              data-choca={previa.choca || undefined}
              data-fuera={previa.fuera || undefined}
              style={{
                left: e.x(previa.desde) + 1.5,
                width: Math.max(8, e.x(previa.desde + previa.dura) - e.x(previa.desde) - 3),
                top: ARRIBA + previa.carril * pasoCarril + 40,
                height: alto - 50,
              }}
              role="status"
            >
              <span className="agenda-previa-texto">{previa.texto}</span>
            </div>
          )}
          {ahoraSeVe && p.ahora !== null && (
            <div className="agenda-ahora" style={{ left: e.x(p.ahora), height: ARRIBA + n * pasoCarril }} aria-hidden="true">
              {tramosDeAhora(p, n, alto, pasoCarril, carrilDe).map(([a, b]) => (
                <span key={a} className="agenda-ahora-tramo" style={{ top: a, height: Math.max(0, b - a) }} />
              ))}
              <span className="agenda-ahora-hora">{hh(p.ahora)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * La línea de «ahora» va en tramos: se interrumpe sobre la cita en curso, que ya lo dice con su contorno lima (en el
 * prototipo la línea le tachaba la hora: 1.2:1 sobre el blanco de «12:45», medido).
 */
function tramosDeAhora(p: Props, n: number, alto: number, paso: number, carrilDe: (c: Cita) => number): [number, number][] {
  const total = ARRIBA + n * paso;
  const ahora = p.ahora ?? -1;
  const cortes = Array.from({ length: n }, (_, i) => i).flatMap((i) =>
    p.citas.some((c) => carrilDe(c) === i && p.minutos.get(c.id)!.desde <= ahora && ahora < p.minutos.get(c.id)!.hasta)
      ? [[ARRIBA + i * paso + 36, ARRIBA + i * paso + alto - 6] as [number, number]]
      : [],
  );
  const tramos: [number, number][] = [];
  let y = 0;
  for (const [a, b] of cortes) {
    tramos.push([y, a]);
    y = b;
  }
  tramos.push([y, total]);
  return tramos;
}

/** Lo que no atiende nadie dentro del tramo: los huecos entre los horarios */
function tramosCerrados(bloques: Bloque[], tramo: { desde: number; hasta: number }): [number, number][] {
  const orden = [...bloques].sort((a, b) => a.abre - b.abre);
  const cerrados: [number, number][] = [];
  let desde = tramo.desde;
  for (const b of orden) {
    if (b.abre > desde) cerrados.push([desde, Math.min(b.abre, tramo.hasta)]);
    desde = Math.max(desde, b.cierra);
  }
  if (desde < tramo.hasta) cerrados.push([desde, tramo.hasta]);
  return cerrados.filter(([a, b]) => b > a);
}

interface PropsBloque {
  c: Cita;
  textos: Textos;
  desde: number;
  x: number;
  w: number;
  abierta: boolean;
  choque: boolean;
  moviendo: boolean;
  pendiente: boolean;
  atenuada: boolean;
  alAbrir: () => void;
  onPointerDown: (e: EventoPuntero<HTMLButtonElement>) => void;
  onPointerMove: (e: EventoPuntero<HTMLButtonElement>) => void;
  onPointerUp: (e: EventoPuntero<HTMLButtonElement>) => void;
  onPointerCancel: () => void;
}

/**
 * Una cita en su carril: la hora, el paciente y el servicio, según lo que quepa (logica.ts, tamDelBloque; nunca en
 * vertical). El bloque es alto aunque sea angosto: el angosto lleva la hora (en dos renglones si no cabe) y las iniciales
 * del paciente, y el punto de WhatsApp. Donde algo no cabe, en la PC el ratón encima lo dice completo.
 */
function BloqueCita({ c, textos, desde, x, w, abierta, choque, moviendo, pendiente, atenuada, alAbrir, ...puntero }: PropsBloque) {
  const { tam, partida, estrecha, minima } = tamDelBloque(w);
  const [horas, minutos] = hh(desde).split(":");
  const servicio = textos.servicio(c);
  const dura = Math.round((c.fin.getTime() - c.inicio.getTime()) / 60_000);
  return (
    <motion.button
      layoutId={`cita-${c.id}`}
      transition={{ layout: moviendo ? { duration: 0 } : CRECER }}
      type="button"
      className="agenda-cita"
      data-cita={c.id}
      data-inicio={hh(desde)}
      data-estado={c.estado}
      data-origen={c.origen}
      data-confirmacion={c.confirmacion?.respuesta}
      data-tam={tam}
      data-estrecha={estrecha || undefined}
      data-minima={minima || undefined}
      data-abierta={abierta || undefined}
      data-choque={choque || undefined}
      data-moviendo={moviendo || undefined}
      data-pendiente={pendiente || undefined}
      data-atenuada={atenuada || undefined}
      onClick={alAbrir}
      onPointerDown={puntero.onPointerDown}
      onPointerMove={puntero.onPointerMove}
      onPointerUp={puntero.onPointerUp}
      onPointerCancel={puntero.onPointerCancel}
      style={{ left: x + 1.5, width: Math.max(8, w - 3) }}
      aria-label={`${hh(desde)}, ${textos.paciente(c)}${servicio ? `, ${servicio}` : ""}, ${ESTADO[c.estado].toLowerCase()}${c.origen === "whatsapp" ? ", agendada por WhatsApp" : ""}${c.confirmacion ? (c.confirmacion.respuesta === "confirmada" ? ", confirmada" : ", avisó que no puede venir") : ""}${choque ? ", choca con otra cita" : ""}. Arrástrala, o ábrela para cambiarla`}
      title={tam === "ancha" ? undefined : `${hh(desde)}–${hh(desde + dura)} · ${textos.paciente(c)}${servicio ? ` · ${servicio}` : ""}`}
    >
      {!minima && (
        <span className="agenda-cita-hora" data-partida={partida || undefined}>
          {horas}
          <span className="agenda-cita-min">:{minutos}</span>
        </span>
      )}
      {tam === "angosta" && !minima && <span className="agenda-cita-iniciales">{iniciales(textos.paciente(c)).slice(0, estrecha ? 1 : 2)}</span>}
      {tam !== "angosta" && <span className="agenda-cita-quien">{tam === "media" ? conGuiones(textos.pacienteCorto(c)) : textos.paciente(c)}</span>}
      {tam === "ancha" && servicio && <span className="agenda-cita-que">{servicio}</span>}
      {tam === "media" && servicio && <span className="agenda-cita-que">{servicio.split(" ")[0]}</span>}
      {c.estado === "en_sillon" && <span className="agenda-cita-ahora" aria-hidden="true" />}
      {c.origen === "whatsapp" && <span className="agenda-cita-whatsapp" aria-hidden="true" />}
      {c.confirmacion && !minima && (
        <span className="agenda-cita-confirmada" aria-hidden="true">
          {c.confirmacion.respuesta === "confirmada" ? "✓" : "✕"}
        </span>
      )}
    </motion.button>
  );
}
