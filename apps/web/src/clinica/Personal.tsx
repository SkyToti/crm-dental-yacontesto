/**
 * Personal (subfase 1.2): el dueño ve a su equipo y da de alta a un doctor o a alguien de recepción. El alta la
 * hace la función de Vercel (/api/personal), el único lugar con la llave secreta; la pantalla solo junta los
 * datos, los valida con las mismas reglas (@crm/dominio/accesos) y muestra UNA vez la contraseña temporal.
 */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { esquemaAlta, camposDe, type AltaHecha, type PuestoDeAlta } from "@crm/dominio/accesos";
import type { Cliente } from "../supabase";
import type { Opcion } from "../sesion/donde";
import { marcarUso } from "../sesion/uso";
import Pantalla from "../ui/PantallaCompleta";
import { Campo } from "../sesion/Acceso";
import { equipo, NOMBRE_DEL_PUESTO, type Ficha, type Persona } from "./datos";

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  alCerrar: () => void;
}

export default function Personal({ supabase, opcion, alCerrar }: Props) {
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
              <li key={p.usuario_id} className="persona" data-baja={!p.activo || undefined}>
                <span className="persona-nombre">{p.nombre ?? "Sin nombre"}</span>
                <span className="persona-puesto">
                  {NOMBRE_DEL_PUESTO[p.puesto]}
                  {!p.activo && " · dado de baja"}
                </span>
                <span className="persona-detalle">
                  {p.puesto === "dueno" ? "Todas las sucursales" : p.sucursales.map(nombreDe).join(", ") || "Sin sucursal"}
                  {p.ficha && ` · ficha: ${p.ficha}`}
                </span>
              </li>
            ))}
          </ul>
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
        Cada alta queda en la bitácora con tu nombre. Nadie recibe correos: la contraseña temporal se entrega en persona.
      </p>
    </Pantalla>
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
