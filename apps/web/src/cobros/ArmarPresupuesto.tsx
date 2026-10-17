/**
 * Armar un presupuesto (F2.4): el dueño o un doctor eligen los servicios del catálogo, cada uno en una pieza (FDI) o en
 * toda la boca, con su descuento en pesos o en porcentaje. El precio es el del catálogo: lo copia la base al guardar, y
 * aquí solo se enseña. Uno propuesto se vuelve a armar con la versión que se vio; si alguien más lo guardó antes, la base
 * contesta y se vuelve a leer.
 */
import { useMemo, useState, type FormEvent } from "react";
import { aTexto, pesos, revisarPartida } from "@crm/dominio/dinero";
import { esPiezaFDI, nombrePieza } from "@crm/dominio/odontograma";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import { Elegir } from "../ui/Elegir";
import type { ContextoCuenta } from "./Cuenta";
import { guardarPresupuesto, type PartidaParaGuardar, type Presupuesto } from "./datos";
import { descuentoEscrito, totalDelArmado } from "./logica";

interface Renglon {
  clave: number;
  servicio: string;
  pieza: string;
  descuento: string;
}

interface Props {
  ctx: ContextoCuenta;
  /** el presupuesto propuesto que se vuelve a armar; null, uno nuevo */
  actual: Presupuesto | null;
  alGuardar: (id: string) => void;
  alCancelar: () => void;
}

let siguiente = 0;
const renglonVacio = (): Renglon => ({ clave: ++siguiente, servicio: "", pieza: "", descuento: "" });

export default function ArmarPresupuesto({ ctx, actual, alGuardar, alCancelar }: Props) {
  const [renglones, setRenglones] = useState<Renglon[]>(() =>
    actual
      ? actual.partidas.map((x) => ({ clave: ++siguiente, servicio: x.servicio_id, pieza: x.pieza ? String(x.pieza) : "", descuento: x.descuento ? aTexto(x.descuento) : "" }))
      : [renglonVacio()],
  );
  const [nota, setNota] = useState(actual?.nota ?? "");
  const [errores, setErrores] = useState<Record<number, Record<string, string>>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const precioDe = useMemo(() => new Map(ctx.catalogo.map((s) => [s.id, s.precio])), [ctx.catalogo]);
  const total = totalDelArmado(renglones, precioDe);

  const cambiar = (clave: number, campo: keyof Omit<Renglon, "clave">, valor: string) =>
    setRenglones((rs) => rs.map((r) => (r.clave === clave ? { ...r, [campo]: valor } : r)));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    const nuevos: Record<number, Record<string, string>> = {};
    const partidas: PartidaParaGuardar[] = [];
    for (const r of renglones) {
      const precio = precioDe.get(r.servicio) ?? 0;
      const descuento = descuentoEscrito(r.descuento, precio);
      const revision = revisarPartida(
        { servicio: r.servicio, pieza: r.pieza, descuento: descuento === null ? r.descuento : aTexto(descuento) },
        precio,
      );
      if (revision.ok) partidas.push(revision.datos);
      else nuevos[r.clave] = revision.errores;
    }
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;
    if (!partidas.length) {
      setGeneral("Agrega al menos un servicio.");
      return;
    }
    setEnviando(true);
    marcarUso();
    try {
      const { id } = await guardarPresupuesto(ctx.supabase, {
        id: actual?.id ?? null,
        paciente: ctx.paciente.id,
        sucursal: actual?.sucursal_id ?? ctx.sucursal.id,
        partidas,
        nota: nota.trim() || null,
        version: actual?.version ?? null,
      });
      ctx.avisar({ texto: actual ? "Se volvió a armar el presupuesto." : `Quedó propuesto un presupuesto de ${pesos(total.total)}.` });
      alGuardar(id);
    } catch (err) {
      setGeneral((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="exp-hoja exp-editor armar" onSubmit={guardar} noValidate aria-label={actual ? "Volver a armar el presupuesto" : "Nuevo presupuesto"}>
      <header className="exp-hoja-cabeza">
        <h2 className="exp-hoja-titulo">{actual ? "Volver a armar el presupuesto" : "Nuevo presupuesto"}</h2>
        <p className="exp-hoja-meta">
          Los precios son los del catálogo de la clínica. El descuento va en pesos (150) o en porcentaje (10%). La pieza, en notación FDI; vacía, toda la boca.
        </p>
      </header>
      <ol className="armar-renglones" aria-label="Servicios del presupuesto">
        {renglones.map((r, i) => {
          const precio = precioDe.get(r.servicio);
          const err = errores[r.clave] ?? {};
          const pieza = /^\d{2}$/.test(r.pieza.trim()) && esPiezaFDI(Number(r.pieza)) ? nombrePieza(Number(r.pieza)) : null;
          return (
            <li key={r.clave} className="armar-renglon">
              <Elegir etiqueta={`Servicio ${i + 1}`} value={r.servicio} onChange={(e) => cambiar(r.clave, "servicio", e.target.value)} aria-invalid={err.servicio ? true : undefined}>
                <option value="">Elige un servicio…</option>
                {ctx.catalogo.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre} · {pesos(s.precio)}
                  </option>
                ))}
              </Elegir>
              <Campo
                etiqueta="Pieza"
                error={err.pieza}
                ayuda={pieza ?? (r.pieza.trim() ? "Como 16 o 55" : "Toda la boca")}
                entrada={(p) => (
                  <input {...p} className="campo-entrada armar-pieza" inputMode="numeric" maxLength={2} autoComplete="off" value={r.pieza} onChange={(e) => cambiar(r.clave, "pieza", e.target.value)} />
                )}
              />
              <Campo
                etiqueta="Descuento"
                error={err.descuento}
                {...(precio !== undefined && { ayuda: `Precio: ${pesos(precio)}` })}
                entrada={(p) => (
                  <input {...p} className="campo-entrada armar-descuento" inputMode="decimal" autoComplete="off" placeholder="0" value={r.descuento} onChange={(e) => cambiar(r.clave, "descuento", e.target.value)} />
                )}
              />
              {err.servicio && (
                <span className="campo-error armar-error" role="alert">
                  {err.servicio}
                </span>
              )}
              {renglones.length > 1 && (
                <button type="button" className="boton-texto armar-quitar" onClick={() => setRenglones((rs) => rs.filter((x) => x.clave !== r.clave))}>
                  Quitar
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" className="boton armar-otro" onClick={() => setRenglones((rs) => [...rs, renglonVacio()])} disabled={renglones.length >= 60}>
        Agregar otro servicio
      </button>
      <dl className="presupuesto-totales" aria-live="polite">
        <div>
          <dt>Subtotal</dt>
          <dd>{pesos(total.subtotal)}</dd>
        </div>
        <div>
          <dt>Descuento</dt>
          <dd>− {pesos(total.descuento)}</dd>
        </div>
        <div className="presupuesto-gran-total">
          <dt>Total</dt>
          <dd>{pesos(total.total)}</dd>
        </div>
      </dl>
      <Campo
        etiqueta="Condiciones (opcional)"
        ayuda="Por ejemplo, cuánto tiempo vale o cómo se paga."
        entrada={(p) => <textarea {...p} className="campo-entrada exp-parrafo" rows={2} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} />}
      />
      {general && (
        <p className="campo-error" role="alert">
          {general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar el presupuesto"}
        </button>
        <button className="boton" type="button" onClick={alCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
