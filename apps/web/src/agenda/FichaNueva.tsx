/**
 * Una cita nueva (subfase 1.4): se abre en un hueco del día (o desde la ficha del paciente) con la hora, el sillón y el
 * doctor de ese hueco. El paciente se busca con la búsqueda de 1.3 (public.buscar_pacientes, que perdona errores) o
 * se da de alta ahí mismo, con el formulario de 1.3 y su aviso de duplicado.
 *
 * Solo se ofrecen los doctores que atienden a esa hora, con lo de por fecha (F2.1: un día cerrado lo dice con su motivo).
 * Cada servicio dice su duración y su precio. Fuera de horario, el personal puede agendar marcándolo
 * (decisión de Diego, 8-oct-2026); el asistente de WhatsApp, nunca (su regla por fila). Antes de guardar, la pantalla
 * avisa si chocaría; decide la base (public.agendar_cita), y si alguien ganó el hueco en ese instante, lo dice.
 */
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { m as motion } from "motion/react";
import { abiertosEn, conQueChoca, enHorario, minutoLocal, type Bloque, type DiaCerrado } from "@crm/dominio/agenda";
import { instanteLocal } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import { buscar, type Paciente } from "../pacientes/datos";
import FormularioPaciente from "../pacientes/FormularioPaciente";
import { Elegir } from "../ui/Elegir";
import { consultaUtil } from "../pacientes/logica";
import { agendar, citaPorId, type Catalogo } from "./datos";
import { doctorCorto, duracion, hh, paraReglas, pesos, textoDelChoque, type Cita } from "./logica";

const DURACIONES = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240];

interface Props {
  supabase: Cliente;
  empresa: string;
  /** el enlace al aviso de privacidad de la clínica: sale en el alta del paciente, si lo tiene (F2.0) */
  aviso?: string | null | undefined;
  zona: string;
  fecha: string;
  hoy: string;
  sucursal: { id: string; nombre: string };
  catalogo: Catalogo;
  bloques: Bloque[];
  /** si la sucursal cerró ese día (F2.1): lo dice, con su motivo */
  cierre?: DiaCerrado | null;
  /** la base contestó «fuera de horario»: quizá cambió el horario, y la agenda lo vuelve a leer */
  alFueraDeHorario?: () => void;
  /** las citas del día en esa sucursal: para avisar antes si chocaría */
  citas: Cita[];
  tramo: { desde: number; hasta: number };
  inicial: { desde: number; sillon: string | null; doctor: string | null };
  paciente: { id: string; nombre: string } | null;
  /** el personal puede agendar fuera de horario, marcándolo */
  puedeFuera: boolean;
  nombreDe: (paciente: string) => string | null;
  alCerrar: () => void;
  alListo: (r: { cita: string; version: number; paciente: { id: string; nombre: string }; datos: Omit<Cita, "id" | "version" | "origen"> }) => void;
}

export default function FichaNueva(p: Props) {
  const { catalogo } = p;
  const [paciente, setPaciente] = useState(p.paciente);
  const [alta, setAlta] = useState(false);
  const [desde, setDesde] = useState(p.inicial.desde);
  const [servicio, setServicio] = useState<string>("");
  const [dura, setDura] = useState(30);
  const [sillon, setSillon] = useState<string>(p.inicial.sillon ?? "");
  const [fuera, setFuera] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choque, setChoque] = useState<string | null>(null);

  const abiertos = abiertosEn(p.bloques, desde, desde + dura);
  const activos = catalogo.doctores.filter((d) => d.activo);
  const ofrecidos = fuera ? activos : activos.filter((d) => abiertos.includes(d.id));
  const [doctor, setDoctor] = useState<string>(() => {
    const d = p.inicial.doctor;
    if (d && abiertosEn(p.bloques, p.inicial.desde, p.inicial.desde + 30).includes(d)) return d;
    return abiertosEn(p.bloques, p.inicial.desde, p.inicial.desde + 30)[0] ?? "";
  });
  // si el doctor elegido deja de atender a la hora nueva, se elige al primero que sí (o a ninguno)
  useEffect(() => {
    if (fuera || ofrecidos.some((d) => d.id === doctor)) return;
    setDoctor(ofrecidos[0]?.id ?? "");
  }, [fuera, ofrecidos, doctor]);
  // a una hora en que no atiende nadie, solo se puede fuera de horario
  const nadie = abiertosEn(p.bloques, p.inicial.desde, p.inicial.desde + 15).length === 0;
  useEffect(() => {
    if (nadie && p.puedeFuera) setFuera(true);
  }, [nadie, p.puedeFuera]);

  const inicio = useMemo(() => instanteLocal(`${p.fecha}T${String(Math.floor(desde / 60)).padStart(2, "0")}:${String(desde % 60).padStart(2, "0")}:00`, p.zona), [p.fecha, desde, p.zona]);
  const fin = new Date(inicio.getTime() + dura * 60_000);
  const dentro = !!doctor && enHorario(catalogo.horarios, doctor, p.sucursal.id, inicio, fin, p.zona, catalogo.porFecha);
  const nombreDoctor = (id: string) => doctorCorto(catalogo.doctores.find((d) => d.id === id)?.nombre ?? "Doctor");
  const nombreSillon = (id: string | null) => (id ? (catalogo.sillones.find((s) => s.id === id)?.nombre ?? "Sillón") : "Sin sillón");

  // Antes de guardar: ¿chocaría con alguna de las que se ven? (decide la base; esto solo avisa)
  const previo = paciente && doctor
    ? conQueChoca({ id: "nueva", inicio, fin, estado: "agendada", doctor, sillon: sillon || null, paciente: paciente.id }, p.citas.map(paraReglas))
    : null;
  const textoChoque = (por: Parameters<typeof textoDelChoque>[0], otra: Cita | null, pacienteOtra: string | null) =>
    textoDelChoque(
      por,
      otra && { hora: hh(minutoLocal(otra.inicio, p.zona)), paciente: pacienteOtra, doctor: nombreDoctor(otra.doctor), sillon: otra.sillon ? nombreSillon(otra.sillon) : null },
      { doctor: nombreDoctor(doctor), sillon: sillon ? nombreSillon(sillon) : null, paciente: paciente?.nombre ?? null },
    );

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setChoque(null);
    if (!paciente) return setError("Falta el paciente: búscalo, o dalo de alta.");
    if (!doctor) return setError(p.puedeFuera ? "A esa hora no atiende nadie: marca «Fuera de horario» para elegir doctor." : "A esa hora no atiende nadie.");
    if (!dentro && !fuera) return setError(`Fuera del horario de ${nombreDoctor(doctor)}. Márcalo para agendar de todos modos.`);
    setEnviando(true);
    try {
      const datos = { sucursal: p.sucursal.id, doctor, sillon: sillon || null, paciente: paciente.id, servicio: servicio || null, inicio, fin };
      const r = await agendar(p.supabase, { ...datos, fueraDeHorario: fuera && !dentro });
      if (r.resultado === "listo") {
        p.alListo({ cita: r.cita, version: r.version, paciente, datos: { ...datos, estado: "agendada" } });
        return;
      }
      if (r.resultado === "fuera_de_horario") {
        p.alFueraDeHorario?.();
        setError(`Fuera del horario de ${nombreDoctor(doctor)}. Márcalo para agendar de todos modos.`);
      }
      if (r.resultado === "choque") {
        const otra = r.con ? await citaPorId(p.supabase, r.con) : null;
        setChoque(`${textoChoque(r.por, otra?.cita ?? null, otra?.paciente ?? null)} No se guardó.`);
      }
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const horas = Array.from({ length: (p.tramo.hasta - p.tramo.desde) / 15 }, (_, i) => p.tramo.desde + i * 15);
  const duraciones = [...new Set([...DURACIONES, dura])].sort((a, b) => a - b);

  return (
    <>
      <motion.div className="agenda-velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={p.alCerrar} aria-hidden="true" />
      <motion.div
        className="agenda-ficha agenda-nueva"
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.25 }}
        role="dialog"
        aria-label="Nueva cita"
      >
        {alta ? (
          <div className="agenda-ficha-cuerpo agenda-nueva-alta">
            <FormularioPaciente
              supabase={p.supabase}
              empresa={p.empresa}
              hoy={p.hoy}
              inicial={null}
              aviso={p.aviso}
              alGuardar={(nuevo) => {
                setPaciente({ id: nuevo.id, nombre: nuevo.nombre });
                setAlta(false);
              }}
              alCancelar={() => setAlta(false)}
              alVerFicha={(id) => {
                // es alguien que ya existe: se agenda a él
                const nombre = p.nombreDe(id);
                void buscarPorId(p.supabase, id).then((x) => {
                  setPaciente(x ?? { id, nombre: nombre ?? "Paciente" });
                  setAlta(false);
                });
              }}
            />
          </div>
        ) : (
          <form className="agenda-ficha-cuerpo" onSubmit={enviar} noValidate>
            <p className="agenda-ficha-hora">
              {hh(desde)}
              <span className="agenda-ficha-dura">
                {" "}
                · {p.sucursal.nombre}, {nombreSillon(sillon || null)}
              </span>
            </p>
            <h2 className="agenda-ficha-quien">Nueva cita</h2>

            {paciente ? (
              <p className="agenda-nueva-paciente">
                <span>{paciente.nombre}</span>
                {!p.paciente && (
                  <button type="button" className="boton-texto" onClick={() => setPaciente(null)}>
                    Cambiar
                  </button>
                )}
              </p>
            ) : (
              <BuscarPaciente supabase={p.supabase} empresa={p.empresa} alElegir={setPaciente} alAlta={() => setAlta(true)} />
            )}

            <div className="agenda-nueva-fila">
              <Elegir etiqueta="Hora" name="hora" value={desde} onChange={(e) => setDesde(Number(e.target.value))}>
                {horas.map((h) => (
                  <option key={h} value={h}>
                    {hh(h)}
                  </option>
                ))}
              </Elegir>
              <Elegir etiqueta="Dura" name="duracion" value={dura} onChange={(e) => setDura(Number(e.target.value))}>
                {duraciones.map((d) => (
                  <option key={d} value={d}>
                    {duracion(d)}
                  </option>
                ))}
              </Elegir>
            </div>
            <Elegir
              etiqueta="Servicio"
              name="servicio"
                value={servicio}
                onChange={(e) => {
                  setServicio(e.target.value);
                  const s = catalogo.servicios.find((x) => x.id === e.target.value);
                  if (s) setDura(s.duracion_min);
                }}
            >
              <option value="">Sin servicio</option>
              {catalogo.servicios
                .filter((s) => s.activo)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre} · {duracion(s.duracion_min)} · {pesos(s.precio)}
                  </option>
                ))}
            </Elegir>
            <div className="agenda-nueva-fila">
              <Elegir etiqueta="Doctor" name="doctor" value={doctor} onChange={(e) => setDoctor(e.target.value)} disabled={ofrecidos.length === 0}>
                {ofrecidos.length === 0 && <option value="">Nadie atiende a esa hora</option>}
                {ofrecidos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {doctorCorto(d.nombre)}
                  </option>
                ))}
              </Elegir>
              <Elegir etiqueta="Sillón" name="sillon" value={sillon} onChange={(e) => setSillon(e.target.value)}>
                {catalogo.sillones
                  .filter((s) => s.sucursal_id === p.sucursal.id && s.activo)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                <option value="">Sin sillón</option>
              </Elegir>
            </div>

            {p.cierre && (
              <p className="agenda-nueva-cerrado" role="status">
                {p.sucursal.nombre} cierra este día{p.cierre.motivo ? ` (${p.cierre.motivo})` : ""}: solo se agenda en las horas que se abrieron o marcándolo fuera de horario.
              </p>
            )}
            {p.puedeFuera && (fuera || !dentro) && (
              <label className="opcion agenda-nueva-fuera">
                <input type="checkbox" checked={fuera} onChange={(e) => setFuera(e.target.checked)} />
                <span>
                  Fuera de horario
                  {nadie ? ": a esa hora no atiende nadie en " + p.sucursal.nombre : doctor ? `: ${nombreDoctor(doctor)} no atiende a esa hora` : ""}
                </span>
              </label>
            )}
            {previo && !choque && (
              <p className="agenda-nueva-choque" role="status">
                {textoChoque(previo.por, p.citas.find((c) => c.id === previo.cita.id) ?? null, p.nombreDe(previo.cita.paciente))}
              </p>
            )}
            {choque && (
              <p className="agenda-nueva-choque" role="alert">
                {choque}
              </p>
            )}
            {error && (
              <p className="campo-error" role="alert">
                {error}
              </p>
            )}
            <div className="agenda-ficha-acciones">
              <button type="submit" className="agenda-accion" disabled={enviando}>
                {enviando ? "Agendando…" : fuera && !dentro ? "Agendar fuera de horario" : "Agendar"}
              </button>
              <button type="button" className="agenda-accion" data-secundaria onClick={p.alCerrar}>
                Cancelar
              </button>
            </div>
            <p className="agenda-nota">Datos de ejemplo, ficticios · decide la base: si alguien gana el hueco en ese instante, te lo dice</p>
          </form>
        )}
      </motion.div>
    </>
  );
}

async function buscarPorId(supabase: Cliente, id: string): Promise<{ id: string; nombre: string } | null> {
  const { data } = await supabase.from("pacientes").select("id, nombre").eq("id", id).maybeSingle();
  return data;
}

/** La búsqueda del paciente: la de 1.3, en chico. Flechas, Enter para elegir y «Paciente nuevo» si no está */
function BuscarPaciente({ supabase, empresa, alElegir, alAlta }: { supabase: Cliente; empresa: string; alElegir: (p: { id: string; nombre: string }) => void; alAlta: () => void }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Paciente[] | null>(null);
  const [sel, setSel] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const r = requestAnimationFrame(() => campo.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(r);
  }, []);
  useEffect(() => {
    const consulta = consultaUtil(q);
    if (!consulta) return setLista(null);
    let vigente = true;
    const t = window.setTimeout(() => {
      buscar(supabase, empresa, consulta)
        .then((r) => {
          if (!vigente) return;
          setLista(r.slice(0, 6));
          setSel(0);
        })
        .catch(() => vigente && setLista([]));
    }, 180);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [q, supabase, empresa]);
  const elegido = lista?.[sel];
  const id = useId();
  return (
    <div className="agenda-buscar">
      <div className="agenda-campo">
        <label htmlFor={id}>Paciente</label>
        <input
          id={id}
          ref={campo}
          type="search"
          role="combobox"
          aria-expanded={!!lista?.length}
          aria-controls="agenda-buscar-lista"
          aria-activedescendant={elegido ? `agenda-pac-${elegido.id}` : undefined}
          aria-autocomplete="list"
          placeholder="Nombre, teléfono o CURP"
          autoComplete="off"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            const n = lista?.length ?? 0;
            if (e.key === "ArrowDown" && n) {
              e.preventDefault();
              setSel((s) => Math.min(n - 1, s + 1));
            } else if (e.key === "ArrowUp" && n) {
              e.preventDefault();
              setSel((s) => Math.max(0, s - 1));
            } else if (e.key === "Enter" && elegido) {
              e.preventDefault();
              alElegir({ id: elegido.id, nombre: elegido.nombre });
            }
          }}
        />
      </div>
      {lista && lista.length > 0 && (
        <ul id="agenda-buscar-lista" className="agenda-buscar-lista" role="listbox" aria-label="Pacientes que coinciden">
          {lista.map((x, i) => (
            <li
              key={x.id}
              id={`agenda-pac-${x.id}`}
              role="option"
              aria-selected={i === sel}
              className="agenda-buscar-opcion"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => alElegir({ id: x.id, nombre: x.nombre })}
            >
              {x.nombre}
            </li>
          ))}
        </ul>
      )}
      {lista && lista.length === 0 && <p className="agenda-buscar-nadie">Nadie coincide con «{q.trim()}». ¿Es alguien nuevo?</p>}
      <button type="button" className="boton-texto agenda-buscar-alta" onClick={alAlta}>
        Paciente nuevo: darlo de alta
      </button>
      {/* para quien lee la pantalla: cuántos encontró */}
      <span className="sr-only" aria-live="polite">
        {lista ? `${lista.length} ${lista.length === 1 ? "paciente coincide" : "pacientes coinciden"}` : ""}
      </span>
    </div>
  );
}

