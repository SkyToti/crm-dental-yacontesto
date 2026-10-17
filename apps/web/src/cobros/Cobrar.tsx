/**
 * Cobrar un abono (F2.4): recepción o el dueño, en la sucursal donde están. En efectivo, con tarjeta (con la autorización
 * o los últimos 4 dígitos, nunca el número completo) o por transferencia (con su clave de rastreo), a cuenta o a un
 * presupuesto aceptado. El folio, el corte y quién lo recibió los pone la base. Guardado, se ve su recibo.
 */
import { useId, useState, type FormEvent } from "react";
import { METODOS, centavosDe, pesos, revisarCobro, type Metodo } from "@crm/dominio/dinero";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import { Elegir } from "../ui/Elegir";
import { fecha, fechaHora } from "../expediente/logica";
import type { ContextoCuenta } from "./Cuenta";
import { registrarPago, type Presupuesto } from "./datos";
import { metodoEnFrase, seConfunden } from "./logica";

interface Props {
  ctx: ContextoCuenta;
  aceptados: Presupuesto[];
  /** a qué presupuesto, de entrada; null, a cuenta */
  inicial: string | null;
  alCobrar: (id: string) => void;
  alCancelar: () => void;
}

export default function Cobrar({ ctx, aceptados, inicial, alCobrar, alCancelar }: Props) {
  const grupo = useId();
  const [monto, setMonto] = useState("");
  const [metodo, setMetodo] = useState<Metodo>("efectivo");
  const [referencia, setReferencia] = useState("");
  const [presupuesto, setPresupuesto] = useState<string>(inicial ?? "");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const zona = ctx.sucursal.zona_horaria;
  const elegido = aceptados.find((p) => p.id === presupuesto);
  const confusos = seConfunden(aceptados, (p) => fecha(p.creado_en, zona));

  async function cobrar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    const r = revisarCobro({ monto, metodo, referencia: metodo === "efectivo" ? "" : referencia, presupuesto: presupuesto || null });
    setErrores(r.ok ? {} : r.errores);
    if (!r.ok) return;
    setEnviando(true);
    marcarUso();
    try {
      const { id, folio } = await registrarPago(ctx.supabase, {
        paciente: ctx.paciente.id,
        sucursal: ctx.sucursal.id,
        monto: r.datos.monto,
        metodo: r.datos.metodo,
        referencia: r.datos.referencia,
        presupuesto: r.datos.presupuesto,
      });
      ctx.avisar({ texto: `Se cobraron ${pesos(centavosDe(r.datos.monto) ?? 0)} ${metodoEnFrase(r.datos.metodo)} (folio ${folio}).` });
      alCobrar(id);
    } catch (err) {
      setGeneral((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="exp-hoja exp-editor cobrar" onSubmit={cobrar} noValidate aria-label="Cobrar">
      <header className="exp-hoja-cabeza">
        <h2 className="exp-hoja-titulo">Cobrar</h2>
        <p className="exp-hoja-meta">
          En {ctx.sucursal.nombre}, a {ctx.paciente.nombre}. Entra al corte de caja de hoy de esta sucursal.
        </p>
      </header>
      <Campo
        etiqueta="Cuánto paga"
        error={errores.monto}
        ayuda="En pesos, como 500 o 1,250.50."
        entrada={(p) => <input {...p} className="campo-entrada cobrar-monto" inputMode="decimal" autoComplete="off" placeholder="0.00" value={monto} onChange={(e) => setMonto(e.target.value)} />}
      />
      <fieldset className="cobrar-metodos">
        <legend className="campo-etiqueta">Cómo paga</legend>
        <div className="exp-quien" role="radiogroup" aria-label="Cómo paga">
          {METODOS.map((m) => (
            <label key={m.metodo} className="opcion">
              <input type="radio" name={grupo} checked={metodo === m.metodo} onChange={() => setMetodo(m.metodo)} />
              <span>{m.nombre}</span>
            </label>
          ))}
        </div>
        {errores.metodo && (
          <span className="campo-error" role="alert">
            {errores.metodo}
          </span>
        )}
      </fieldset>
      {metodo !== "efectivo" && (
        <Campo
          etiqueta={metodo === "tarjeta" ? "Autorización o últimos 4 dígitos (opcional)" : "Clave de rastreo (opcional)"}
          error={errores.referencia}
          {...(metodo === "tarjeta" && { ayuda: "Nunca el número completo de la tarjeta." })}
          entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" maxLength={60} value={referencia} onChange={(e) => setReferencia(e.target.value)} />}
        />
      )}
      <Elegir etiqueta="A qué presupuesto se abona" value={presupuesto} onChange={(e) => setPresupuesto(e.target.value)}>
        <option value="">Ninguno: a cuenta</option>
        {aceptados.map((p) => (
          <option key={p.id} value={p.id}>
            {(confusos.has(p.id) ? fechaHora : fecha)(p.creado_en, zona)} · {pesos(p.total)}
          </option>
        ))}
      </Elegir>
      {elegido && (
        <p className="campo-ayuda">
          Abonado: {pesos(elegido.pagado)} · {elegido.total > elegido.pagado ? `le faltan ${pesos(elegido.total - elegido.pagado)}` : "ya está pagado"}
        </p>
      )}
      {general && (
        <p className="campo-error" role="alert">
          {general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Cobrando…" : "Cobrar"}
        </button>
        <button className="boton" type="button" onClick={alCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
