/**
 * La historia clínica odontológica, por secciones (NOM-013-SSA2-2015, 9.2; subfase 1.6). Los once apartados en el orden
 * de la norma, cada uno con su numeral, lo que tiene y quién lo escribió. El doctor llena o corrige una sección a la vez
 * y la guarda: la base la agrega como versión nueva (la de antes no se pierde). Si otro doctor la guardó mientras tanto,
 * la base contesta que cambió y la sección se vuelve a cargar.
 */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { faltantes, limpiarSeccion, resumenDeSeccion, SECCIONES, seccionDe, type ClaveHistoria } from "@crm/dominio/historia";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import { ErrorDelExpediente, guardarSeccion, leerHistoria, type VersionSeccion } from "./datos";
import type { ContextoExpediente } from "./Expediente";
import { fechaHora } from "./logica";

export default function Historia({ ctx }: { ctx: ContextoExpediente }) {
  const [versiones, setVersiones] = useState<Map<ClaveHistoria, VersionSeccion> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<ClaveHistoria | null>(null);

  const cargar = useCallback(async () => {
    try {
      const v = await leerHistoria(ctx.supabase, ctx.paciente.id);
      setVersiones(new Map(v.map((x) => [x.seccion, x])));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [ctx.supabase, ctx.paciente.id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const falta = versiones ? faltantes([...versiones.keys()]) : [];
  return (
    <div className="exp-historia">
      <p className="exp-cuenta" aria-live="polite">
        {versiones === null
          ? "Abriendo la historia clínica…"
          : falta.length === 0
            ? "Los once apartados tienen algo guardado."
            : `${SECCIONES.length - falta.length} de ${SECCIONES.length} apartados guardados. Faltan: ${falta.map((s) => s.titulo.toLowerCase()).join(", ")}.`}
      </p>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      {versiones && (
        <ol className="exp-secciones">
          {SECCIONES.map((s) => {
            const v = versiones.get(s.clave);
            return (
              <li key={s.clave} className="exp-seccion" data-abierta={editando === s.clave || undefined}>
                <div className="exp-seccion-cabeza">
                  <h2 className="exp-seccion-titulo">
                    {s.titulo} <span className="exp-numeral">NOM-013, {s.numeral}</span>
                  </h2>
                  {ctx.miFicha && editando !== s.clave && (
                    <button type="button" className="boton exp-seccion-boton" onClick={() => setEditando(s.clave)} aria-label={`${v ? "Corregir" : "Llenar"}: ${s.titulo}`}>
                      {v ? "Corregir" : "Llenar"}
                    </button>
                  )}
                </div>
                {editando === s.clave ? (
                  <EditorSeccion
                    ctx={ctx}
                    clave={s.clave}
                    version={v ?? null}
                    alGuardar={async () => {
                      setEditando(null);
                      await cargar();
                    }}
                    alCambio={() => void cargar()}
                    alCancelar={() => setEditando(null)}
                  />
                ) : (
                  <>
                    <p className="exp-seccion-resumen">{v ? resumenDeSeccion(s.clave, v.datos) : "Sin guardar todavía."}</p>
                    {v && (
                      <p className="exp-seccion-meta">
                        Versión {v.version} · {ctx.personas.get(v.escrita_por) ?? "Doctor"} · {fechaHora(v.escrita_en, ctx.sucursal.zona_horaria)}
                      </p>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

interface PropsEditor {
  ctx: ContextoExpediente;
  clave: ClaveHistoria;
  version: VersionSeccion | null;
  alGuardar: () => Promise<void>;
  /** alguien más la guardó: hay que volver a leerla */
  alCambio: () => void;
  alCancelar: () => void;
}

function EditorSeccion({ ctx, clave, version, alGuardar, alCambio, alCancelar }: PropsEditor) {
  const seccion = seccionDe(clave);
  const [valores, setValores] = useState<Record<string, string>>(() => ({ ...(version?.datos ?? {}) }));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = limpiarSeccion(clave, valores);
    if (!r.ok) return setErrores(r.errores);
    setErrores({});
    setGeneral(null);
    setEnviando(true);
    marcarUso();
    try {
      const nueva = await guardarSeccion(ctx.supabase, ctx.paciente.id, clave, r.datos, version?.version ?? 0);
      ctx.avisar({
        texto: nueva > 1 ? `Se guardó «${seccion.titulo}» (versión ${nueva}). La de antes se conserva.` : `Se guardó «${seccion.titulo}».`,
      });
      await alGuardar();
    } catch (err) {
      setGeneral((err as Error).message);
      if (err instanceof ErrorDelExpediente && err.codigo === "40001") alCambio();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="exp-seccion-editor" onSubmit={guardar} noValidate aria-label={seccion.titulo}>
      <div className="exp-seccion-campos">
        {seccion.campos.map((c) => (
          <Campo
            key={c.clave}
            etiqueta={c.etiqueta}
            error={errores[c.clave]}
            {...(c.ayuda && { ayuda: c.ayuda })}
            entrada={(p) =>
              c.tipo === "opciones" ? (
                <select {...p} className="campo-entrada" value={valores[c.clave] ?? ""} onChange={(e) => setValores({ ...valores, [c.clave]: e.target.value })}>
                  <option value="">Sin dato</option>
                  {c.opciones?.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : c.tipo === "parrafo" ? (
                <textarea {...p} className="campo-entrada exp-parrafo" rows={3} value={valores[c.clave] ?? ""} onChange={(e) => setValores({ ...valores, [c.clave]: e.target.value })} />
              ) : (
                <input {...p} className="campo-entrada" autoComplete="off" value={valores[c.clave] ?? ""} onChange={(e) => setValores({ ...valores, [c.clave]: e.target.value })} />
              )
            }
          />
        ))}
      </div>
      {general && (
        <p className="campo-error" role="alert">
          {general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar la sección"}
        </button>
        <button className="boton" type="button" onClick={alCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
