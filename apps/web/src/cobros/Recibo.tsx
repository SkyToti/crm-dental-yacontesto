/**
 * El recibo de un cobro (F2.4): un recibo simple, sin factura (CFDI), que se imprime tal cual («Imprimir» deja en el papel
 * solo el recibo). Dice la clínica, la sucursal, el folio, cuándo, a quién, cuánto, cómo, a qué se abonó, quién lo recibió
 * y el saldo de hoy. Un cobro cancelado se queda, con quién lo canceló y por qué, y su recibo lo dice. Lo cancelan recepción
 * y el dueño, con su motivo, mientras su corte siga abierto (si ya se cerró, la base lo dice).
 */
import { useState, type FormEvent } from "react";
import { nombreDelMetodo, pesos } from "@crm/dominio/dinero";
import type { Cliente } from "../supabase";
import type { Sucursal } from "../sesion/donde";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import type { DatosAviso } from "../ui/Aviso";
import { fechaHora } from "../expediente/logica";
import { cancelarPago, type Cobro } from "./datos";
import { saldoEnPalabras } from "./logica";

interface Props {
  supabase: Cliente;
  empresa: string;
  sucursales: readonly Sucursal[];
  zona: string;
  paciente: string;
  cobro: Cobro;
  /** el saldo de hoy del paciente, en centavos; null si no se sabe todavía */
  saldo: number | null;
  puedeCancelar: boolean;
  alCambiar: () => void;
  avisar: (aviso: DatosAviso) => void;
}

export default function Recibo({ supabase, empresa, sucursales, zona, paciente, cobro: c, saldo, puedeCancelar, alCambiar, avisar }: Props) {
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const sucursal = sucursales.find((s) => s.id === c.sucursal_id)?.nombre ?? "Otra sucursal";

  async function cancelar(e: FormEvent) {
    e.preventDefault();
    if (!motivo.trim()) {
      setError("Escribe por qué se cancela: se queda en el recibo y en la bitácora.");
      return;
    }
    setEnviando(true);
    setError(null);
    marcarUso();
    try {
      await cancelarPago(supabase, c.id, motivo.trim());
      avisar({ texto: `Se canceló el cobro de ${pesos(c.monto)} (folio ${c.folio}). Se queda a la vista, con su motivo.` });
      alCambiar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <article className="exp-hoja recibo" aria-label={`Recibo, folio ${c.folio}`} data-cancelado={c.cancelado_en ? true : undefined}>
      <header className="exp-hoja-cabeza">
        <p className="exp-carta-clinica">
          {empresa} · {sucursal}
        </p>
        <h2 className="exp-hoja-titulo">Recibo de pago</h2>
        <p className="exp-hoja-meta">
          Folio {c.folio} de {sucursal} · {fechaHora(c.recibido_en, zona)}
        </p>
      </header>
      {c.cancelado_en && (
        <p className="recibo-cancelado" role="status">
          Cancelado el {fechaHora(c.cancelado_en, zona)}
          {c.cancelo && ` por ${c.cancelo}`}: {c.motivo_cancelacion}
        </p>
      )}
      <p className="recibo-monto">{pesos(c.monto)}</p>
      <dl className="exp-campos">
        <div>
          <dt>Recibimos de</dt>
          <dd>{paciente}</dd>
        </div>
        <div>
          <dt>Forma de pago</dt>
          <dd>
            {nombreDelMetodo(c.metodo)}
            {c.referencia && ` · ${c.referencia}`}
          </dd>
        </div>
        <div>
          <dt>Concepto</dt>
          <dd>{c.presupuesto_id ? "Abono a su presupuesto de tratamiento" : "A cuenta"}</dd>
        </div>
        <div>
          <dt>Recibió</dt>
          <dd>{c.recibio}</dd>
        </div>
        {saldo !== null && (
          <div>
            <dt>Su saldo hoy</dt>
            <dd>{saldoEnPalabras(saldo).texto}</dd>
          </div>
        )}
      </dl>
      <p className="exp-cierre">Recibo simple: no es un comprobante fiscal (CFDI). Un cobro no se borra; si hubo un error, se cancela con su motivo.</p>
      <div className="formulario-acciones recibo-acciones">
        <button type="button" className="boton boton-principal" onClick={() => window.print()}>
          Imprimir
        </button>
        {puedeCancelar && !c.cancelado_en && !cancelando && (
          <button type="button" className="boton" onClick={() => setCancelando(true)}>
            Cancelar este cobro
          </button>
        )}
      </div>
      {cancelando && !c.cancelado_en && (
        <form className="exp-cerrar recibo-acciones" onSubmit={cancelar} noValidate aria-label="Cancelar el cobro">
          <Campo
            etiqueta="¿Por qué se cancela?"
            ayuda="Se queda en el recibo y en la bitácora. Solo se cancela mientras el corte de la caja siga abierto."
            error={error ?? undefined}
            entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
          />
          <div className="formulario-acciones">
            <button className="boton boton-principal" type="submit" disabled={enviando}>
              {enviando ? "Cancelando…" : "Cancelar el cobro"}
            </button>
            <button className="boton" type="button" onClick={() => setCancelando(false)} disabled={enviando}>
              No, dejarlo
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
