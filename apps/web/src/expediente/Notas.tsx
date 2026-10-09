/**
 * Las notas de evolución (NOM-013-SSA2-2015, 9.3; subfase 1.6). La lista va de la más reciente a la más vieja, con sus
 * adendas debajo; a la derecha, la nota que se lee o el borrador que se escribe. El doctor guarda su borrador cuantas
 * veces quiera; para cerrarlo vuelve a teclear su código (y, si está, el paciente o su representante firma con el dedo).
 * Cerrada ya no cambia, ni por SQL: se corrige con una adenda. El borrador de otro no se ve, ni el dueño.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CAMPOS_NOTA, faltaParaCerrar, firmanteSugerido, limpiarNota } from "@crm/dominio/expediente";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import type { ManejoFirma } from "../ui/Firma";
import { CampoCodigo } from "./CampoCodigo";
import { cerrarNota, descartarNota, editarNota, escribirNota, identificarse, leerNotas, subirFirma, type NotaLeida } from "./datos";
import type { ContextoExpediente } from "./Expediente";
import Firmante, { type DatosFirmante } from "./Firmante";
import ImagenFirma from "./ImagenFirma";
import { enOrden, fechaHora, nombreDeDoctor, resumenDeNota } from "./logica";

/**
 * Lo que se ve a la derecha. `clave` es la del editor que la escribió: una nota nueva se queda con la suya al guardarse
 * por primera vez, para que React no cambie de editor cuando llega la lista (ver «El editor», abajo).
 */
type Elegida = { tipo: "nota"; id: string; clave?: string } | { tipo: "nueva"; adendaDe: string | null } | null;

export default function Notas({ ctx }: { ctx: ContextoExpediente }) {
  const [notas, setNotas] = useState<NotaLeida[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elegida, setElegida] = useState<Elegida>(null);
  const zona = ctx.sucursal.zona_horaria;

  // Solo vale la lectura más reciente: una que salió antes y llega después (con la red de la clínica) no pisa a la nueva,
  // ni revive como borrador una nota que ya se cerró
  const vuelta = useRef(0);
  const cargar = useCallback(
    async (enfocar?: string | null, clave?: string) => {
      const esta = ++vuelta.current;
      try {
        const leidas = await leerNotas(ctx.supabase, ctx.paciente.id);
        if (esta !== vuelta.current) return;
        setNotas(leidas);
        setError(null);
        if (enfocar !== undefined) setElegida(enfocar ? { tipo: "nota", id: enfocar, ...(clave && { clave }) } : null);
      } catch (e) {
        if (esta === vuelta.current) setError((e as Error).message);
      }
    },
    [ctx.supabase, ctx.paciente.id],
  );
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const grupos = notas ? enOrden(notas) : [];
  const nota = elegida?.tipo === "nota" ? (notas?.find((n) => n.id === elegida.id) ?? null) : null;
  const notaDe = (id: string | null) => (id ? (notas?.find((n) => n.id === id) ?? null) : null);
  const cerradas = notas?.filter((n) => n.estado === "cerrada").length ?? 0;

  // El editor: uno solo, en un solo lugar, con una clave que no cambia cuando la nota nueva se guarda por primera vez.
  // Si cambiara (antes eran dos editores, el de la nueva y el del borrador), al llegar la lista React montaría otro y se
  // perdería lo que la doctora hizo mientras llegaba: abrir «Cerrar la nota…», la firma a medio trazo, lo tecleado. Lo
  // encontró el guion del día (1.7) contra la vista previa.
  const editor =
    elegida?.tipo === "nueva"
      ? { clave: `nueva-${elegida.adendaDe ?? ""}`, nota: null, adendaDe: notaDe(elegida.adendaDe) }
      : nota?.estado === "borrador"
        ? { clave: (elegida?.tipo === "nota" && elegida.clave) || nota.id, nota, adendaDe: notaDe(nota.adenda_de) }
        : null;

  const fila = (n: NotaLeida, adenda: boolean) => (
    <button
      type="button"
      className="exp-fila"
      data-abierta={(elegida?.tipo === "nota" && elegida.id === n.id) || undefined}
      data-borrador={n.estado === "borrador" || undefined}
      onClick={() => setElegida((e) => (e?.tipo === "nota" && e.id === n.id ? e : { tipo: "nota", id: n.id }))}
    >
      <span className="exp-fila-titulo">
        {adenda && "Adenda · "}
        {resumenDeNota(n)}
      </span>
      <span className="exp-fila-meta">
        {fechaHora(n.cerrada_en ?? n.creada_en, zona)} · {nombreDeDoctor(ctx.doctores, n.doctor_id)} ·{" "}
        {n.estado === "borrador" ? "Tu borrador" : n.firmas.length ? "Cerrada, con firma" : "Cerrada"}
      </span>
    </button>
  );

  return (
    <div className="exp-dos">
      <div className="exp-lista-col">
        <div className="exp-lista-cabeza">
          <p className="exp-cuenta" aria-live="polite">
            {notas === null ? "Abriendo las notas…" : cerradas === 0 ? "Todavía no tiene notas cerradas." : `${cerradas} ${cerradas === 1 ? "nota cerrada" : "notas cerradas"}`}
          </p>
          {ctx.miFicha && (
            <button type="button" className="boton boton-principal" onClick={() => setElegida({ tipo: "nueva", adendaDe: null })}>
              Nueva nota
            </button>
          )}
        </div>
        {error && (
          <p className="campo-error" role="alert">
            {error}
          </p>
        )}
        <ul className="exp-lista" aria-label="Notas de evolución">
          {grupos.map(({ nota: n, adendas }) => (
            <li key={n.id}>
              {fila(n, false)}
              {adendas.length > 0 && (
                <ul className="exp-adendas" aria-label="Sus adendas">
                  {adendas.map((a) => (
                    <li key={a.id}>{fila(a, true)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="exp-derecha">
        {elegida === null && (
          <div className="exp-hoja exp-hoja-vacia">
            <p>{ctx.miFicha ? "Elige una nota para leerla, o empieza una nueva." : "Elige una nota para leerla."}</p>
          </div>
        )}
        {editor && (
          <EditorNota
            key={editor.clave}
            ctx={ctx}
            nota={editor.nota}
            adendaDe={editor.adendaDe}
            alGuardar={(id) => void cargar(id, editor.clave)}
            alSalir={(habiaBorrador) => (habiaBorrador ? void cargar(null) : setElegida(null))}
          />
        )}
        {nota && nota.estado === "cerrada" && (
          <VerNota key={nota.id} ctx={ctx} nota={nota} adendaDe={notaDe(nota.adenda_de)} alAdenda={() => setElegida({ tipo: "nueva", adendaDe: nota.id })} />
        )}
      </div>
    </div>
  );
}

// ── Leer una nota cerrada ────────────────────────────────────────────────────────────────────────────

function VerNota({ ctx, nota, adendaDe, alAdenda }: { ctx: ContextoExpediente; nota: NotaLeida; adendaDe: NotaLeida | null; alAdenda: () => void }) {
  const zona = ctx.sucursal.zona_horaria;
  const signos = ["tension_arterial", "frecuencia_cardiaca", "frecuencia_respiratoria", "temperatura"]
    .map((k) => nota.datos[k] && `${CAMPOS_NOTA.find((c) => c.clave === k)!.etiqueta}: ${nota.datos[k]}`)
    .filter(Boolean);
  return (
    <article className="exp-hoja" aria-label={`Nota del ${fechaHora(nota.creada_en, zona)}`}>
      <header className="exp-hoja-cabeza">
        <h2 className="exp-hoja-titulo">{adendaDe ? "Adenda" : "Nota de evolución"}</h2>
        <p className="exp-hoja-meta">
          {fechaHora(nota.creada_en, zona)} · {nombreDeDoctor(ctx.doctores, nota.doctor_id)}
          {adendaDe && ` · corrige la nota del ${fechaHora(adendaDe.creada_en, zona)}`}
        </p>
      </header>
      <dl className="exp-campos">
        {nota.datos.actividad && (
          <div>
            <dt>Actividad realizada</dt>
            <dd>{nota.datos.actividad}</dd>
          </div>
        )}
        <div>
          <dt>Evolución</dt>
          <dd>{nota.texto}</dd>
        </div>
        {signos.length > 0 && (
          <div>
            <dt>Signos vitales</dt>
            <dd>{signos.join(" · ")}</dd>
          </div>
        )}
        {(["diagnostico", "estudios", "tratamiento"] as const).map(
          (k) =>
            nota.datos[k] && (
              <div key={k}>
                <dt>{CAMPOS_NOTA.find((c) => c.clave === k)!.etiqueta}</dt>
                <dd>{nota.datos[k]}</dd>
              </div>
            ),
        )}
      </dl>
      {nota.firmas.length > 0 && (
        <div className="exp-firmas">
          {nota.firmas.map((f) => (
            <ImagenFirma key={f.id} supabase={ctx.supabase} firma={f} />
          ))}
        </div>
      )}
      <p className="exp-cierre">
        Cerrada el {fechaHora(nota.cerrada_en ?? nota.creada_en, zona)} por {nombreDeDoctor(ctx.doctores, nota.doctor_id)}, que se identificó con su
        código. {nota.firmas.length === 0 && "Sin firma del paciente."} Ya no cambia: si hay que corregirla, se le agrega una adenda.
      </p>
      {ctx.miFicha && !adendaDe && (
        <div className="agenda-ficha-acciones">
          <button type="button" className="agenda-accion" onClick={alAdenda}>
            Agregar una adenda
          </button>
        </div>
      )}
    </article>
  );
}

// ── Escribir y cerrar ────────────────────────────────────────────────────────────────────────────────

interface PropsEditor {
  ctx: ContextoExpediente;
  /** null: una nota nueva */
  nota: NotaLeida | null;
  /** si es una adenda, la nota cerrada que corrige */
  adendaDe: NotaLeida | null;
  alGuardar: (id: string) => void;
  /** al descartar o cancelar; `habiaBorrador`: ya se había guardado, así que hay que volver a leer la lista */
  alSalir: (habiaBorrador: boolean) => void;
}

function EditorNota({ ctx, nota, adendaDe, alGuardar, alSalir }: PropsEditor) {
  const [texto, setTexto] = useState(nota?.texto ?? "");
  const [datos, setDatos] = useState<Record<string, string>>(nota?.datos ?? {});
  const [id, setId] = useState<string | null>(nota?.id ?? null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [conFirma, setConFirma] = useState(true);
  const [firmante, setFirmante] = useState<DatosFirmante>(() => {
    const quien = firmanteSugerido(ctx.edad);
    return { quien, nombre: quien === "paciente" ? ctx.paciente.nombre : "", parentesco: "" };
  });
  const [codigo, setCodigo] = useState("");
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const firma = useRef<ManejoFirma>(null);

  /** Guarda el borrador (lo crea si es nuevo) y devuelve su id; null si algo falló (el error ya se ve) */
  async function guardar(): Promise<string | null> {
    const r = limpiarNota({ texto, datos });
    if (!r.ok) {
      setErrores(r.errores);
      return null;
    }
    setErrores({});
    try {
      if (id) {
        await editarNota(ctx.supabase, id, r.texto, r.datos);
        return id;
      }
      const nuevo = await escribirNota(ctx.supabase, ctx.paciente.id, ctx.sucursal.id, r.texto, r.datos, adendaDe?.id ?? null);
      setId(nuevo);
      return nuevo;
    } catch (e) {
      setGeneral((e as Error).message);
      return null;
    }
  }

  async function guardarBorrador(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    setEnviando(true);
    marcarUso();
    const guardada = await guardar();
    setEnviando(false);
    if (guardada) {
      ctx.avisar({ texto: "Se guardó el borrador. Solo tú lo ves hasta que lo cierres." });
      alGuardar(guardada);
    }
  }

  async function cerrar() {
    setGeneral(null);
    setErrorCodigo(null);
    const falta = faltaParaCerrar({ texto, datos });
    if (falta.length) return setGeneral(`Para cerrarla falta ${falta.join(" y ")}.`);
    const erroresFirma: Record<string, string> = {};
    let png: Blob | null = null;
    if (conFirma) {
      if (!firmante.nombre.trim()) erroresFirma.nombre = "Escribe el nombre de quien firma.";
      if (firmante.quien === "representante" && !firmante.parentesco.trim()) erroresFirma.parentesco = "Escribe su parentesco.";
      png = await firma.current?.png() ?? null;
      if (!png) erroresFirma.firma = "Falta la firma: que firme con el dedo en el recuadro, o quita la marca de que firma.";
    }
    if (codigo.length !== 6) erroresFirma.codigo = "Escribe los 6 dígitos de tu app.";
    if (Object.keys(erroresFirma).length) {
      setErrores(erroresFirma);
      if (erroresFirma.codigo) setErrorCodigo(erroresFirma.codigo);
      return;
    }
    setEnviando(true);
    marcarUso();
    try {
      const notaId = await guardar();
      if (!notaId) return;
      const problema = await identificarse(ctx.supabase, codigo);
      if (problema) {
        setErrorCodigo(problema);
        setCodigo("");
        return;
      }
      const subida = conFirma && png ? await subirFirma(ctx.supabase, ctx.empresa, ctx.paciente.id, png) : null;
      await cerrarNota(
        ctx.supabase,
        notaId,
        subida && {
          id: subida.id,
          huella: subida.huella,
          quien: firmante.quien,
          nombre: firmante.nombre.trim(),
          ...(firmante.quien === "representante" && { parentesco: firmante.parentesco.trim() }),
        },
      );
      ctx.avisar({ texto: "Se cerró la nota. Desde ahora no cambia: si hay que corregirla, se le agrega una adenda." });
      alGuardar(notaId);
    } catch (e) {
      setGeneral((e as Error).message);
      setCodigo("");
    } finally {
      setEnviando(false);
    }
  }

  async function descartar() {
    if (!id) return alSalir(false);
    setEnviando(true);
    try {
      await descartarNota(ctx.supabase, id);
      ctx.avisar({ texto: "Se descartó el borrador." });
      alSalir(true);
    } catch (e) {
      setGeneral((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const campo = (clave: string) => CAMPOS_NOTA.find((c) => c.clave === clave)!;
  const linea = (clave: string) => {
    const c = campo(clave);
    return (
      <Campo
        key={clave}
        etiqueta={`${c.etiqueta} (${c.numeral})`}
        error={errores[clave]}
        {...(c.ayuda && { ayuda: c.ayuda })}
        entrada={(p) => (
          <input {...p} className="campo-entrada" autoComplete="off" value={datos[clave] ?? ""} onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })} />
        )}
      />
    );
  };
  const parrafo = (clave: string) => {
    const c = campo(clave);
    return (
      <Campo
        key={clave}
        etiqueta={`${c.etiqueta} (${c.numeral})`}
        error={errores[clave]}
        {...(c.ayuda && { ayuda: c.ayuda })}
        entrada={(p) => (
          <textarea {...p} className="campo-entrada exp-parrafo" rows={3} value={datos[clave] ?? ""} onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })} />
        )}
      />
    );
  };

  return (
    <form className="exp-hoja exp-editor" onSubmit={guardarBorrador} noValidate aria-label={adendaDe ? "Adenda" : "Nota de evolución"}>
      <header className="exp-hoja-cabeza">
        <h2 className="exp-hoja-titulo">{adendaDe ? "Adenda" : id ? "Tu borrador" : "Nueva nota"}</h2>
        <p className="exp-hoja-meta">
          {adendaDe
            ? `Corrige la nota del ${fechaHora(adendaDe.creada_en, ctx.sucursal.zona_horaria)}. La nota cerrada no cambia: la adenda queda debajo de ella.`
            : "Hasta que la cierres, solo tú la ves."}
        </p>
      </header>
      {linea("actividad")}
      <Campo
        etiqueta="Evolución y actualización del cuadro clínico (9.3.2)"
        error={errores.texto}
        entrada={(p) => <textarea {...p} className="campo-entrada exp-parrafo" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} />}
      />
      <div className="exp-signos">{["tension_arterial", "frecuencia_cardiaca", "frecuencia_respiratoria", "temperatura"].map(linea)}</div>
      {["diagnostico", "estudios", "tratamiento"].map(parrafo)}

      {general && (
        <p className="campo-error" role="alert">
          {general}
        </p>
      )}

      {!cerrando ? (
        <div className="formulario-acciones">
          <button className="boton" type="submit" disabled={enviando}>
            {enviando ? "Guardando…" : "Guardar borrador"}
          </button>
          <button className="boton boton-principal" type="button" onClick={() => setCerrando(true)} disabled={enviando}>
            Cerrar la nota…
          </button>
          <button className="boton boton-texto" type="button" onClick={() => void descartar()} disabled={enviando}>
            {id ? "Descartar el borrador" : "Cancelar"}
          </button>
        </div>
      ) : (
        <section className="exp-cerrar" aria-label="Cerrar la nota">
          <h3 className="exp-cerrar-titulo">Cerrar la nota</h3>
          <p className="exp-cerrar-que">Cerrada ya no cambia: si hay que corregirla, se le agrega una adenda.</p>
          <label className="opcion">
            <input type="checkbox" checked={conFirma} onChange={(e) => setConFirma(e.target.checked)} />
            <span>El paciente, o su representante, está aquí y firma la nota (NOM-013-SSA2-2015, 9.3.7)</span>
          </label>
          {conFirma && (
            <Firmante
              titulo="Firma de la nota"
              valor={firmante}
              alCambiar={setFirmante}
              paciente={ctx.paciente.nombre}
              firma={firma}
              errores={errores}
            />
          )}
          <CampoCodigo valor={codigo} alCambiar={setCodigo} error={errorCodigo} para="para cerrar la nota" />
          <div className="formulario-acciones">
            <button className="boton boton-principal" type="button" onClick={() => void cerrar()} disabled={enviando}>
              {enviando ? "Cerrando…" : "Cerrar la nota"}
            </button>
            <button className="boton" type="button" onClick={() => setCerrando(false)} disabled={enviando}>
              Seguir escribiendo
            </button>
          </div>
        </section>
      )}
    </form>
  );
}
