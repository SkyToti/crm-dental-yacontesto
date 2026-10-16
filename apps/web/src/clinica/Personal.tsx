/**
 * Personal (subfase 1.2): el dueño ve a su equipo y da de alta a un doctor o a alguien de recepción. El alta la
 * hace la función de Vercel (/api/personal), el único lugar con la llave secreta; la pantalla solo junta los
 * datos, los valida con las mismas reglas (@crm/dominio/accesos) y muestra UNA vez la contraseña temporal.
 * Desde 1.5, también las llaves de la recepcionista de WhatsApp: el dueño las ve y las revoca (docs/decisiones/0009).
 * Desde la holgura (CRM-H1; docs/decisiones/0012), el acceso de cada quien sin llamar a YaContesto: una contraseña temporal
 * si olvidó la suya, un código nuevo si perdió su celular, y dar de baja o reactivar.
 */
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { accionesSobre, camposDe, type AltaHecha, type PuestoDeAlta, type QueSeRestablece } from "@crm/dominio/accesos";
import { esquemaAlta } from "@crm/dominio/personal";
import type { Cliente } from "../supabase";
import type { Opcion } from "../sesion/donde";
import { marcarUso } from "../sesion/uso";
import Pantalla from "../ui/PantallaCompleta";
import { Campo } from "../sesion/Acceso";
import {
  cambiarActivo,
  equipo,
  llavesDelAsistente,
  NOMBRE_DEL_PUESTO,
  restablecerAcceso,
  revocarLlave,
  type Ficha,
  type LlaveDelAsistente,
  type Persona,
} from "./datos";

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  /** quien entró: a sí mismo no se restablece ni se da de baja */
  usuario: string;
  alCerrar: () => void;
}

export default function Personal({ supabase, opcion, usuario, alCerrar }: Props) {
  const [datos, setDatos] = useState<{ personas: Persona[]; fichasLibres: Ficha[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hecha, setHecha] = useState<(AltaHecha & { nombre: string }) | null>(null);

  const cargar = useCallback(() => {
    equipo(supabase, opcion.empresa_id)
      .then(setDatos)
      .catch((e: Error) => setError(e.message));
  }, [supabase, opcion.empresa_id]);
  useEffect(cargar, [cargar]);

  const nombreDe = (id: string) => opcion.sucursales.find((s) => s.id === id)?.nombre ?? "otra sucursal";

  return (
    <Pantalla layoutId="personal" titulo="Personal" sub={`Tu equipo en ${opcion.empresa}`} alCerrar={alCerrar}>
      <div className="personal">
        <section aria-label="Tu equipo">
          {error && (
            <p className="campo-error" role="alert">
              {error}
            </p>
          )}
          <ul className="equipo" aria-busy={!datos && !error}>
            {datos?.personas.map((p) => (
              <DelEquipo key={p.usuario_id} supabase={supabase} empresa={opcion.empresa_id} p={p} yo={usuario} nombreDe={nombreDe} alCambiar={cargar} />
            ))}
          </ul>
          <LlavesDeWhatsapp supabase={supabase} opcion={opcion} personas={datos?.personas ?? []} nombreDe={nombreDe} alRevocar={cargar} />
        </section>
        {hecha ? (
          <Entregar hecha={hecha} alOtra={() => setHecha(null)} />
        ) : (
          <Alta
            supabase={supabase}
            opcion={opcion}
            fichasLibres={datos?.fichasLibres ?? []}
            alTerminar={(a) => {
              setHecha(a);
              cargar();
            }}
          />
        )}
      </div>
      <p className="agenda-nota">
        Cada alta, baja y contraseña o código que restableces queda en la bitácora con tu nombre. Nadie recibe correos: la
        contraseña temporal se entrega en persona.
      </p>
    </Pantalla>
  );
}

type Pedido = QueSeRestablece | "baja";

/** Lo que se le dice al dueño antes de hacerlo: qué pasa y qué hará la persona después */
const CONFIRMAR: Record<Pedido, { texto: string; si: string }> = {
  contrasena: {
    texto: "Le doy una contraseña temporal: la suya deja de servir y se cierran sus sesiones. Entra con la temporal y su código de siempre, y elige una nueva.",
    si: "Sí, darle una temporal",
  },
  codigo: {
    texto: "Restablezco su código: el de su celular deja de servir y se cierran sus sesiones. Al entrar con su contraseña, escanea uno nuevo.",
    si: "Sí, restablecerlo",
  },
  baja: {
    texto: "Desde este instante no ve ni hace nada, aunque tenga la sesión abierta. Se puede reactivar después.",
    si: "Sí, dar de baja",
  },
};

/**
 * Una persona del equipo y, para el dueño, su acceso (la holgura, CRM-H1): «Acceso» despliega lo que se puede hacer con
 * ella (accionesSobre, la misma regla que la base) y cada cosa pide confirmarla. La contraseña temporal sale aquí mismo,
 * una sola vez; lo demás deja un aviso en su renglón. Quien está de baja solo tiene «Reactivar».
 */
function DelEquipo({ supabase, empresa, p, yo, nombreDe, alCambiar }: {
  supabase: Cliente;
  empresa: string;
  p: Persona;
  yo: string;
  nombreDe: (sucursal: string) => string;
  alCambiar: () => void;
}) {
  const nombre = p.nombre ?? "Sin nombre";
  const acciones = accionesSobre(p, yo);
  const [abierto, setAbierto] = useState(false);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [temporal, setTemporal] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const idPanel = useId();

  async function hacer(que: Pedido | "reactivar") {
    marcarUso();
    setEnviando(true);
    setError(null);
    setHecho(null);
    if (que === "baja" || que === "reactivar") {
      const problema = await cambiarActivo(supabase, empresa, p.usuario_id, que === "reactivar");
      setEnviando(false);
      setPedido(null);
      if (problema) return setError(problema);
      setAbierto(false);
      setHecho(que === "baja" ? `Listo: ${nombre} ya no tiene acceso. Para que vuelva, «Reactivar».` : `Listo: ${nombre} puede entrar otra vez.`);
      return alCambiar();
    }
    const r = await restablecerAcceso(supabase, { empresa, usuario: p.usuario_id, que });
    setEnviando(false);
    setPedido(null);
    if ("error" in r) return setError(r.error);
    setAbierto(false);
    if (r.contrasena_temporal) {
      setCopiada(false);
      return setTemporal(r.contrasena_temporal);
    }
    setHecho(`Listo: la próxima vez que ${nombre} entre, escaneará un código nuevo con su celular.`);
  }

  const hayAcciones = acciones.restablecer || acciones.baja;
  return (
    <li className="persona" data-baja={!p.activo || undefined}>
      <span className="persona-nombre">{nombre}</span>
      <span className="persona-puesto">
        {NOMBRE_DEL_PUESTO[p.puesto]}
        {!p.activo && " · dado de baja"}
      </span>
      <span className="persona-detalle">
        {p.puesto === "dueno" ? "Todas las sucursales" : p.sucursales.map(nombreDe).join(", ") || "Sin sucursal"}
        {p.ficha && ` · ficha: ${p.ficha}`}
      </span>
      {(hayAcciones || acciones.reactivar) && (
        <div className="persona-botones">
          {acciones.reactivar && (
            <button type="button" className="boton persona-boton" onClick={() => void hacer("reactivar")} disabled={enviando} aria-label={`Reactivar a ${nombre}`}>
              {enviando ? "Reactivando…" : "Reactivar"}
            </button>
          )}
          {hayAcciones && (
            <button
              type="button"
              className="boton persona-boton"
              aria-expanded={abierto}
              aria-controls={idPanel}
              aria-label={`Acceso de ${nombre}`}
              onClick={() => {
                setAbierto((a) => !a);
                setPedido(null);
              }}
            >
              Acceso
            </button>
          )}
        </div>
      )}
      {abierto && (
        <div className="persona-acceso" id={idPanel} role="group" aria-label={`Acceso de ${nombre}`}>
          {pedido ? (
            <>
              <span className="persona-confirmar">{CONFIRMAR[pedido].texto}</span>
              <button type="button" className="boton" onClick={() => setPedido(null)} disabled={enviando}>
                No
              </button>
              <button type="button" className="boton boton-principal" onClick={() => void hacer(pedido)} disabled={enviando}>
                {enviando ? "Un momento…" : CONFIRMAR[pedido].si}
              </button>
            </>
          ) : (
            <>
              {acciones.restablecer && (
                <button type="button" className="boton" onClick={() => setPedido("contrasena")}>
                  Olvidó su contraseña
                </button>
              )}
              {acciones.restablecer && (
                <button type="button" className="boton" onClick={() => setPedido("codigo")}>
                  Perdió su celular
                </button>
              )}
              {acciones.baja && (
                <button type="button" className="boton" onClick={() => setPedido("baja")}>
                  Dar de baja
                </button>
              )}
            </>
          )}
        </div>
      )}
      {temporal && (
        <div className="persona-temporal" role="status">
          <p className="persona-aviso">
            Dale en persona a {nombre} esta contraseña temporal. <strong>No se vuelve a mostrar.</strong>
          </p>
          <span className="entregar-temporal" data-temporal={temporal}>
            {temporal}
          </span>
          <div className="persona-botones">
            <button type="button" className="boton" onClick={() => void navigator.clipboard?.writeText(temporal).then(() => setCopiada(true))}>
              {copiada ? "Copiada" : "Copiar la contraseña"}
            </button>
            <button type="button" className="boton boton-principal" onClick={() => setTemporal(null)}>
              Ya se la di
            </button>
          </div>
        </div>
      )}
      {hecho && (
        <p className="persona-aviso" role="status">
          {hecho}
        </p>
      )}
      {error && (
        <p className="campo-error persona-aviso" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function Alta({ supabase, opcion, fichasLibres, alTerminar }: {
  supabase: Cliente;
  opcion: Opcion;
  fichasLibres: Ficha[];
  alTerminar: (a: AltaHecha & { nombre: string }) => void;
}) {
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [puesto, setPuesto] = useState<PuestoDeAlta>("recepcion");
  const [sucursales, setSucursales] = useState<string[]>(opcion.sucursales.length === 1 ? [opcion.sucursales[0]!.id] : []);
  const [ficha, setFicha] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function darDeAlta(e: FormEvent) {
    e.preventDefault();
    const alta = esquemaAlta.safeParse({
      empresa: opcion.empresa_id,
      correo,
      nombre,
      puesto,
      sucursales,
      doctor: puesto === "doctor" && ficha ? ficha : null,
    });
    if (!alta.success) return setErrores(camposDe(alta.error));
    setErrores({});
    setEnviando(true);
    marcarUso();
    const { data } = await supabase.auth.getSession();
    const r = await fetch("/api/personal", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify(alta.data),
    }).catch(() => null);
    const cuerpo = (await r?.json().catch(() => null)) as (AltaHecha & { error?: string; campos?: Record<string, string> }) | null;
    setEnviando(false);
    if (!r?.ok || !cuerpo?.contrasena_temporal) {
      return setErrores({ ...(cuerpo?.campos ?? {}), general: cuerpo?.error ?? "No se pudo dar de alta. Revisa tu conexión." });
    }
    alTerminar({ ...cuerpo, nombre: alta.data.nombre });
  }

  const alternar = (id: string) => setSucursales((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <form className="formulario alta" onSubmit={darDeAlta} noValidate aria-labelledby="alta-titulo">
      <h2 className="alta-titulo" id="alta-titulo">
        Dar de alta
      </h2>
      <Campo
        etiqueta="Nombre"
        error={errores.nombre}
        entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      />
      <Campo
        etiqueta="Correo con el que entrará"
        error={errores.correo}
        ayuda="No le llega ningún correo: es solo su usuario."
        entrada={(p) => (
          <input {...p} className="campo-entrada" type="email" autoComplete="off" value={correo} onChange={(e) => setCorreo(e.target.value)} />
        )}
      />
      <fieldset className="opciones">
        <legend className="campo-etiqueta">Puesto</legend>
        {(["recepcion", "doctor"] as const).map((p) => (
          <label key={p} className="opcion">
            <input type="radio" name="puesto" value={p} checked={puesto === p} onChange={() => setPuesto(p)} />
            <span>{NOMBRE_DEL_PUESTO[p]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="opciones" aria-describedby={errores.sucursales ? "alta-sucursales-error" : undefined}>
        <legend className="campo-etiqueta">Sucursales donde trabaja</legend>
        {opcion.sucursales.map((s) => (
          <label key={s.id} className="opcion">
            <input type="checkbox" checked={sucursales.includes(s.id)} onChange={() => alternar(s.id)} />
            <span>{s.nombre}</span>
          </label>
        ))}
        {errores.sucursales && (
          <span className="campo-error" id="alta-sucursales-error" role="alert">
            {errores.sucursales}
          </span>
        )}
      </fieldset>
      {puesto === "doctor" && (
        <Campo
          etiqueta="Su ficha de doctor"
          error={errores.doctor}
          ayuda={fichasLibres.length ? "Con su ficha ligada puede escribir en el expediente." : "No hay fichas de doctor sin usuario."}
          entrada={(p) => (
            <select {...p} className="campo-entrada" value={ficha} onChange={(e) => setFicha(e.target.value)}>
              <option value="">Sin ficha por ahora</option>
              {fichasLibres.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nombre}
                  {f.cedula ? ` · cédula ${f.cedula}` : ""}
                </option>
              ))}
            </select>
          )}
        />
      )}
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Dando de alta…" : "Dar de alta"}
        </button>
      </div>
    </form>
  );
}

/** La contraseña temporal, una sola vez: se entrega en persona y se cambia al entrar */
function Entregar({ hecha, alOtra }: { hecha: AltaHecha & { nombre: string }; alOtra: () => void }) {
  const [copiada, setCopiada] = useState(false);
  return (
    <section className="entregar" aria-labelledby="entregar-titulo">
      <h2 className="alta-titulo" id="entregar-titulo">
        Listo: {hecha.nombre} ya puede entrar
      </h2>
      <p className="acceso-que">
        Dale en persona su correo y esta contraseña temporal. Al entrar, inscribirá la app de códigos de su celular y elegirá su propia
        contraseña. <strong>No se vuelve a mostrar.</strong>
      </p>
      <dl className="entregar-datos">
        <dt>Correo</dt>
        <dd>{hecha.correo}</dd>
        <dt>Contraseña temporal</dt>
        <dd className="entregar-temporal" data-temporal={hecha.contrasena_temporal}>
          {hecha.contrasena_temporal}
        </dd>
      </dl>
      <div className="formulario-acciones">
        <button
          type="button"
          className="boton"
          onClick={() => {
            void navigator.clipboard?.writeText(hecha.contrasena_temporal).then(() => setCopiada(true));
          }}
        >
          {copiada ? "Copiada" : "Copiar la contraseña"}
        </button>
        <button type="button" className="boton boton-principal" onClick={alOtra}>
          Dar de alta a alguien más
        </button>
      </div>
    </section>
  );
}

/** «8 oct 2026» en la zona de la sucursal */
const fechaCorta = (iso: string, zona: string) =>
  new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: zona }).replaceAll(".", "");

/**
 * Las llaves de la recepcionista de WhatsApp (1.5). Cada una conecta el bot de una sucursal con la agenda; aquí solo se
 * reconocen por su prefijo, porque la llave la tiene el bot y la base guarda su hash. Revocar pide confirmarlo: desde
 * ese instante el bot deja de agendar. La llave nueva la emite YaContesto (packages/db/semilla/llave.ts).
 */
function LlavesDeWhatsapp({ supabase, opcion, personas, nombreDe, alRevocar }: {
  supabase: Cliente;
  opcion: Opcion;
  personas: Persona[];
  nombreDe: (sucursal: string) => string;
  alRevocar: () => void;
}) {
  const [llaves, setLlaves] = useState<LlaveDelAsistente[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [revocando, setRevocando] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const zona = opcion.sucursales[0]?.zona_horaria ?? "America/Mexico_City";

  const cargar = useCallback(() => {
    llavesDelAsistente(supabase, opcion.empresa_id)
      .then(setLlaves)
      .catch((e: Error) => setError(e.message));
  }, [supabase, opcion.empresa_id]);
  useEffect(cargar, [cargar]);

  async function revocar(l: LlaveDelAsistente) {
    marcarUso();
    setRevocando(true);
    const problema = await revocarLlave(supabase, l.id);
    setRevocando(false);
    setConfirmando(null);
    if (problema) return setError(problema);
    setError(null);
    setHecho(`Listo: la llave ${l.prefijo}… ya no agenda. Para conectar el bot otra vez, YaContesto emite una nueva.`);
    cargar();
    alRevocar();
  }

  const nombreDePersona = (id: string | null) => personas.find((p) => p.usuario_id === id)?.nombre ?? null;

  return (
    <section className="llaves" aria-labelledby="llaves-titulo">
      <h2 className="alta-titulo" id="llaves-titulo">
        Recepcionista de WhatsApp
      </h2>
      <p className="llaves-que">
        Cada llave conecta el bot de WhatsApp de una sucursal con esta agenda. Con ella agenda y, para el recordatorio del día anterior, ve el
        teléfono y el primer nombre de quien tiene cita mañana. Si se filtra o cambian de bot, revócala: desde ese instante ya no agenda ni ve
        nada.
      </p>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      {hecho && (
        <p className="llaves-hecho" role="status">
          {hecho}
        </p>
      )}
      <ul className="llaves-lista" aria-busy={!llaves && !error}>
        {llaves?.map((l) => {
          const sucursales = personas.find((p) => p.usuario_id === l.usuario_id)?.sucursales.map(nombreDe).join(", ") || "Sin sucursal";
          const quien = nombreDePersona(l.revocada_por);
          return (
            <li key={l.id} className="llave" data-baja={l.revocada_en ? true : undefined}>
              <span className="llave-nombre">Llave {l.prefijo}…</span>
              <span className="llave-sucursal">{sucursales}</span>
              <span className="llave-detalle">
                {l.revocada_en
                  ? `Revocada el ${fechaCorta(l.revocada_en, zona)}${quien ? ` por ${quien}` : ""}`
                  : `Vigente desde el ${fechaCorta(l.creada_en, zona)}`}
              </span>
              {!l.revocada_en &&
                (confirmando === l.id ? (
                  <div className="llave-confirmar" role="group" aria-label={`Revocar la llave ${l.prefijo}`}>
                    <span>¿La revoco? El bot de {sucursales} deja de agendar en ese instante.</span>
                    <button type="button" className="boton" onClick={() => setConfirmando(null)} disabled={revocando}>
                      No
                    </button>
                    <button type="button" className="boton boton-principal" onClick={() => void revocar(l)} disabled={revocando}>
                      {revocando ? "Revocando…" : "Sí, revocarla"}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="boton llave-revocar" onClick={() => setConfirmando(l.id)} aria-label={`Revocar la llave ${l.prefijo}`}>
                    Revocar
                  </button>
                ))}
            </li>
          );
        })}
      </ul>
      {llaves?.length === 0 && <p className="llaves-que">Todavía no hay ninguna: la emite YaContesto al conectar el bot de una sucursal.</p>}
    </section>
  );
}
