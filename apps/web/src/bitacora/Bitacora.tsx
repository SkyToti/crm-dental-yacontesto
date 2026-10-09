/**
 * La bitácora, para el dueño (subfase 1.7): cada alta, cambio y baja de la clínica en un día, con quién y a qué hora,
 * dicha en palabras (logica.ts). Se filtra por persona y por tema y se recorre de día en día. Crece desde su botón en
 * la barra y regresa a él. Nadie la puede cambiar ni borrar: lo impide la base (1.1).
 *
 * Lo del expediente sale sin su contenido, como lo guarda la base: quién y cuándo. Lo que cada quien leyó del
 * expediente está en «Quién lo abrió», dentro del expediente de cada paciente.
 */
import { useEffect, useMemo, useState } from "react";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Opcion } from "../sesion/donde";
import { marcarUso } from "../sesion/uso";
import Pantalla from "../ui/PantallaCompleta";
import { paso, tituloDe } from "../agenda/logica";
import { leerBitacora, nombresDeLaClinica, nombresDePacientes, pacientesDeLoClinico, type Filtro } from "./datos";
import { agrupar, cambiosDe, frase, pacientesQueNombran, quienEs, rangoDelDia, TEMAS, type FilaBitacora, type Nombres, type Tema } from "./logica";

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  alCerrar: () => void;
}

const horaDe = (iso: string, zona: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zona });

export default function Bitacora({ supabase, opcion, alCerrar }: Props) {
  const zona = opcion.sucursales[0]?.zona_horaria ?? "America/Mexico_City";
  const hoy = fechaLocalYMD(new Date(), zona);
  const [fecha, setFecha] = useState(hoy);
  const [filtro, setFiltro] = useState<Filtro>({ persona: null, tema: null });
  const [clinica, setClinica] = useState<Nombres | null>(null);
  // los pacientes que nombran las citas de lo que ya se vio (llegan con cada página, aparte de los de la clínica)
  const [pacientes, setPacientes] = useState<Map<string, string>>(() => new Map());
  // de qué paciente es cada renglón del expediente (D2): lo da la base, sin el contenido
  const [deLoClinico, setDeLoClinico] = useState<Map<string, string>>(() => new Map());
  const nombres = useMemo(() => clinica && { ...clinica, pacientes, pacienteDeLoClinico: deLoClinico }, [clinica, pacientes, deLoClinico]);
  const [filas, setFilas] = useState<FilaBitacora[] | null>(null);
  const [hayMas, setHayMas] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    nombresDeLaClinica(supabase, opcion.empresa_id, opcion.sucursales, zona)
      .then(setClinica)
      .catch((e: Error) => setError(e.message));
  }, [supabase, opcion.empresa_id, opcion.sucursales, zona]);

  /** Los nombres de los pacientes de estas filas que todavía no se tienen: los de las citas y los del expediente */
  async function nombrar(nuevas: FilaBitacora[]) {
    const clinicos = await pacientesDeLoClinico(supabase, opcion.empresa_id, nuevas);
    if (clinicos.size) setDeLoClinico((d) => new Map([...d, ...clinicos]));
    const faltan = [...new Set([...pacientesQueNombran(nuevas), ...clinicos.values()])].filter((id) => !pacientes.has(id));
    if (!faltan.length) return;
    const m = await nombresDePacientes(supabase, faltan);
    setPacientes((p) => new Map([...p, ...m]));
  }

  useEffect(() => {
    let vigente = true;
    setFilas(null);
    setError(null);
    leerBitacora(supabase, opcion.empresa_id, rangoDelDia(fecha, zona), filtro)
      .then(async (r) => {
        await nombrar(r.filas);
        if (!vigente) return;
        setFilas(r.filas);
        setHayMas(r.hayMas);
      })
      .catch((e: Error) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
    // nombrar no va en la lista: si fuera, cada nombre que llega volvería a pedir la página
  }, [supabase, opcion.empresa_id, fecha, zona, filtro]);

  async function cargarMas() {
    if (!filas?.length) return;
    marcarUso();
    setCargandoMas(true);
    try {
      const r = await leerBitacora(supabase, opcion.empresa_id, rangoDelDia(fecha, zona), filtro, filas.at(-1)!.id);
      await nombrar(r.filas);
      setFilas((f) => [...(f ?? []), ...r.filas]);
      setHayMas(r.hayMas);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargandoMas(false);
    }
  }

  const renglones = useMemo(() => (filas ? agrupar(filas) : null), [filas]);
  const personas = useMemo(() => [...(nombres?.personas ?? new Map()).entries()].sort((a, b) => (a[1].nombre ?? "").localeCompare(b[1].nombre ?? "")), [nombres]);

  const navegacion = (
    <div className="agenda-navega">
      <button type="button" className="agenda-flecha" aria-label="Día anterior" onClick={() => setFecha((f) => paso("dia", f, -1))}>
        ‹
      </button>
      <p className="agenda-fecha" aria-live="polite">
        {tituloDe("dia", fecha, hoy)}
      </p>
      <button type="button" className="agenda-flecha" aria-label="Día siguiente" onClick={() => setFecha((f) => paso("dia", f, 1))} disabled={fecha >= hoy}>
        ›
      </button>
      <button type="button" className="agenda-hoy" data-hoy-activo={fecha === hoy || undefined} onClick={() => setFecha(hoy)}>
        Hoy
      </button>
    </div>
  );

  return (
    <Pantalla
      layoutId="bitacora"
      titulo="Bitácora"
      sub="Cada alta, cambio y baja de la clínica, con quién y a qué hora. Nadie la puede cambiar ni borrar."
      lado={navegacion}
      clase="bitacora-pantalla"
      alCerrar={alCerrar}
    >
      <div className="bitacora">
        <div className="bit-filtros">
          <div className="agenda-campo">
            <label htmlFor="bit-persona">Quién</label>
            <select
              id="bit-persona"
              value={filtro.persona ?? ""}
              onChange={(e) => setFiltro((f) => ({ ...f, persona: e.target.value || null }))}
            >
              <option value="">Todos</option>
              {personas.map(([id, p]) => (
                <option key={id} value={id}>
                  {p.nombre ?? "Sin nombre"}
                </option>
              ))}
              <option value="sistema">YaContesto (el sistema)</option>
            </select>
          </div>
          <div className="agenda-campo">
            <label htmlFor="bit-tema">Qué</label>
            <select id="bit-tema" value={filtro.tema ?? ""} onChange={(e) => setFiltro((f) => ({ ...f, tema: (e.target.value || null) as Tema | null }))}>
              <option value="">Todo</option>
              {TEMAS.map((t) => (
                <option key={t.tema} value={t.tema}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p className="campo-error" role="alert">
            {error}
          </p>
        )}

        <ol className="bit-lista" aria-busy={(!renglones || !nombres) && !error} aria-label="Lo que pasó este día, lo más nuevo primero">
          {nombres &&
            renglones?.map((r) => {
              const f = r.filas[0]!;
              const cambios = r.filas.length === 1 ? cambiosDe(f, nombres) : [];
              const desde = r.filas.at(-1)!;
              return (
                <li key={f.id} className="bit-fila" data-sistema={f.usuario_id === null || undefined}>
                  <time className="bit-hora" dateTime={f.en}>
                    {horaDe(f.en, zona)}
                  </time>
                  <div className="bit-cuerpo">
                    <p className="bit-que">{r.resumen ?? frase(f, nombres)}</p>
                    <p className="bit-quien">
                      {quienEs(f.usuario_id, nombres)}
                      {r.filas.length > 1 && ` · de las ${horaDe(desde.en, zona)} a las ${horaDe(f.en, zona)}`}
                    </p>
                    {f.tabla.startsWith("clinico.") && <p className="bit-nota">Sin su contenido: el expediente lo enseña solo a quien lo abre.</p>}
                    {cambios.length > 0 && (
                      <details className="bit-detalle">
                        <summary>Qué cambió</summary>
                        <dl className="bit-cambios">
                          {cambios.map((c) => (
                            <div key={c.campo} className="bit-cambio">
                              <dt>{c.campo}</dt>
                              <dd>
                                {c.antes} → {c.despues}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
        </ol>
        {renglones?.length === 0 && (
          <p className="bit-vacia">{filtro.persona || filtro.tema ? "Nada con ese filtro este día." : "Nada en la bitácora este día."}</p>
        )}
        {hayMas && (
          <button type="button" className="boton bit-mas" onClick={() => void cargarMas()} disabled={cargandoMas}>
            {cargandoMas ? "Cargando…" : "Cargar más de este día"}
          </button>
        )}
      </div>
      <p className="agenda-nota">
        Lo del expediente se anota sin su contenido: quién, cuándo y de qué paciente. Lo que cada quien leyó del expediente está en «Quién lo
        abrió», dentro del expediente de cada paciente.
      </p>
    </Pantalla>
  );
}
