/**
 * La caja de una sucursal (F2.4; docs/decisiones/0017): la ven recepción (la de sus sucursales) y el dueño (todas). El
 * corte abierto con sus cobros y sus totales por método, que suma la base en vivo; los cancelados se quedan a la vista con
 * su motivo. Cerrar el corte es contar el efectivo de la caja y escribirlo: la base suma lo cobrado, guarda lo contado y
 * la diferencia, y desde ahí el corte no cambia. El siguiente cobro abre otro. Abajo, los cortes anteriores.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence } from "motion/react";
import { pesos, revisarCorte } from "@crm/dominio/dinero";
import type { Cliente } from "../supabase";
import type { Opcion, Sucursal } from "../sesion/donde";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import { Aviso, type DatosAviso } from "../ui/Aviso";
import Pantalla from "../ui/PantallaCompleta";
import { useTelefono } from "../ui/pantalla";
import { fechaHora } from "../expediente/logica";
import { cerrarCorte, leerCaja, saldoDe, type Caja as DatosCaja, type CorteCerrado, type Totales } from "./datos";
import { diferenciaEnPalabras, metodoEnFrase } from "./logica";
import Recibo from "./Recibo";

type Vista = { tipo: "cerrar" } | { tipo: "cobro"; id: string } | { tipo: "corte"; corte: CorteCerrado };

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  sucursal: Sucursal;
  alCerrar: () => void;
}

export default function Caja({ supabase, opcion, sucursal, alCerrar }: Props) {
  const [caja, setCaja] = useState<DatosCaja | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>({ tipo: "cerrar" });
  const [saldos, setSaldos] = useState<ReadonlyMap<string, number>>(new Map());
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const zona = sucursal.zona_horaria;

  // en el teléfono la hoja va debajo de las listas: al abrir algo, se desliza a la vista
  const telefono = useTelefono();
  const derecha = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (telefono && vista.tipo !== "cerrar") derecha.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [telefono, vista]);

  const cargar = useCallback(async (): Promise<DatosCaja | null> => {
    try {
      const leida = await leerCaja(supabase, sucursal.id);
      setCaja(leida);
      setError(null);
      return leida;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, [supabase, sucursal.id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const abierto = caja?.abierto ?? null;
  const cobro = vista.tipo === "cobro" ? abierto?.cobros.find((c) => c.id === vista.id) : undefined;

  // el saldo de hoy del paciente de un cobro, para su recibo
  useEffect(() => {
    if (!cobro || saldos.has(cobro.paciente_id)) return;
    saldoDe(supabase, cobro.paciente_id)
      .then((s) => setSaldos((m) => new Map(m).set(cobro.paciente_id, s.saldo)))
      .catch(() => undefined);
  }, [cobro, saldos, supabase]);

  return (
    <Pantalla
      layoutId="caja"
      titulo={`Caja de ${sucursal.nombre}`}
      sub="La ven recepción y el dueño · Al cerrar el corte, la base suma lo cobrado y guarda lo contado; cerrado, ya no cambia"
      clase="expediente caja"
      alCerrar={alCerrar}
    >
      <div className="exp-cuerpo cuenta-cuerpo" aria-busy={!caja && !error}>
        <div className="agenda-resumen cuenta-resumen" aria-live="polite">
          {abierto ? (
            <CifrasDelCorte t={abierto.totales} />
          ) : (
            <p className="agenda-cifra">
              <span className="agenda-cifra-valor">{caja ? "Sin cobros" : "…"}</span>
              <span className="agenda-cifra-etiqueta">desde el último corte</span>
            </p>
          )}
        </div>
        {error && (
          <p className="campo-error" role="alert">
            {error}
          </p>
        )}
        <div className="exp-dos">
          <div className="exp-lista-col cuenta-lista-col">
            <div className="exp-lista-cabeza">
              <h2 className="cuenta-seccion">{abierto ? `Cobros desde el ${fechaHora(abierto.abierto_en, zona)}` : "Cobros del corte abierto"}</h2>
              {abierto && vista.tipo !== "cerrar" && (
                <button type="button" className="boton boton-principal" onClick={() => setVista({ tipo: "cerrar" })}>
                  Cerrar el corte
                </button>
              )}
            </div>
            <ul className="exp-lista cuenta-lista" aria-label="Cobros del corte abierto">
              {caja && !abierto && <li className="cuenta-vacio">El siguiente cobro abre un corte nuevo.</li>}
              {abierto?.cobros.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="exp-fila"
                    data-abierta={(vista.tipo === "cobro" && vista.id === c.id) || undefined}
                    data-cancelado={c.cancelado_en ? true : undefined}
                    onClick={() => setVista({ tipo: "cobro", id: c.id })}
                  >
                    <span className="exp-fila-titulo">
                      {pesos(c.monto)} {metodoEnFrase(c.metodo)}
                      {c.cancelado_en && " · cancelado"}
                    </span>
                    <span className="exp-fila-meta">
                      Folio {c.folio} · {c.paciente ?? "Un paciente"} · {fechaHora(c.recibido_en, zona).split(", ").at(-1)} · {c.recibio}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <h2 className="cuenta-seccion">Cortes anteriores</h2>
            <ul className="exp-lista cuenta-lista" aria-label="Cortes anteriores">
              {caja?.anteriores.length === 0 && <li className="cuenta-vacio">Todavía no hay cortes cerrados.</li>}
              {caja?.anteriores.map((k) => (
                <li key={k.id}>
                  <button
                    type="button"
                    className="exp-fila"
                    data-abierta={(vista.tipo === "corte" && vista.corte.id === k.id) || undefined}
                    onClick={() => setVista({ tipo: "corte", corte: k })}
                  >
                    <span className="exp-fila-titulo">
                      {fechaHora(k.cerrado_en, zona)} · {diferenciaEnPalabras(k.diferencia)}
                    </span>
                    <span className="exp-fila-meta">
                      {pesos(k.efectivo + k.tarjeta + k.transferencia)} en {k.cobros} {k.cobros === 1 ? "cobro" : "cobros"}
                      {k.cerro && ` · lo cerró ${k.cerro}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="exp-derecha" ref={derecha}>
            {caja && vista.tipo === "cerrar" && (
              <CerrarCorte
                supabase={supabase}
                sucursal={sucursal}
                abierto={abierto}
                alCerrar={(corte) => {
                  setAviso({ texto: `Se cerró el corte de ${sucursal.nombre}: ${diferenciaEnPalabras(corte.diferencia).toLowerCase()}.` });
                  // el de la lista ya trae cuándo se abrió
                  void cargar().then((leida) => setVista({ tipo: "corte", corte: leida?.anteriores.find((k) => k.id === corte.id) ?? corte }));
                }}
              />
            )}
            {vista.tipo === "corte" && <HojaCorte corte={vista.corte} sucursal={sucursal} />}
            {cobro && (
              <Recibo
                key={`${cobro.id}-${cobro.cancelado_en ?? ""}`}
                supabase={supabase}
                empresa={opcion.empresa}
                sucursales={opcion.sucursales}
                zona={zona}
                paciente={cobro.paciente ?? "Un paciente"}
                cobro={cobro}
                saldo={saldos.get(cobro.paciente_id) ?? null}
                puedeCancelar
                alCambiar={() => {
                  setSaldos((m) => {
                    const n = new Map(m);
                    n.delete(cobro.paciente_id);
                    return n;
                  });
                  void cargar();
                }}
                avisar={setAviso}
              />
            )}
          </div>
        </div>
      </div>
      <p className="agenda-nota">Datos de ejemplo, ficticios · Recibos simples, sin factura (CFDI) · Cada cobro, cancelación y cierre quedan en la bitácora</p>
      <AnimatePresence>{aviso && <Aviso key={aviso.texto} aviso={aviso} alCerrar={cerrarAviso} />}</AnimatePresence>
    </Pantalla>
  );
}

function CifrasDelCorte({ t }: { t: Totales }) {
  return (
    <>
      <p className="agenda-cifra">
        <span className="agenda-cifra-valor">{pesos(t.efectivo)}</span>
        <span className="agenda-cifra-etiqueta">en efectivo</span>
      </p>
      <p className="agenda-cifra">
        <span className="agenda-cifra-valor">{pesos(t.tarjeta)}</span>
        <span className="agenda-cifra-etiqueta">con tarjeta</span>
      </p>
      <p className="agenda-cifra">
        <span className="agenda-cifra-valor">{pesos(t.transferencia)}</span>
        <span className="agenda-cifra-etiqueta">por transferencia</span>
      </p>
      <p className="agenda-cifra">
        <span className="agenda-cifra-valor">{t.cobros}</span>
        <span className="agenda-cifra-etiqueta">
          {t.cobros === 1 ? "cobro" : "cobros"}
          {t.cancelados > 0 && ` y ${t.cancelados} ${t.cancelados === 1 ? "cancelado" : "cancelados"}`}
        </span>
      </p>
    </>
  );
}

function CerrarCorte({ supabase, sucursal, abierto, alCerrar }: { supabase: Cliente; sucursal: Sucursal; abierto: DatosCaja["abierto"]; alCerrar: (corte: CorteCerrado) => void }) {
  const [contado, setContado] = useState("");
  const [nota, setNota] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (!abierto)
    return (
      <div className="exp-hoja exp-hoja-vacia">
        <p>No hay cobros por cortar en {sucursal.nombre}. El siguiente cobro abre un corte nuevo.</p>
      </div>
    );

  async function cerrar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    const r = revisarCorte({ contado, nota });
    setErrores(r.ok ? {} : r.errores);
    if (!r.ok) return;
    setEnviando(true);
    marcarUso();
    try {
      alCerrar(await cerrarCorte(supabase, sucursal.id, r.datos.contado, r.datos.nota));
    } catch (err) {
      setGeneral((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="exp-hoja exp-editor cerrar-corte" onSubmit={cerrar} noValidate aria-label="Cerrar el corte">
      <header className="exp-hoja-cabeza">
        <h2 className="exp-hoja-titulo">Cerrar el corte</h2>
        <p className="exp-hoja-meta">
          Cuenta el efectivo de la caja (sin el cambio con que abriste) y escríbelo. En efectivo se cobraron {pesos(abierto.totales.efectivo)}. Cuadra la tarjeta con su terminal y las
          transferencias con el banco.
        </p>
      </header>
      <Campo
        etiqueta="Efectivo que contaste"
        error={errores.contado}
        entrada={(p) => <input {...p} className="campo-entrada cobrar-monto" inputMode="decimal" autoComplete="off" placeholder="0.00" value={contado} onChange={(e) => setContado(e.target.value)} />}
      />
      <Campo
        etiqueta="Nota (opcional)"
        error={errores.nota}
        ayuda="Si algo no cuadra, di por qué: se queda en el corte."
        entrada={(p) => <textarea {...p} className="campo-entrada exp-parrafo" rows={2} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} />}
      />
      {general && (
        <p className="campo-error" role="alert">
          {general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Cerrando…" : "Cerrar el corte"}
        </button>
      </div>
    </form>
  );
}

function HojaCorte({ corte: k, sucursal }: { corte: CorteCerrado; sucursal: Sucursal }) {
  const zona = sucursal.zona_horaria;
  return (
    <article className="exp-hoja corte" aria-label={`Corte del ${fechaHora(k.cerrado_en, zona)}`}>
      <header className="exp-hoja-cabeza">
        <p className="exp-carta-clinica">{sucursal.nombre}</p>
        <h2 className="exp-hoja-titulo">Corte de caja</h2>
        <p className="exp-hoja-meta">
          {k.abierto_en ? `Del ${fechaHora(k.abierto_en, zona)} al ${fechaHora(k.cerrado_en, zona)}` : `Cerrado el ${fechaHora(k.cerrado_en, zona)}`}
          {k.cerro && ` · Lo cerró ${k.cerro}`}
        </p>
      </header>
      <p className="corte-resultado" data-cuadra={k.diferencia === 0 || undefined}>
        {diferenciaEnPalabras(k.diferencia)}
      </p>
      <dl className="presupuesto-totales">
        <div>
          <dt>Cobrado en efectivo</dt>
          <dd>{pesos(k.efectivo)}</dd>
        </div>
        <div>
          <dt>Efectivo contado</dt>
          <dd>{pesos(k.efectivo_contado)}</dd>
        </div>
        <div>
          <dt>Con tarjeta</dt>
          <dd>{pesos(k.tarjeta)}</dd>
        </div>
        <div>
          <dt>Por transferencia</dt>
          <dd>{pesos(k.transferencia)}</dd>
        </div>
        <div className="presupuesto-gran-total">
          <dt>Total cobrado</dt>
          <dd>{pesos(k.efectivo + k.tarjeta + k.transferencia)}</dd>
        </div>
        <div>
          <dt>Cobros</dt>
          <dd>
            {k.cobros}
            {k.cancelados > 0 && ` (y ${k.cancelados} ${k.cancelados === 1 ? "cancelado" : "cancelados"})`}
          </dd>
        </div>
      </dl>
      {k.nota && <p className="presupuesto-nota">{k.nota}</p>}
      <p className="exp-cierre">Un corte cerrado ya no cambia: sus cobros no se cancelan y no recibe otros.</p>
    </article>
  );
}
