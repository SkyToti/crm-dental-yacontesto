/**
 * Los consentimientos (NOM-013-SSA2-2015, 9.6; subfase 1.6). Cada uno es una carta: el tratamiento, lo que pide 9.6.9
 * (en qué consiste, riesgos, beneficios, alternativas, qué pasa sin tratamiento y el lugar), las cláusulas en lenguaje
 * sencillo y las firmas con el dedo del paciente (o su representante) y de uno o dos testigos. El doctor la guarda con
 * su código recién tecleado. Guardada, no cambia ni se le agregan firmas.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  CAMPOS_CONSENTIMIENTO,
  CLAUSULAS,
  firmanteSugerido,
  limpiarConsentimiento,
  revisarFirmantes,
  type Firmante as FirmanteDominio,
} from "@crm/dominio/expediente";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import type { ManejoFirma } from "../ui/Firma";
import { CampoCodigo } from "./CampoCodigo";
import { firmarConsentimiento, identificarse, leerConsentimientos, subirFirma, type ConsentimientoLeido, type FirmaParaGuardar } from "./datos";
import type { ContextoExpediente } from "./Expediente";
import Firmante, { type DatosFirmante } from "./Firmante";
import ImagenFirma from "./ImagenFirma";
import { fecha, fechaHora, firmasEnOrden, lugarDelConsentimiento, nombreDeDoctor } from "./logica";

type Vista = { tipo: "lista" } | { tipo: "ver"; id: string } | { tipo: "nuevo" };

export default function Consentimientos({ ctx }: { ctx: ContextoExpediente }) {
  const [lista, setLista] = useState<ConsentimientoLeido[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>({ tipo: "lista" });

  const cargar = useCallback(
    async (enfocar?: string) => {
      try {
        setLista(await leerConsentimientos(ctx.supabase, ctx.paciente.id));
        setError(null);
        if (enfocar) setVista({ tipo: "ver", id: enfocar });
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [ctx.supabase, ctx.paciente.id],
  );
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const abierto = vista.tipo === "ver" ? lista?.find((c) => c.id === vista.id) : undefined;
  const ordenados = lista ? [...lista].sort((a, b) => b.firmado_en.localeCompare(a.firmado_en)) : [];

  return (
    <div className="exp-dos">
      <div className="exp-lista-col">
        <div className="exp-lista-cabeza">
          <p className="exp-cuenta" aria-live="polite">
            {lista === null ? "Abriendo los consentimientos…" : lista.length === 0 ? "Sin consentimientos todavía." : `${lista.length} ${lista.length === 1 ? "consentimiento" : "consentimientos"}`}
          </p>
          {ctx.miFicha && (
            <button type="button" className="boton boton-principal" onClick={() => setVista({ tipo: "nuevo" })}>
              Nuevo consentimiento
            </button>
          )}
        </div>
        {error && (
          <p className="campo-error" role="alert">
            {error}
          </p>
        )}
        <ul className="exp-lista" aria-label="Consentimientos">
          {ordenados.map((c) => (
            <li key={c.id}>
              <button type="button" className="exp-fila" data-abierta={(vista.tipo === "ver" && vista.id === c.id) || undefined} onClick={() => setVista({ tipo: "ver", id: c.id })}>
                <span className="exp-fila-titulo">{c.tratamiento}</span>
                <span className="exp-fila-meta">
                  {fecha(c.firmado_en, ctx.sucursal.zona_horaria)} · {nombreDeDoctor(ctx.doctores, c.doctor_id)} · {c.firmas.length} firmas
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="exp-derecha">
        {vista.tipo === "lista" && (
          <div className="exp-hoja exp-hoja-vacia">
            <p>{ctx.miFicha ? "Elige un consentimiento para leerlo, o haz uno nuevo." : "Elige un consentimiento para leerlo."}</p>
          </div>
        )}
        {abierto && <Carta ctx={ctx} c={abierto} />}
        {vista.tipo === "nuevo" && <Nuevo ctx={ctx} alGuardar={(id) => void cargar(id)} alCancelar={() => setVista({ tipo: "lista" })} />}
      </div>
    </div>
  );
}

// ── La carta guardada ────────────────────────────────────────────────────────────────────────────────

function Carta({ ctx, c }: { ctx: ContextoExpediente; c: ConsentimientoLeido }) {
  const zona = ctx.sucursal.zona_horaria;
  return (
    <article className="exp-hoja exp-carta" aria-label={`Consentimiento: ${c.tratamiento}`}>
      <header className="exp-hoja-cabeza">
        <p className="exp-carta-clinica">{ctx.empresaNombre}</p>
        <h2 className="exp-hoja-titulo">Carta de consentimiento informado</h2>
        <p className="exp-hoja-meta">
          {c.contenido.lugar}, {fecha(c.firmado_en, zona)} · Paciente: {ctx.paciente.nombre} · Estomatólogo: {nombreDeDoctor(ctx.doctores, c.doctor_id)}
        </p>
      </header>
      <dl className="exp-campos">
        <div>
          <dt>Tratamiento que se autoriza</dt>
          <dd>{c.tratamiento}</dd>
        </div>
        {CAMPOS_CONSENTIMIENTO.filter((k) => k.clave !== "lugar" && c.contenido[k.clave]).map((k) => (
          <div key={k.clave}>
            <dt>{k.etiqueta}</dt>
            <dd>{c.contenido[k.clave]}</dd>
          </div>
        ))}
      </dl>
      <ol className="exp-clausulas">
        {c.contenido.clausulas.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ol>
      <div className="exp-firmas">
        {firmasEnOrden(c.firmas).map((f) => (
          <ImagenFirma key={f.id} supabase={ctx.supabase} firma={f} />
        ))}
      </div>
      <p className="exp-cierre">
        Guardado el {fechaHora(c.firmado_en, zona)}; {nombreDeDoctor(ctx.doctores, c.doctor_id)} se identificó con su código. Ya no cambia.
      </p>
    </article>
  );
}

// ── Uno nuevo ────────────────────────────────────────────────────────────────────────────────────────

function Nuevo({ ctx, alGuardar, alCancelar }: { ctx: ContextoExpediente; alGuardar: (id: string) => void; alCancelar: () => void }) {
  const [tratamiento, setTratamiento] = useState("");
  const [contenido, setContenido] = useState<Record<string, string>>({ lugar: lugarDelConsentimiento(ctx.sucursal) });
  const [porElPaciente, setPorElPaciente] = useState<DatosFirmante>(() => {
    const quien = firmanteSugerido(ctx.edad);
    return { quien, nombre: quien === "paciente" ? ctx.paciente.nombre : "", parentesco: "" };
  });
  const [testigos, setTestigos] = useState<DatosFirmante[]>([{ quien: "testigo", nombre: "", parentesco: "" }]);
  const firmaPaciente = useRef<ManejoFirma>(null);
  const firmaTestigo1 = useRef<ManejoFirma>(null);
  const firmaTestigo2 = useRef<ManejoFirma>(null);
  const [codigo, setCodigo] = useState("");
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [faltan, setFaltan] = useState<string[]>([]);
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    setErrorCodigo(null);
    const r = limpiarConsentimiento({ tratamiento, contenido });
    const firmantes: FirmanteDominio[] = [porElPaciente, ...testigos].map((f) => ({ quien: f.quien, nombre: f.nombre, parentesco: f.parentesco }));
    const problemas = revisarFirmantes(firmantes);
    const refs = [firmaPaciente, firmaTestigo1, firmaTestigo2].slice(0, 1 + testigos.length);
    const pngs = await Promise.all(refs.map((ref) => ref.current?.png() ?? Promise.resolve(null)));
    if (pngs.some((p) => !p)) problemas.push("Falta alguna firma: cada quien firma con el dedo en su recuadro.");
    if (codigo.length !== 6) problemas.push("Escribe los 6 dígitos de tu app.");
    setErrores(r.ok ? {} : r.errores);
    setFaltan(problemas);
    if (!r.ok || problemas.length) return;

    setEnviando(true);
    marcarUso();
    try {
      const problema = await identificarse(ctx.supabase, codigo);
      if (problema) {
        setErrorCodigo(problema);
        setCodigo("");
        return;
      }
      const firmas: FirmaParaGuardar[] = [];
      for (const [i, f] of firmantes.entries()) {
        const subida = await subirFirma(ctx.supabase, ctx.empresa, ctx.paciente.id, pngs[i]!);
        firmas.push({
          id: subida.id,
          huella: subida.huella,
          quien: f.quien,
          nombre: f.nombre.trim(),
          ...(f.quien === "representante" && { parentesco: (f.parentesco ?? "").trim() }),
        });
      }
      const id = await firmarConsentimiento(ctx.supabase, ctx.paciente.id, ctx.sucursal.id, r.tratamiento, r.contenido, firmas);
      ctx.avisar({ texto: `Se guardó el consentimiento de «${r.tratamiento}». Ya no cambia.` });
      alGuardar(id);
    } catch (err) {
      setGeneral((err as Error).message);
      setCodigo("");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="exp-hoja exp-editor" onSubmit={guardar} noValidate aria-label="Nuevo consentimiento">
      <header className="exp-hoja-cabeza">
        <h2 className="exp-hoja-titulo">Nuevo consentimiento</h2>
        <p className="exp-hoja-meta">En lenguaje sencillo, sin términos técnicos (NOM-013-SSA2-2015, 9.6.1). Es revocable mientras no empiece el procedimiento.</p>
      </header>
      <Campo
        etiqueta="Tratamiento que se autoriza"
        error={errores.tratamiento}
        entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" value={tratamiento} onChange={(e) => setTratamiento(e.target.value)} />}
      />
      {CAMPOS_CONSENTIMIENTO.map((k) => (
        <Campo
          key={k.clave}
          etiqueta={`${k.etiqueta}${k.opcional ? " (opcional)" : ""} (${k.numeral})`}
          error={errores[k.clave]}
          {...(k.ayuda && { ayuda: k.ayuda })}
          entrada={(p) =>
            k.clave === "lugar" ? (
              <input {...p} className="campo-entrada" autoComplete="off" value={contenido.lugar ?? ""} onChange={(e) => setContenido({ ...contenido, lugar: e.target.value })} />
            ) : (
              <textarea {...p} className="campo-entrada exp-parrafo" rows={3} value={contenido[k.clave] ?? ""} onChange={(e) => setContenido({ ...contenido, [k.clave]: e.target.value })} />
            )
          }
        />
      ))}
      <section className="exp-lee" aria-label="Lo que acepta el paciente">
        <h3 className="exp-cerrar-titulo">Lo que acepta al firmar</h3>
        <ol className="exp-clausulas">
          {CLAUSULAS.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
      </section>
      <Firmante titulo="Firma del paciente o de su representante" valor={porElPaciente} alCambiar={setPorElPaciente} paciente={ctx.paciente.nombre} firma={firmaPaciente} />
      {testigos.map((t, i) => (
        <Firmante
          key={i}
          titulo={`Testigo ${testigos.length > 1 ? i + 1 : ""}`.trim()}
          valor={t}
          alCambiar={(v) => setTestigos(testigos.map((x, j) => (j === i ? v : x)))}
          firma={i === 0 ? firmaTestigo1 : firmaTestigo2}
        />
      ))}
      {testigos.length === 1 && (
        <button type="button" className="boton-texto exp-otro-testigo" onClick={() => setTestigos([...testigos, { quien: "testigo", nombre: "", parentesco: "" }])}>
          Agregar un segundo testigo (opcional)
        </button>
      )}
      <CampoCodigo valor={codigo} alCambiar={setCodigo} error={errorCodigo} para="para guardar el consentimiento" />
      {faltan.length > 0 && (
        <ul className="campo-error exp-faltan" role="alert">
          {faltan.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      {general && (
        <p className="campo-error" role="alert">
          {general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar el consentimiento"}
        </button>
        <button className="boton" type="button" onClick={alCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
