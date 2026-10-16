/**
 * El aviso de privacidad de la clínica (F2.1; lo abierto de F2.0, decisión 0013): el dueño cambia su enlace, con la misma
 * regla que la plantilla y la base (https, completo y sin espacios). No lo puede quitar: la clínica lo necesita para
 * recabar datos (LFPDPPP, arts. 14 a 16), y la base no lo deja vacío. Recepción lo ve arriba del alta de un paciente. El
 * texto es de la clínica y lo revisa su abogado (D5 del plan de la fase 2).
 */
import { useState, type FormEvent } from "react";
import { revisarAviso } from "@crm/dominio/clinica";
import { Campo } from "../sesion/Acceso";
import type { Contexto } from "./Configuracion";
import { cambiarAviso } from "./datos";

export default function AvisoDePrivacidad({ ctx }: { ctx: Contexto }) {
  const actual = ctx.clinica.aviso;
  const [enlace, setEnlace] = useState(actual ?? "");
  const [error, setError] = useState<string | undefined>(undefined);
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = revisarAviso(enlace);
    if (!r.ok) return setError(r.errores.aviso);
    if (r.datos === actual) return setError(undefined);
    setError(undefined);
    setEnviando(true);
    const problema = await cambiarAviso(ctx.supabase, ctx.empresa, r.datos);
    setEnviando(false);
    if (problema) return setError(problema);
    ctx.hecho("Listo: recepción ya ve el enlace nuevo arriba del alta de un paciente.", actual ? () => cambiarAviso(ctx.supabase, ctx.empresa, actual) : undefined);
  }

  return (
    <div className="conf-dos">
      <section aria-label="El aviso de hoy" className="conf-aviso">
        <p className="conf-nombre">{actual ? "Lo que ve recepción hoy" : "Tu clínica todavía no tiene aviso"}</p>
        {actual ? (
          <>
            <p className="conf-enlace">{actual}</p>
            <a className="boton" href={actual} target="_blank" rel="noopener noreferrer">
              Abrir el aviso
            </a>
          </>
        ) : (
          <p className="conf-detalle">Sin él, recepción no tiene qué mostrarle al paciente al darlo de alta. Pon su enlace aquí.</p>
        )}
        <p className="conf-detalle">El texto del aviso es de tu clínica y lo revisa su abogado. Aquí va solo su enlace, para que recepción lo tenga a la mano.</p>
      </section>
      <form className="formulario conf-tarjeta" onSubmit={guardar} noValidate aria-labelledby="conf-aviso-titulo">
        <h2 className="alta-titulo" id="conf-aviso-titulo">
          {actual ? "Cambiar el enlace" : "Poner el enlace"}
        </h2>
        <Campo
          etiqueta="Enlace del aviso de privacidad"
          error={error}
          ayuda="Empieza con https://. Puede ser una página de tu sitio o un archivo compartido."
          entrada={(p) => <input {...p} className="campo-entrada" type="url" inputMode="url" autoComplete="off" maxLength={500} value={enlace} onChange={(e) => setEnlace(e.target.value)} />}
        />
        <div className="formulario-acciones">
          <button className="boton boton-principal" type="submit" disabled={enviando}>
            {enviando ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  );
}
