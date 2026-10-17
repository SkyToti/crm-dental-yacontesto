/**
 * Los servicios (F2.1): su nombre, cuánto dura y cuánto cuesta, en pesos (numeric en la base: el dinero no se redondea
 * solo). La cita nueva los ofrece con su duración y su precio. Nada se borra: un servicio que ya no se da se archiva, y su
 * historia (las citas que lo llevan) se queda. Desde F2.2 la recepcionista de WhatsApp los lee del CRM en cada mensaje
 * (docs/decisiones/0015): el precio que se cambia aquí lo dice desde el siguiente.
 */
import { useState, type FormEvent } from "react";
import { revisarServicio } from "@crm/dominio/clinica";
import { duracion, pesos } from "../agenda/logica";
import { Campo } from "../sesion/Acceso";
import type { Contexto } from "./Configuracion";
import { archivarServicio, cambiarServicio, darDeAltaServicio, type ServicioDeLaClinica } from "./datos";

export default function Servicios({ ctx }: { ctx: Contexto }) {
  const [editando, setEditando] = useState<string | null>(null);
  const servicios = [...ctx.clinica.servicios].sort((a, b) => Number(b.activo) - Number(a.activo));

  async function archivar(s: ServicioDeLaClinica) {
    const problema = await archivarServicio(ctx.supabase, s.id, !s.activo);
    if (problema) return ctx.hecho(problema);
    ctx.hecho(s.activo ? `Listo: ${s.nombre} quedó archivado; la cita nueva ya no lo ofrece.` : `Listo: ${s.nombre} se ofrece otra vez.`, () =>
      archivarServicio(ctx.supabase, s.id, s.activo),
    );
  }

  return (
    <div className="conf-dos">
      <section aria-label="Tus servicios">
        {servicios.length === 0 ? (
          <p className="conf-vacio">Todavía no hay servicios. Da de alta el primero: la cita nueva lo ofrecerá con su duración y su precio.</p>
        ) : (
          <ul className="conf-lista">
            {servicios.map((s) => (
              <li key={s.id} className="conf-renglon" data-archivado={!s.activo || undefined} data-elegido={s.id === editando || undefined}>
                <span className="conf-nombre">{s.nombre}</span>
                <span className="conf-botones">
                  {s.activo && (
                    <button type="button" className="boton conf-boton" onClick={() => setEditando(s.id)} aria-label={`Cambiar ${s.nombre}`}>
                      Cambiar
                    </button>
                  )}
                  <button type="button" className="boton conf-boton" onClick={() => void archivar(s)} aria-label={`${s.activo ? "Archivar" : "Reactivar"} ${s.nombre}`}>
                    {s.activo ? "Archivar" : "Reactivar"}
                  </button>
                </span>
                <span className="conf-detalle">
                  {duracion(s.duracion_min)} · {pesos(s.precio)}
                  {!s.activo && " · archivado"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <FormServicio key={editando ?? "nuevo"} ctx={ctx} servicio={ctx.clinica.servicios.find((s) => s.id === editando) ?? null} alTerminar={() => setEditando(null)} />
    </div>
  );
}

function FormServicio({ ctx, servicio, alTerminar }: { ctx: Contexto; servicio: ServicioDeLaClinica | null; alTerminar: () => void }) {
  const [nombre, setNombre] = useState(servicio?.nombre ?? "");
  const [minutos, setMinutos] = useState(servicio ? String(servicio.duracion_min) : "");
  const [precio, setPrecio] = useState(servicio ? servicio.precio.toFixed(2) : "");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = revisarServicio({ nombre, duracion: minutos, precio });
    if (!r.ok) return setErrores(r.errores);
    setErrores({});
    setEnviando(true);
    const problema = servicio ? await cambiarServicio(ctx.supabase, servicio.id, r.datos) : await darDeAltaServicio(ctx.supabase, ctx.empresa, r.datos);
    setEnviando(false);
    if (problema) return setErrores({ general: problema });
    const dicho = `${r.datos.nombre}: ${duracion(r.datos.duracion_min)}, ${pesos(Number(r.datos.precio))}`;
    if (servicio) {
      const antes = { nombre: servicio.nombre, duracion_min: servicio.duracion_min, precio: servicio.precio.toFixed(2) };
      ctx.hecho(`Listo: ${dicho}. La cita nueva ya lo ofrece así.`, () => cambiarServicio(ctx.supabase, servicio.id, antes));
    } else {
      ctx.hecho(`Listo: ${dicho}. La cita nueva ya lo ofrece.`);
      setNombre("");
      setMinutos("");
      setPrecio("");
    }
    alTerminar();
  }

  return (
    <form className="formulario conf-tarjeta" onSubmit={guardar} noValidate aria-labelledby="conf-servicio-titulo">
      <h2 className="alta-titulo" id="conf-servicio-titulo">
        {servicio ? `Cambiar ${servicio.nombre}` : "Dar de alta un servicio"}
      </h2>
      <Campo
        etiqueta="Nombre"
        error={errores.nombre}
        entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      />
      <div className="conf-par">
        <Campo
          etiqueta="Dura (minutos)"
          error={errores.duracion}
          entrada={(p) => <input {...p} className="campo-entrada" inputMode="numeric" autoComplete="off" value={minutos} onChange={(e) => setMinutos(e.target.value)} />}
        />
        <Campo
          etiqueta="Precio (pesos)"
          error={errores.precio}
          entrada={(p) => <input {...p} className="campo-entrada" inputMode="decimal" autoComplete="off" value={precio} onChange={(e) => setPrecio(e.target.value)} />}
        />
      </div>
      <p className="campo-ayuda">
        Si tienes la recepcionista de WhatsApp, dice este precio y esta duración desde el siguiente mensaje. Los presupuestos que ya se armaron se quedan con el precio
        de cuando se armaron.
      </p>
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : servicio ? "Guardar" : "Dar de alta"}
        </button>
        {servicio && (
          <button type="button" className="boton" onClick={alTerminar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
