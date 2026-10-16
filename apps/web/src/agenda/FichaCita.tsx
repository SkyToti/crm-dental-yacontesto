/**
 * La ficha de una cita (subfase 1.4): crece desde su bloque y regresa a él (DISENO.md §4). Dice cuándo, quién, con
 * quién y dónde, y ofrece lo que tiene sentido según su estado y su día (cambiosDeEstado, @crm/dominio/agenda): pasar
 * al sillón, atendida o no llegó el día de la cita; cancelar lo que no ha pasado; reactivar lo cancelado. Desde la
 * holgura (CRM-H1), cambiarle el doctor o la sucursal (CambiarLugar), también en el teléfono. Desde F2.1, cancelar pregunta
 * el motivo (de un toque, «Otro…» o ninguno), y la ficha de una cancelada lo dice. Desde F2.3, lo que dijo el paciente
 * (quién la confirmó y cuándo, o que avisó que no puede, o que le salió el recordatorio y no ha contestado) y, para
 * recepción, «Confirmó por teléfono» y «Avisó que no puede».
 */
import { useEffect, useRef, useState } from "react";
import { m as motion } from "motion/react";
import { cambiosDeEstado, type Cuando, type EstadoCita } from "@crm/dominio/agenda";
import { crecerDesde } from "../motor/movimiento";
import type { Sucursal } from "../sesion/donde";
import CambiarLugar, { type Lugar } from "./CambiarLugar";
import type { Catalogo } from "./datos";
import { ESTADO } from "./Dia";
import { duracion, MOTIVOS_DE_CANCELACION, textoDeConfirmacion, type Cita } from "./logica";

const ORIGEN: Record<Cita["origen"], string> = { recepcion: "recepción", doctor: "el doctor", whatsapp: "la recepcionista de WhatsApp" };

/** El nombre de cada cambio de estado, según desde dónde se cambia */
function nombreDelCambio(de: EstadoCita, a: EstadoCita): string {
  if (a === "en_sillon") return de === "atendida" ? "Sigue en el sillón" : "Pasar al sillón";
  if (a === "atendida") return "Atendida";
  if (a === "no_llego") return "No llegó";
  if (a === "cancelada") return "Cancelar la cita";
  return de === "en_sillon" ? "Regresar a agendada" : "Reactivar";
}

interface Props {
  c: Cita;
  hora: string;
  dura: number;
  textos: { paciente: string; servicio: string | null; doctor: string; sillon: string; sucursal: string };
  cuando: Cuando;
  choque: boolean;
  ocupada: boolean;
  /** el teléfono no arrastra ni mueve con el teclado */
  puedeMover: boolean;
  /** el asistente no ve pacientes: no hay ficha que abrir */
  puedeVerPaciente: boolean;
  /** sin internet (1.7): se lee, pero no se cambia nada */
  soloLectura?: boolean;
  alCerrar: () => void;
  /** al cancelar, con su motivo (F2.1); null: sin motivo */
  alEstado: (estado: EstadoCita, motivo?: string | null) => void;
  alMover: () => void;
  alAbrirPaciente: () => void;
  /** cambiarle el doctor o la sucursal (la holgura, CRM-H1): no lo trae el asistente ni la agenda sin internet */
  cambiar?: { sucursales: Sucursal[]; catalogo: Catalogo; puedeFuera: boolean; alGuardar: (l: Lugar) => Promise<string | null> };
  /** la zona de la sucursal: para decir cuándo contestó el paciente (F2.3) */
  zona: string;
  /** anotar lo que dijo el paciente por teléfono (F2.3): no lo trae el asistente ni la agenda sin internet */
  alConfirmar?: (respuesta: "confirmada" | "no_puede") => void;
}

export default function FichaCita({ c, hora, dura, textos, cuando, choque, ocupada, puedeMover, puedeVerPaciente, soloLectura = false, alCerrar, alEstado, alMover, alAbrirPaciente, cambiar, zona, alConfirmar }: Props) {
  const cerrar = useRef<HTMLButtonElement>(null);
  const [cambiando, setCambiando] = useState(false);
  // cancelar pregunta el motivo (F2.1): el de un toque que se eligió, «otro» con su texto, o ninguno
  const [cancelando, setCancelando] = useState(false);
  const [elegido, setElegido] = useState<string | null>(null);
  const [otro, setOtro] = useState("");
  const motivo = elegido === "otro" ? otro.trim() || null : elegido;
  useEffect(() => {
    const r = requestAnimationFrame(() => cerrar.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(r);
  }, []);
  const cambios = soloLectura ? [] : cambiosDeEstado(c.estado, cuando);
  const viva = c.estado === "agendada" || c.estado === "en_sillon" || c.estado === "atendida";
  // lo que dijo el paciente (F2.3): se anota en una cita agendada que todavía no empieza, como en la base
  const confirmacion = textoDeConfirmacion(c, zona);
  const porConfirmar = !soloLectura && !!alConfirmar && c.estado === "agendada" && c.inicio.getTime() > Date.now();
  return (
    <>
      <motion.div className="agenda-velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={alCerrar} aria-hidden="true" />
      <motion.div {...crecerDesde(`cita-${c.id}`)} className="agenda-ficha" role="dialog" aria-label={`Cita de ${textos.paciente}`} data-ficha={c.id}>
        <div className="agenda-ficha-cuerpo">
          <p className="agenda-ficha-hora">
            {hora}
            <span className="agenda-ficha-dura"> · {duracion(dura)}</span>
          </p>
          <h2 className="agenda-ficha-quien">{textos.paciente}</h2>
          {textos.servicio && <p className="agenda-ficha-que">{textos.servicio}</p>}
          {cambiando && cambiar ? (
            <CambiarLugar c={c} sucursales={cambiar.sucursales} catalogo={cambiar.catalogo} puedeFuera={cambiar.puedeFuera} alGuardar={cambiar.alGuardar} alCancelar={() => setCambiando(false)} />
          ) : (
            <>
              <dl className="agenda-ficha-datos">
                <div>
                  <dt>Doctor</dt>
                  <dd>{textos.doctor}</dd>
                </div>
                <div>
                  <dt>Lugar</dt>
                  <dd>
                    {textos.sucursal}, {textos.sillon}
                  </dd>
                </div>
                <div>
                  <dt>Estado</dt>
                  <dd data-estado={c.estado}>
                    {ESTADO[c.estado]}
                    {c.estado === "cancelada" && c.motivo ? ` · ${c.motivo}` : ""}
                    {choque ? " · choca con otra cita" : ""}
                  </dd>
                </div>
                <div>
                  <dt>La agendó</dt>
                  <dd>{ORIGEN[c.origen]}</dd>
                </div>
                {(c.estado === "agendada" || confirmacion) && (
                  <div>
                    <dt>Confirmación</dt>
                    <dd data-confirmacion={c.confirmacion?.respuesta ?? (c.recordatorio ? "sin_respuesta" : "nada")}>{confirmacion ?? "Sin confirmar"}</dd>
                  </div>
                )}
              </dl>
              {cancelando ? (
                <fieldset className="agenda-cancelar">
                  <legend className="agenda-cancelar-titulo">¿Por qué se cancela?</legend>
                  <div className="agenda-cancelar-motivos">
                    {[...MOTIVOS_DE_CANCELACION, "otro"].map((m) => (
                      <button key={m} type="button" className="agenda-motivo" aria-pressed={elegido === m} onClick={() => setElegido(elegido === m ? null : m)}>
                        {m === "otro" ? "Otro…" : m}
                      </button>
                    ))}
                  </div>
                  {elegido === "otro" && (
                    <input
                      className="campo-entrada agenda-cancelar-otro"
                      aria-label="El motivo de la cancelación"
                      name="motivo"
                      autoComplete="off"
                      maxLength={200}
                      value={otro}
                      onChange={(e) => setOtro(e.target.value)}
                      autoFocus
                    />
                  )}
                  <div className="agenda-ficha-acciones">
                    <button type="button" className="agenda-accion" data-accion-cita="confirmar-cancelacion" disabled={ocupada} onClick={() => alEstado("cancelada", motivo)}>
                      {motivo ? "Cancelar la cita" : "Cancelar sin motivo"}
                    </button>
                    <button type="button" className="agenda-accion" data-secundaria onClick={() => setCancelando(false)}>
                      Regresar
                    </button>
                  </div>
                </fieldset>
              ) : (
                <div className="agenda-ficha-acciones">
                  {cambios.map((a) => (
                    <button
                      key={a}
                      type="button"
                      className="agenda-accion"
                      data-secundaria={a === "cancelada" || a === "agendada" || undefined}
                      data-accion-cita={a}
                      disabled={ocupada}
                      onClick={() => (a === "cancelada" ? setCancelando(true) : alEstado(a))}
                    >
                      {nombreDelCambio(c.estado, a)}
                    </button>
                  ))}
                  {porConfirmar && c.confirmacion?.respuesta !== "confirmada" && (
                    <button type="button" className="agenda-accion" data-secundaria data-accion-cita="confirmar" disabled={ocupada} onClick={() => alConfirmar?.("confirmada")}>
                      Confirmó por teléfono
                    </button>
                  )}
                  {porConfirmar && c.confirmacion?.respuesta !== "no_puede" && (
                    <button type="button" className="agenda-accion" data-secundaria data-accion-cita="no-puede" disabled={ocupada} onClick={() => alConfirmar?.("no_puede")}>
                      Avisó que no puede
                    </button>
                  )}
                  {puedeMover && !soloLectura && viva && c.estado !== "atendida" && (
                    <button type="button" className="agenda-accion" data-secundaria data-accion-cita="mover" disabled={ocupada} onClick={alMover}>
                      Mover con el teclado
                    </button>
                  )}
                  {cambiar && !soloLectura && viva && c.estado !== "atendida" && (
                    <button type="button" className="agenda-accion" data-secundaria data-accion-cita="cambiar" disabled={ocupada} onClick={() => setCambiando(true)}>
                      {cambiar.sucursales.length > 1 ? "Cambiar doctor o sucursal" : "Cambiar doctor"}
                    </button>
                  )}
                  {puedeVerPaciente && !soloLectura && (
                    <button type="button" className="agenda-accion" data-secundaria onClick={alAbrirPaciente}>
                      Abrir su ficha
                    </button>
                  )}
                  <button ref={cerrar} type="button" className="agenda-accion" data-secundaria onClick={alCerrar}>
                    Cerrar
                  </button>
                </div>
              )}
            </>
          )}
          <p className="agenda-nota">
            {soloLectura ? "Sin internet: esta cita se puede ver, pero no cambiar." : "Paciente ficticio · cada cambio queda en la bitácora con tu nombre"}
          </p>
        </div>
      </motion.div>
    </>
  );
}
