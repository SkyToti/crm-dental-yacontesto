/**
 * Un presupuesto, como documento (F2.4): sus partidas por pieza (FDI) con su precio y su descuento, y los totales que suma
 * la base. Propuesto, el paciente (o su representante) lo acepta con su firma, que recogen el dueño, el doctor o
 * recepción; quien lo armó lo vuelve a armar o lo descarta. Aceptado ya no cambia: se le abona y, si hace falta, solo el
 * dueño lo cancela con su motivo (lo pagado se queda).
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { pesos, revisarFirma } from "@crm/dominio/dinero";
import { nombrePieza } from "@crm/dominio/odontograma";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import type { ManejoFirma } from "../ui/Firma";
import Firmante, { type DatosFirmante } from "../expediente/Firmante";
import { fecha, fechaHora } from "../expediente/logica";
import type { ContextoCuenta } from "./Cuenta";
import { aceptarPresupuesto, cancelarPresupuesto, imagenDeLaFirma, type Presupuesto } from "./datos";
import { ESTADO_DEL_PRESUPUESTO } from "./logica";

interface Props {
  ctx: ContextoCuenta;
  p: Presupuesto;
  alCambiar: () => void;
  alVolverAArmar: () => void;
  alCobrar: () => void;
}

/** Un PNG (Blob) en base64, sin el «data:…» de adelante: así lo pide la base */
function enBase64(png: Blob): Promise<string> {
  return new Promise((resolver, fallar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).replace(/^data:[^,]*,/, ""));
    lector.onerror = () => fallar(lector.error ?? new Error("no se pudo leer la firma"));
    lector.readAsDataURL(png);
  });
}

export default function HojaPresupuesto({ ctx, p, alCambiar, alVolverAArmar, alCobrar }: Props) {
  const zona = ctx.sucursal.zona_horaria;
  const sucursal = ctx.opcion.sucursales.find((s) => s.id === p.sucursal_id)?.nombre ?? "Otra sucursal";
  const armo = p.doctor_id ? (ctx.doctores.get(p.doctor_id) ?? "Un doctor") : "El dueño de la clínica";
  const esDueno = ctx.opcion.puesto === "dueno";

  return (
    <article className="exp-hoja presupuesto" aria-label={`Presupuesto del ${fecha(p.creado_en, zona)}`}>
      <header className="exp-hoja-cabeza">
        <p className="exp-carta-clinica">
          {ctx.opcion.empresa} · {sucursal}
        </p>
        <h2 className="exp-hoja-titulo">Presupuesto de tratamiento</h2>
        <p className="exp-hoja-meta">
          {fecha(p.creado_en, zona)} · Paciente: {ctx.paciente.nombre} · Lo armó: {armo}
        </p>
        <p className="presupuesto-estado" data-estado={p.estado}>
          {ESTADO_DEL_PRESUPUESTO[p.estado]}
          {p.estado === "aceptado" && p.aceptado_en && ` el ${fechaHora(p.aceptado_en, zona)}`}
          {p.estado === "cancelado" && p.cancelado_en && ` el ${fechaHora(p.cancelado_en, zona)}${p.motivo_cancelacion ? `: ${p.motivo_cancelacion}` : ""}`}
        </p>
      </header>

      <ol className="presupuesto-partidas" aria-label="Partidas">
        {p.partidas.map((x) => (
          <li key={x.id} className="presupuesto-partida">
            <span className="presupuesto-que">
              <span className="presupuesto-servicio">{x.servicio}</span>
              <span className="presupuesto-pieza">{x.pieza ? `Pieza ${x.pieza} · ${nombrePieza(x.pieza)}` : "Toda la boca"}</span>
            </span>
            <span className="presupuesto-importe">
              <span className="presupuesto-total">{pesos(x.precio - x.descuento)}</span>
              {x.descuento > 0 && (
                <span className="presupuesto-descuento">
                  {pesos(x.precio)} − {pesos(x.descuento)} de descuento
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>

      <dl className="presupuesto-totales">
        <div>
          <dt>Subtotal</dt>
          <dd>{pesos(p.subtotal)}</dd>
        </div>
        {p.descuento > 0 && (
          <div>
            <dt>Descuento</dt>
            <dd>− {pesos(p.descuento)}</dd>
          </div>
        )}
        <div className="presupuesto-gran-total">
          <dt>Total</dt>
          <dd>{pesos(p.total)}</dd>
        </div>
        {p.estado !== "propuesto" && (
          <div>
            <dt>Abonado a este presupuesto</dt>
            <dd>{pesos(p.pagado)}</dd>
          </div>
        )}
      </dl>
      {p.nota && <p className="presupuesto-nota">{p.nota}</p>}

      {p.estado === "propuesto" && (
        <>
          {ctx.puedeAceptar && <Aceptar ctx={ctx} p={p} alCambiar={alCambiar} />}
          {ctx.puedeArmar && <Propuesto ctx={ctx} p={p} alCambiar={alCambiar} alVolverAArmar={alVolverAArmar} />}
        </>
      )}
      {p.estado === "aceptado" && (
        <>
          {p.firma && <FirmaGuardada ctx={ctx} p={p} />}
          <div className="formulario-acciones">
            {ctx.puedeCobrar && (
              <button type="button" className="boton boton-principal" onClick={alCobrar}>
                Cobrar un abono
              </button>
            )}
          </div>
          {esDueno && <CancelarAceptado ctx={ctx} p={p} alCambiar={alCambiar} />}
        </>
      )}
    </article>
  );
}

function FirmaGuardada({ ctx, p }: { ctx: ContextoCuenta; p: Presupuesto }) {
  const [imagen, setImagen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    imagenDeLaFirma(ctx.supabase, p.id)
      .then((i) => vigente && setImagen(i))
      .catch((e: Error) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
  }, [ctx.supabase, p.id]);
  const f = p.firma!;
  return (
    <figure className="presupuesto-firma">
      {imagen ? <img src={imagen} alt={`Firma de ${f.nombre}`} /> : <span className="presupuesto-firma-espera">{error ?? "Abriendo la firma…"}</span>}
      <figcaption>
        Lo aceptó {f.quien === "paciente" ? "el paciente" : `su representante${f.parentesco ? ` (${f.parentesco.toLowerCase()})` : ""}`}, {f.nombre}, el{" "}
        {fechaHora(f.firmada_en, ctx.sucursal.zona_horaria)}. Huella de la firma: {f.huella.slice(0, 12)}…
      </figcaption>
    </figure>
  );
}

function Aceptar({ ctx, p, alCambiar }: { ctx: ContextoCuenta; p: Presupuesto; alCambiar: () => void }) {
  const [firmante, setFirmante] = useState<DatosFirmante>({ quien: "paciente", nombre: ctx.paciente.nombre, parentesco: "" });
  const firma = useRef<ManejoFirma>(null);
  const [errores, setErrores] = useState<Partial<Record<"nombre" | "parentesco" | "firma", string>>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function aceptar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    const r = revisarFirma({ quien: firmante.quien, nombre: firmante.nombre, parentesco: firmante.parentesco });
    const png = await (firma.current?.png() ?? Promise.resolve(null));
    const nuevos: typeof errores = r.ok ? {} : { ...(r.errores.nombre && { nombre: r.errores.nombre }), ...(r.errores.parentesco && { parentesco: r.errores.parentesco }) };
    if (!png) nuevos.firma = "Falta la firma: que firme con el dedo (o con el ratón) en el recuadro.";
    setErrores(nuevos);
    if (!r.ok || !png) return;
    setEnviando(true);
    marcarUso();
    try {
      await aceptarPresupuesto(ctx.supabase, p.id, p.version, { ...r.datos, png: await enBase64(png) });
      ctx.avisar({ texto: `Quedó aceptado el presupuesto de ${pesos(p.total)}. Ya no cambia.` });
      alCambiar();
    } catch (err) {
      setGeneral((err as Error).message);
      // con otra versión (alguien lo volvió a armar), se vuelve a leer para que el paciente vea el nuevo
      alCambiar();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="exp-cerrar" onSubmit={aceptar} noValidate aria-label="Aceptar el presupuesto">
      <h3 className="exp-cerrar-titulo">El paciente lo acepta</h3>
      <p className="exp-cerrar-que">Al firmar, acepta este presupuesto tal como está. Ya firmado, no cambia.</p>
      <Firmante titulo="Firma del paciente o de su representante" valor={firmante} alCambiar={setFirmante} paciente={ctx.paciente.nombre} firma={firma} errores={errores} />
      {general && (
        <p className="campo-error" role="alert">
          {general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar la aceptación"}
        </button>
      </div>
    </form>
  );
}

function Propuesto({ ctx, p, alCambiar, alVolverAArmar }: { ctx: ContextoCuenta; p: Presupuesto; alCambiar: () => void; alVolverAArmar: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function descartar() {
    setEnviando(true);
    marcarUso();
    try {
      await cancelarPresupuesto(ctx.supabase, p.id, null);
      ctx.avisar({ texto: "Se descartó el presupuesto. Se queda en la lista, cancelado." });
      alCambiar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }
  return (
    <div className="formulario-acciones presupuesto-propuesto">
      <button type="button" className="boton" onClick={alVolverAArmar} disabled={enviando}>
        Volver a armarlo
      </button>
      <button type="button" className="boton" onClick={() => void descartar()} disabled={enviando}>
        Descartarlo
      </button>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function CancelarAceptado({ ctx, p, alCambiar }: { ctx: ContextoCuenta; p: Presupuesto; alCambiar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function cancelar(e: FormEvent) {
    e.preventDefault();
    if (!motivo.trim()) {
      setError("Escribe por qué se cancela: se queda en el presupuesto y en la bitácora.");
      return;
    }
    setEnviando(true);
    marcarUso();
    try {
      await cancelarPresupuesto(ctx.supabase, p.id, motivo.trim());
      ctx.avisar({ texto: "Se canceló el presupuesto. Lo pagado se queda en su cuenta." });
      alCambiar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }
  if (!abierto)
    return (
      <button type="button" className="boton-texto presupuesto-cancelar" onClick={() => setAbierto(true)}>
        Cancelar este presupuesto (solo el dueño)
      </button>
    );
  return (
    <form className="exp-cerrar" onSubmit={cancelar} noValidate aria-label="Cancelar el presupuesto">
      <Campo
        etiqueta="¿Por qué se cancela?"
        ayuda="Deja de contar en su saldo. Lo que ya pagó se queda en su cuenta."
        error={error ?? undefined}
        entrada={(pr) => <input {...pr} className="campo-entrada" autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
      />
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Cancelando…" : "Cancelar el presupuesto"}
        </button>
        <button className="boton" type="button" onClick={() => setAbierto(false)} disabled={enviando}>
          No, dejarlo
        </button>
      </div>
    </form>
  );
}
