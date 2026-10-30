/**
 * El tablero del dueño (F2.5): cómo le fue a la clínica en una semana, en los mosaicos del prototipo. Las citas y las
 * inasistencias, lo que agendó la recepcionista de WhatsApp contra recepción, los pacientes nuevos, lo cobrado y lo que
 * falta por cobrar, y la ocupación de cada doctor y cada sillón. Se recorre de semana en semana y se filtra por sucursal.
 * Crece desde su botón en la barra y regresa a él; solo para el dueño (la barra no se lo ofrece a nadie más, y la base
 * le contesta 42501 a cualquier otro puesto).
 *
 * Las cifras las calcula la base (datos.ts); aquí solo se dicen (logica.ts).
 */
import { useEffect, useMemo, useState } from "react";
import { masDias } from "@crm/dominio/agenda";
import { pesos } from "@crm/dominio/dinero";
import { ZONA_POR_DEFECTO } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Opcion } from "../sesion/donde";
import { marcarUso } from "../sesion/uso";
import Pantalla from "../ui/PantallaCompleta";
import { useTelefono } from "../ui/pantalla";
import { paso, tituloDe } from "../agenda/logica";
import { ErrorDelTablero, fuenteDeLaBase, type Fuente } from "./datos";
import { horas, lunesDeHoy, porcentaje, resumir, SEMANAS, semanaCorta, type Ocupado, type Resumen } from "./logica";
import { LineasPorSemana, TrazosPorSemana } from "./graficos";
import Tesela from "./Tesela";

interface Props {
  supabase?: Cliente;
  opcion: Opcion;
  alCerrar: () => void;
  /** de dónde salen los datos; sin ella, de la base (la vista de ejemplo pasa los ficticios) */
  fuente?: Fuente;
  /** abajo, en la nota al pie: de dónde son los datos */
  procedencia?: string;
}

type Estado = { tipo: "cargando" } | { tipo: "listo"; r: Resumen } | { tipo: "error"; mensaje: string; permiso: boolean };

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export default function Tablero({ supabase, opcion, alCerrar, fuente, procedencia }: Props) {
  const leer = useMemo(() => fuente ?? fuenteDeLaBase(supabase!), [fuente, supabase]);
  const [sucursal, setSucursal] = useState<string | null>(null);
  const zona = (sucursal ? opcion.sucursales.find((s) => s.id === sucursal) : opcion.sucursales[0])?.zona_horaria ?? ZONA_POR_DEFECTO;
  const hoy = lunesDeHoy(zona);
  const [lunes, setLunes] = useState(hoy);
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });
  // lo último que se vio se queda mientras llega la otra semana: así las cifras cuentan de una a la otra
  const [ultimo, setUltimo] = useState<Resumen | null>(null);
  const [intento, setIntento] = useState(0);
  const telefono = useTelefono();

  useEffect(() => {
    let vigente = true;
    setEstado({ tipo: "cargando" });
    leer({ empresa: opcion.empresa_id, lunes, domingo: masDias(lunes, 6), semanas: SEMANAS, sucursal })
      .then((d) => {
        if (!vigente) return;
        const r = resumir(d);
        setEstado({ tipo: "listo", r });
        setUltimo(r);
      })
      .catch((e: Error) => {
        if (!vigente) return;
        const permiso = e instanceof ErrorDelTablero && e.permiso;
        setEstado({ tipo: "error", mensaje: e instanceof ErrorDelTablero ? e.message : "No pude leer el tablero. Intenta de nuevo.", permiso });
      });
    return () => {
      vigente = false;
    };
  }, [leer, opcion.empresa_id, lunes, sucursal, intento]);

  const ir = (n: number) => {
    marcarUso();
    setLunes((l) => paso("semana", l, n));
  };
  const navegacion = (
    <div className="agenda-navega">
      <button type="button" className="agenda-flecha" aria-label="Semana anterior" onClick={() => ir(-1)}>
        ‹
      </button>
      <p className="agenda-fecha" aria-live="polite">
        {telefono ? `${semanaCorta(lunes)} al ${semanaCorta(masDias(lunes, 6))}` : tituloDe("semana", lunes, hoy)}
      </p>
      <button type="button" className="agenda-flecha" aria-label="Semana siguiente" onClick={() => ir(1)} disabled={lunes >= hoy}>
        ›
      </button>
      <button type="button" className="agenda-hoy" data-hoy-activo={lunes === hoy || undefined} onClick={() => setLunes(hoy)}>
        Hoy
      </button>
    </div>
  );

  const r = estado.tipo === "listo" ? estado.r : ultimo;
  const cargando = estado.tipo === "cargando";
  const nombreSucursal = sucursal ? opcion.sucursales.find((s) => s.id === sucursal)?.nombre : null;

  return (
    <Pantalla
      layoutId="tablero"
      titulo="Tablero"
      sub={`Cómo le fue a la clínica en la semana${nombreSucursal ? `, en ${nombreSucursal}` : ""}, y cómo viene de las ${SEMANAS - 1} anteriores.`}
      lado={navegacion}
      clase="tablero-pantalla"
      alCerrar={alCerrar}
    >
      <div className="tablero" aria-busy={cargando}>
        {opcion.sucursales.length > 1 && (
          <div className="bit-filtros">
            <div className="agenda-campo">
              <label htmlFor="tab-sucursal">Sucursal</label>
              <select
                id="tab-sucursal"
                value={sucursal ?? ""}
                onChange={(e) => {
                  marcarUso();
                  setSucursal(e.target.value || null);
                }}
              >
                <option value="">Todas las sucursales</option>
                {opcion.sucursales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {estado.tipo === "error" && (
          <div className="tab-error" role="alert">
            <p className="campo-error">{estado.mensaje}</p>
            {estado.permiso ? (
              <p className="tab-error-que">Si eres el dueño y ves esto, cierra la sesión y vuelve a entrar.</p>
            ) : (
              <button type="button" className="boton" onClick={() => setIntento((n) => n + 1)}>
                Intentar otra vez
              </button>
            )}
          </div>
        )}

        {r && estado.tipo !== "error" && <Mosaico r={r} cargando={cargando} />}
        {!r && cargando && <p className="tab-cargando">Leyendo el tablero…</p>}
      </div>
      <p className="agenda-nota">
        {procedencia ?? "Las cifras las calcula la base de la clínica"} · las semanas van de lunes a domingo, en la hora de cada sucursal · sin
        las citas canceladas, salvo donde se dice
      </p>
    </Pantalla>
  );
}

function Mosaico({ r, cargando }: { r: Resumen; cargando: boolean }) {
  // la primera vez que aparecen, las cifras cuentan desde 0; después, de una semana a la otra
  const estreno = true;
  const semanas = r.semanas.map((s) => s.semana);
  const s = r.semana;
  return (
    <section className="tab-mosaico" data-cargando={cargando || undefined} aria-label={`La semana del ${semanaCorta(s.semana)}`}>
      <Tesela
        id="citas"
        n={0}
        etiqueta="Citas de la semana"
        cifra={String(r.citas.n)}
        sub={r.citas.contra}
        estado={r.citas.noLlego ? `${plural(r.citas.noLlego, "no llegó", "no llegaron")}` : "Todos llegaron"}
        estreno={estreno}
        grafico={(m) => (
          <LineasPorSemana
            {...m}
            semanas={semanas}
            series={[{ valores: r.semanas.map((x) => x.citas) }, { valores: r.semanas.map((x) => x.no_llego), tenue: true }]}
            etiqueta={`Citas por semana, de la del ${semanaCorta(semanas[0]!)} a esta: ${r.semanas.map((x) => x.citas).join(", ")}`}
            textos={(i) => `${semanaCorta(semanas[i]!)}: ${r.semanas[i]!.citas} citas, ${r.semanas[i]!.no_llego} no llegaron`}
          />
        )}
        pie={
          <>
            <span className="tab-leyenda">Citas</span>
            <span className="tab-leyenda" data-tenue>
              No llegaron
            </span>
          </>
        }
        nota={
          r.citas.inasistencia === null
            ? `Sin las canceladas (${s.canceladas}) · todavía ninguna atendida ni marcada «no llegó»`
            : `Sin las canceladas (${s.canceladas}) · no llegó el ${r.citas.inasistencia} % de las ${r.citas.cerradas} atendidas o marcadas «no llegó»`
        }
      />
      <Tesela
        id="origen"
        n={1}
        etiqueta="Agendadas por WhatsApp"
        cifra={r.origen.pctWhatsapp === null ? "—" : String(r.origen.pctWhatsapp)}
        unidad={r.origen.pctWhatsapp === null ? undefined : "%"}
        sub={`${r.origen.whatsapp} de ${plural(r.citas.n, "cita", "citas")} las agendó la recepcionista de WhatsApp`}
        estreno={estreno}
        grafico={(m) => (
          <LineasPorSemana
            {...m}
            semanas={semanas}
            series={[{ valores: r.semanas.map((x) => x.por_whatsapp) }, { valores: r.semanas.map((x) => x.por_recepcion), tenue: true }]}
            etiqueta={`Citas por WhatsApp y por recepción, cada semana: ${r.semanas.map((x) => `${x.por_whatsapp} y ${x.por_recepcion}`).join("; ")}`}
            textos={(i) => `${semanaCorta(semanas[i]!)}: ${r.semanas[i]!.por_whatsapp} por WhatsApp, ${r.semanas[i]!.por_recepcion} por recepción`}
          />
        )}
        pie={
          <>
            <span className="tab-leyenda">WhatsApp</span>
            <span className="tab-leyenda" data-tenue>
              Recepción
            </span>
          </>
        }
        nota={`Recepción ${r.origen.recepcion} · los doctores ${r.origen.doctor}`}
      />
      <Tesela
        id="nuevos"
        n={2}
        etiqueta="Pacientes nuevos"
        cifra={String(r.nuevos.n)}
        sub={r.nuevos.contra}
        estreno={estreno}
        grafico={(m) => (
          <TrazosPorSemana
            {...m}
            semanas={semanas}
            valores={r.semanas.map((x) => x.pacientes_nuevos)}
            etiqueta={`Pacientes nuevos por semana: ${r.semanas.map((x) => x.pacientes_nuevos).join(", ")}`}
            textos={(i) => `${semanaCorta(semanas[i]!)}: ${plural(r.semanas[i]!.pacientes_nuevos, "nuevo", "nuevos")}`}
          />
        )}
        nota="Su primera cita en la clínica fue esta semana"
      />
      <Tesela
        id="dinero"
        n={0}
        etiqueta="Cobrado en la semana"
        cifra={pesos(r.dinero.cobrado)}
        sub={plural(r.dinero.cobros, "cobro", "cobros")}
        estreno={estreno}
        nota="Lo por cobrar no cambia con la semana ni con la sucursal"
      >
        <div className="tab-por-cobrar">
          <p className="tab-etiqueta">Por cobrar hoy, todas las sucursales</p>
          <p className="tab-cifra tab-cifra-segunda">
            <span className="sr-only">Por cobrar hoy: </span>
            {pesos(r.dinero.porCobrar)}
          </p>
          <p className="tab-sub">Lo que falta de los presupuestos aceptados</p>
        </div>
      </Tesela>
      <Ocupacion r={r} estreno={estreno} />
    </section>
  );
}

function Ocupacion({ r, estreno }: { r: Resumen; estreno: boolean }) {
  const ocupados = r.doctores.reduce((a, d) => a + (d.disponibles === null ? 0 : d.ocupados), 0);
  const disponibles = r.doctores.reduce((a, d) => a + (d.disponibles ?? 0), 0);
  const pct = porcentaje(ocupados, disponibles);
  return (
    <Tesela
      id="ocupacion"
      n={1}
      etiqueta="Ocupación de los doctores"
      cifra={pct === null ? "—" : String(pct)}
      unidad={pct === null ? undefined : "%"}
      sub={disponibles ? `${horas(ocupados)} con pacientes de ${horas(disponibles)} de consulta` : "Ningún doctor tuvo horario esta semana"}
      estreno={estreno}
      nota="Lo de cada doctor, de su horario de la semana (con sus días cerrados y abiertos) · los sillones no tienen horario propio: se ve cuánto se usaron"
    >
      <div className="tab-ocupacion">
        <Lista titulo="Doctores" filas={r.doctores} vacia="Ningún doctor con horario ni citas esta semana." />
        <Lista titulo="Sillones" filas={r.sillones} vacia="Ningún sillón con citas esta semana." />
      </div>
    </Tesela>
  );
}

function Lista({ titulo, filas, vacia }: { titulo: string; filas: Ocupado[]; vacia: string }) {
  return (
    <div className="tab-grupo">
      <h3 className="tab-grupo-titulo">{titulo}</h3>
      {filas.length === 0 ? (
        <p className="tab-vacio">{vacia}</p>
      ) : (
        <ul className="tab-filas">
          {filas.map((f) => (
            <li key={f.id} className="tab-fila">
              <span className="tab-fila-nombre">{f.nombre}</span>
              <span className="tab-fila-cifra">
                {f.pct === null ? `${horas(f.ocupados)} con pacientes` : `${f.pct} % · ${horas(f.ocupados)} de ${horas(f.disponibles ?? 0)}`}
              </span>
              {f.pct !== null && (
                <span className="tab-pista" aria-hidden="true">
                  <span className="tab-pista-lleno" style={{ width: `${Math.min(100, f.pct)}%` }} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
