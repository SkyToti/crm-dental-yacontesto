/**
 * El odontograma del expediente (NOM-013-SSA2-2015, 9.2.2.8 y 9.2.2.9; subfase 1.6). Arriba, la dentición (permanente,
 * mixta o temporal; empieza por la edad) y «Cómo estaba el…», con los días que tuvieron cambios: el más viejo es el
 * odontograma inicial. Al tocar una pieza se ve lo que tiene y, si es hoy y quien mira tiene ficha de doctor, se anota.
 * Cada anotación es un evento que no cambia; «Deshacer» y «Quitar» agregan otro.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CARAS,
  denticionPorEdad,
  diasConCambios,
  estadoEn,
  eventoContrario,
  HALLAZGOS,
  NOMBRE_CARA,
  NOMBRE_ESTADO,
  NOMBRE_HALLAZGO,
  nombrePieza,
  ZONA_SUGERIDA,
  type Cara,
  type Denticion,
  type EstadoMarca,
  type EventoOdontograma,
  type Hallazgo,
  type MarcaNueva,
} from "@crm/dominio/odontograma";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { marcarUso } from "../sesion/uso";
import { useMedida } from "../ui/medida";
import { anotar, leerOdontograma } from "./datos";
import type { ContextoExpediente } from "./Expediente";
import { diaSinHora, fechaHora, nombreDeDoctor } from "./logica";
import OdontogramaDibujo from "./OdontogramaDibujo";

const DENTICIONES: [Denticion, string][] = [
  ["permanente", "Permanente"],
  ["mixta", "Mixta"],
  ["temporal", "Temporal"],
];

export default function PanelOdontograma({ ctx }: { ctx: ContextoExpediente }) {
  const zona = ctx.sucursal.zona_horaria;
  const [eventos, setEventos] = useState<EventoOdontograma[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [denticion, setDenticion] = useState<Denticion>(() => denticionPorEdad(ctx.edad));
  /** null = hoy; si no, el día (AAAA-MM-DD, en la hora de la sucursal) que se está viendo */
  const [dia, setDia] = useState<string | null>(null);
  const [elegida, setElegida] = useState<number | null>(null);
  const [medida, m] = useMedida<HTMLDivElement>();

  useEffect(() => {
    leerOdontograma(ctx.supabase, ctx.paciente.id)
      .then(setEventos)
      .catch((e: Error) => setError(e.message));
  }, [ctx.supabase, ctx.paciente.id]);

  const hasta = dia ? new Date(instanteLocal(`${dia}T23:59:59`, zona).getTime() + 999) : undefined;
  const marcas = useMemo(() => (eventos ? estadoEn(eventos, hasta) : []), [eventos, hasta?.getTime()]);
  const dias = useMemo(() => (eventos ? diasConCambios(eventos, zona) : []), [eventos, zona]);
  const hoy = fechaLocalYMD(new Date(), zona);
  const puedoAnotar = !!ctx.miFicha && dia === null;

  // los eventos de ahora, para que «Deshacer» calcule el contrario con lo último (no con lo de cuando se anotó)
  const ultimos = useRef<EventoOdontograma[]>([]);
  ultimos.current = eventos ?? [];

  /** Anota, agrega lo anotado a la lista y avisa con su «Deshacer» (el evento contrario) */
  const anotarYAvisar = useCallback(
    async (nuevas: MarcaNueva[], texto: string) => {
      marcarUso();
      // lo anotado lleva la ficha de quien anota (la función no la regresa: es la de quien llama)
      const conQuien = (eventos: EventoOdontograma[]) => eventos.map((e) => ({ ...e, doctor_id: ctx.miFicha ?? "", autor_id: ctx.usuario }));
      const guardados = conQuien(await anotar(ctx.supabase, ctx.paciente.id, ctx.sucursal.id, nuevas));
      setEventos((e) => [...(e ?? []), ...guardados]);
      ctx.avisar({
        texto,
        deshacer: () => {
          const contrarios = guardados
            .slice()
            .reverse()
            .map((g) => eventoContrario(ultimos.current, g))
            .filter((x): x is NonNullable<typeof x> => x !== null);
          if (!contrarios.length) return;
          void anotar(ctx.supabase, ctx.paciente.id, ctx.sucursal.id, contrarios)
            .then((otros) => {
              setEventos((e) => [...(e ?? []), ...conQuien(otros)]);
              ctx.avisar({ texto: "Se deshizo: la pieza quedó como estaba (los dos cambios quedan en la historia)." });
            })
            .catch((err: Error) => ctx.avisar({ texto: `No se pudo deshacer: ${err.message}` }));
        },
      });
    },
    [ctx],
  );

  const propias = elegida === null ? [] : marcas.filter((x) => x.pieza === elegida);
  const historia = eventos ? [...eventos].sort((a, b) => b.orden - a.orden).slice(0, 40) : [];

  return (
    <div className="exp-odonto">
      <div className="exp-odonto-cabeza">
        <div className="agenda-vistas" role="tablist" aria-label="Dentición">
          {DENTICIONES.map(([id, nombre]) => (
            <button key={id} type="button" role="tab" aria-selected={denticion === id} className="agenda-vista" onClick={() => setDenticion(id)}>
              {nombre}
            </button>
          ))}
        </div>
        <label className="exp-cuando">
          <span className="campo-etiqueta">Cómo estaba el</span>
          <select className="campo-entrada" value={dia ?? ""} onChange={(e) => setDia(e.target.value || null)} disabled={!eventos}>
            <option value="">Hoy</option>
            {dias
              .filter((d) => d !== hoy)
              .map((d) => (
                <option key={d} value={d}>
                  {diaSinHora(d)}
                  {d === dias[dias.length - 1] ? " · el inicial" : ""}
                </option>
              ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      <div className="exp-odonto-cuerpo">
        <div ref={medida} className="odo-medida" aria-busy={!eventos && !error}>
          {eventos && m.w > 0 && (
            <OdontogramaDibujo
              marcas={marcas}
              denticion={denticion}
              elegida={elegida}
              alElegir={setElegida}
              ancho={m.w}
              etiqueta={dia ? `Odontograma de ${ctx.paciente.nombre} como estaba el ${diaSinHora(dia)}` : `Odontograma de ${ctx.paciente.nombre}`}
            />
          )}
        </div>

        <section className="exp-pieza" aria-label={elegida ? `Pieza ${elegida}` : "Ninguna pieza elegida"}>
          {elegida === null ? (
            <p className="exp-pista">
              {dia ? `Así estaba el ${diaSinHora(dia)}. ` : ""}Toca una pieza para ver lo que tiene{puedoAnotar ? " y anotar" : ""}.
            </p>
          ) : (
            <>
              <h3 className="exp-pieza-titulo">
                <span className="exp-pieza-n">{elegida}</span> {nombrePieza(elegida)}
              </h3>
              {propias.length === 0 ? (
                <p className="exp-pista">Sin marcas{dia ? ` el ${diaSinHora(dia)}` : ""}.</p>
              ) : (
                <ul className="exp-marcas">
                  {propias.map((x) => (
                    <li key={`${x.pieza}:${x.cara ?? "*"}`} className="exp-marca" data-estado={x.estado}>
                      <span className="exp-marca-que">
                        {x.cara ? NOMBRE_CARA[x.cara] : "Pieza completa"}: {NOMBRE_HALLAZGO[x.hallazgo]}, {NOMBRE_ESTADO[x.estado]}
                      </span>
                      <span className="exp-marca-meta">
                        desde el {fechaHora(x.desde, zona)} · {nombreDeDoctor(ctx.doctores, x.doctor_id)}
                      </span>
                      {puedoAnotar && (
                        <button
                          type="button"
                          className="boton-texto"
                          onClick={() =>
                            void anotarYAvisar(
                              [{ pieza: x.pieza, cara: x.cara, hallazgo: x.hallazgo, estado: x.estado, accion: "quita" }],
                              `Se quitó ${NOMBRE_HALLAZGO[x.hallazgo]} de la ${x.pieza}.`,
                            ).catch((e: Error) => setError(e.message))
                          }
                        >
                          Quitar
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {puedoAnotar && <Anotar key={elegida} pieza={elegida} alAnotar={anotarYAvisar} />}
            </>
          )}
        </section>
      </div>

      {historia.length > 0 && (
        <details className="exp-historial">
          <summary>Lo anotado, del más reciente al primero ({eventos?.length})</summary>
          <ol className="exp-eventos">
            {historia.map((e) => (
              <li key={e.id} className="exp-evento">
                <span>{fechaHora(e.registrado_en, zona)}</span>
                <span>
                  {e.accion === "quita" ? "Quitó" : "Anotó"} en la {e.pieza} {e.cara ? NOMBRE_CARA[e.cara] : "(pieza completa)"}: {NOMBRE_HALLAZGO[e.hallazgo]},{" "}
                  {NOMBRE_ESTADO[e.estado]}
                </span>
                <span>{nombreDeDoctor(ctx.doctores, e.doctor_id)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

function Anotar({ pieza, alAnotar }: { pieza: number; alAnotar: (m: MarcaNueva[], texto: string) => Promise<void> }) {
  const [hallazgo, setHallazgo] = useState<Hallazgo>("caries");
  const [cara, setCara] = useState<Cara | null>(ZONA_SUGERIDA.caries);
  const [estado, setEstado] = useState<EstadoMarca>("por_tratar");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await alAnotar([{ pieza, cara, hallazgo, estado, accion: "marca" }], `Se anotó ${NOMBRE_HALLAZGO[hallazgo]} (${NOMBRE_ESTADO[estado]}) en la ${pieza}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="exp-anotar" onSubmit={enviar} noValidate aria-label={`Anotar en la pieza ${pieza}`}>
      <label className="campo">
        <span className="campo-etiqueta">Hallazgo</span>
        <select
          className="campo-entrada"
          value={hallazgo}
          onChange={(e) => {
            const h = e.target.value as Hallazgo;
            setHallazgo(h);
            setCara(ZONA_SUGERIDA[h]);
          }}
        >
          {HALLAZGOS.map((h) => (
            <option key={h} value={h}>
              {NOMBRE_HALLAZGO[h]}
            </option>
          ))}
        </select>
      </label>
      <label className="campo">
        <span className="campo-etiqueta">Dónde</span>
        <select className="campo-entrada" value={cara ?? ""} onChange={(e) => setCara((e.target.value || null) as Cara | null)}>
          <option value="">Pieza completa</option>
          {CARAS.map((c) => (
            <option key={c} value={c}>
              {NOMBRE_CARA[c]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="exp-estado">
        <legend className="campo-etiqueta">Estado</legend>
        {(["por_tratar", "realizado"] as const).map((s) => (
          <label key={s} className="opcion" data-estado={s}>
            <input type="radio" name={`estado-${pieza}`} checked={estado === s} onChange={() => setEstado(s)} />
            <span>{NOMBRE_ESTADO[s]}</span>
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      <button className="boton boton-principal" type="submit" disabled={enviando}>
        {enviando ? "Anotando…" : `Anotar en la ${pieza}`}
      </button>
    </form>
  );
}
