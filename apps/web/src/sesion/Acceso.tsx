/**
 * Entrar (subfase 1.2): quién eres → el código de tu app (o inscribirla, la primera vez) → tu contraseña, si
 * te dieron una temporal. Cada paso es una columna al centro; sirve igual en la PC de la clínica, en la tableta
 * y en el teléfono. La base no da nada hasta el final (sin la sesión completa, 0 filas): estas pantallas solo
 * llevan a cada quien al paso que le falta.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { AuthError } from "@supabase/supabase-js";
import { LARGO_MINIMO_CONTRASENA, problemaDeContrasena } from "@crm/dominio/accesos";
import type { Cliente } from "../supabase";
import { useEnLinea } from "../sinRed/useEnLinea";
import { Arcada, IconoCerrar } from "../ui/iconos";
import type { Etapa } from "./etapa";
import { almacenLocal, guardarRecientes, leerRecientes, olvidar, type Reciente } from "./recientes";
import { marcarUso } from "./uso";

/** Lo que dijo Supabase Auth, en palabras de la pantalla */
function mensajeDe(e: AuthError | null): string {
  switch (e?.code) {
    case "invalid_credentials":
      return "El correo o la contraseña no coinciden.";
    case "mfa_verification_failed":
    case "mfa_challenge_expired":
      return "Ese código no es. Escribe el que aparece ahora en tu app (cambia cada 30 segundos).";
    case "over_request_rate_limit":
      return "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.";
    case "user_banned":
      return "Esta cuenta está suspendida. Habla con el dueño de la clínica.";
    default:
      return "No se pudo. Revisa tu conexión e intenta de nuevo.";
  }
}

export function Columna({ titulo, que, children, pie }: { titulo: string; que?: ReactNode; children: ReactNode; pie?: ReactNode }) {
  const enLinea = useEnLinea();
  return (
    <main className="acceso">
      <header className="inicio-barra">
        <span className="inicio-marca">
          <Arcada tam={24} />
          CRM YaContesto
        </span>
      </header>
      <section className="acceso-cuerpo" aria-labelledby="acceso-titulo">
        <div>
          <h1 className="acceso-titulo" id="acceso-titulo">
            {titulo}
          </h1>
          {que && <p className="acceso-que">{que}</p>}
        </div>
        {!enLinea && (
          <p className="acceso-sin-red" role="status">
            <strong>Sin internet.</strong> Para entrar hace falta conexión: cuando vuelva, entra como siempre.
          </p>
        )}
        {children}
      </section>
      <footer className="agenda-nota">{pie ?? "Clínica ficticia y datos de ejemplo · Accesos con doble factor"}</footer>
    </main>
  );
}

export function Campo(props: {
  etiqueta: string;
  error?: string | undefined;
  ayuda?: string;
  entrada: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const descrita = [props.error && `${id}-error`, props.ayuda && `${id}-ayuda`].filter(Boolean).join(" ");
  return (
    <div className="campo" data-error={props.error ? "" : undefined}>
      <label className="campo-etiqueta" htmlFor={id}>
        {props.etiqueta}
      </label>
      {props.entrada({ id, ...(props.error && { "aria-invalid": true }), ...(descrita && { "aria-describedby": descrita }) })}
      {props.ayuda && (
        <span className="campo-ayuda" id={`${id}-ayuda`}>
          {props.ayuda}
        </span>
      )}
      {props.error && (
        <span className="campo-error" id={`${id}-error`} role="alert">
          {props.error}
        </span>
      )}
    </div>
  );
}

// ── ¿Quién eres? ──────────────────────────────────────────────────────────────────────────────────────

function Quien({ supabase, motivo }: { supabase: Cliente; motivo: string | null }) {
  const [recientes, setRecientes] = useState<Reciente[]>(() => leerRecientes(almacenLocal()));
  const [elegido, setElegido] = useState<Reciente | null>(null);
  const [otra, setOtra] = useState(false);
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const contrasenaRef = useRef<HTMLInputElement>(null);

  const conLista = recientes.length > 0 && !elegido && !otra;

  useEffect(() => {
    if (elegido) contrasenaRef.current?.focus();
  }, [elegido]);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    marcarUso(); // quien escribe su contraseña está usando la pantalla
    const { error } = await supabase.auth.signInWithPassword({ email: (elegido?.correo ?? correo).trim(), password: contrasena });
    setEnviando(false);
    if (error) {
      setError(mensajeDe(error));
      setContrasena("");
    }
  }

  const quitar = (r: Reciente) => {
    const lista = olvidar(recientes, r.correo);
    setRecientes(lista);
    guardarRecientes(almacenLocal(), lista);
  };

  if (conLista) {
    return (
      <Columna titulo="¿Quién eres?" que={motivo ?? "Toca tu nombre. Solo te pediremos tu contraseña y el código de tu app."}>
        <ul className="recientes" aria-label="Quienes ya entraron aquí">
          {recientes.map((r) => (
            <li key={r.correo} className="reciente">
              <button type="button" className="reciente-elegir" onClick={() => setElegido(r)}>
                <span className="reciente-nombre">{r.nombre}</span>
                <span className="reciente-correo">{r.correo}</span>
              </button>
              <button type="button" className="reciente-quitar" onClick={() => quitar(r)} aria-label={`Quitar a ${r.nombre} de esta lista`}>
                <IconoCerrar tam={18} />
              </button>
            </li>
          ))}
          <li className="reciente">
            <button type="button" className="reciente-elegir" onClick={() => setOtra(true)}>
              <span className="reciente-nombre">Otra persona</span>
              <span className="reciente-correo">Entrar con tu correo</span>
            </button>
          </li>
        </ul>
      </Columna>
    );
  }

  return (
    <Columna
      titulo={elegido ? `Hola, ${elegido.nombre}` : "Entrar"}
      que={elegido ? elegido.correo : (motivo ?? "Con el correo y la contraseña que te dio el dueño de la clínica.")}
    >
      <form className="formulario" onSubmit={entrar} noValidate>
        {!elegido && (
          <Campo
            etiqueta="Correo"
            entrada={(p) => (
              <input
                {...p}
                className="campo-entrada"
                type="email"
                autoComplete="username"
                autoFocus
                required
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
              />
            )}
          />
        )}
        <Campo
          etiqueta="Contraseña"
          error={error ?? undefined}
          entrada={(p) => (
            <input
              {...p}
              ref={contrasenaRef}
              className="campo-entrada"
              type="password"
              autoComplete="current-password"
              required
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
            />
          )}
        />
        <div className="formulario-acciones">
          <button className="boton boton-principal" type="submit" disabled={enviando || !contrasena || (!elegido && !correo)}>
            {enviando ? "Entrando…" : "Entrar"}
          </button>
          {(elegido || (otra && recientes.length > 0)) && (
            <button
              type="button"
              className="boton"
              onClick={() => {
                setElegido(null);
                setOtra(false);
                setError(null);
                setContrasena("");
              }}
            >
              {elegido ? `No soy ${elegido.nombre}` : "Regresar a la lista"}
            </button>
          )}
        </div>
      </form>
      <p className="acceso-ayuda">
        ¿Olvidaste tu contraseña? El dueño de la clínica te da una temporal en «Personal». Si eres dueño, pídesela a otro dueño de tu
        clínica.
      </p>
    </Columna>
  );
}

// ── La primera vez: inscribir la app del código ───────────────────────────────────────────────────────

const agrupar = (clave: string) => clave.replace(/(.{4})/g, "$1 ").trim();

function Inscribir({ supabase, alSalir }: { supabase: Cliente; alSalir: () => void }) {
  const [factor, setFactor] = useState<{ id: string; qr: string; clave: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const empezado = useRef(false);

  useEffect(() => {
    if (empezado.current) return;
    empezado.current = true;
    void (async () => {
      // Un factor que se inscribió y nunca se verificó estorba: se quita antes de empezar otro
      const { data: lista } = await supabase.auth.mfa.listFactors();
      for (const f of lista?.all ?? []) {
        if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "CRM YaContesto",
        friendlyName: `CRM YaContesto ${new Date().toISOString().slice(0, 16)}`,
      });
      if (error || !data) {
        setError(mensajeDe(error));
        return;
      }
      const qr = data.totp.qr_code.startsWith("data:")
        ? data.totp.qr_code
        : `data:image/svg+xml;utf-8,${encodeURIComponent(data.totp.qr_code)}`;
      setFactor({ id: data.id, qr, clave: data.totp.secret });
    })();
  }, [supabase]);

  return (
    <Columna
      titulo="Tu código de acceso"
      que="Una sola vez: escanea el código con la app de códigos de tu celular (Google Authenticator, Microsoft Authenticator u otra). Desde hoy, al entrar te pedirá el número que te muestre."
    >
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      {factor ? (
        <div className="factor">
          <img className="factor-qr" src={factor.qr} alt="Código QR para tu app de códigos" width={196} height={196} />
          <div className="factor-clave">
            <span className="campo-etiqueta">¿No puedes escanear? Escribe esta clave en la app:</span>
            <span className="factor-clave-texto" data-clave={factor.clave}>
              {agrupar(factor.clave)}
            </span>
          </div>
        </div>
      ) : (
        !error && <p className="acceso-que">Preparando tu código…</p>
      )}
      {factor && <Verificar supabase={supabase} factor={factor.id} boton="Listo, ya lo tengo" />}
      <button type="button" className="boton boton-texto" onClick={alSalir}>
        Ahora no: salir
      </button>
    </Columna>
  );
}

// ── El código de cada vez ─────────────────────────────────────────────────────────────────────────────

function Verificar({ supabase, factor, boton }: { supabase: Cliente; factor: string; boton: string }) {
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function verificar(e?: FormEvent) {
    e?.preventDefault();
    if (codigo.length !== 6 || enviando) return;
    setError(null);
    setEnviando(true);
    marcarUso();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code: codigo });
    setEnviando(false);
    if (error) {
      setError(mensajeDe(error));
      setCodigo("");
    }
    // si salió bien, Supabase avisa (MFA_CHALLENGE_VERIFIED) y useSesion pasa al siguiente paso
  }

  return (
    <form className="formulario" onSubmit={verificar} noValidate>
      <Campo
        etiqueta="El número de 6 dígitos de tu app"
        error={error ?? undefined}
        entrada={(p) => (
          <input
            {...p}
            className="campo-entrada campo-codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            autoFocus
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        )}
      />
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={codigo.length !== 6 || enviando}>
          {enviando ? "Revisando…" : boton}
        </button>
      </div>
    </form>
  );
}

function Codigo({ supabase, factor, motivo, alSalir }: { supabase: Cliente; factor: string; motivo: string | null; alSalir: () => void }) {
  return (
    <Columna titulo="Tu código" que={motivo ?? "Abre la app de códigos de tu celular y escribe el número de CRM YaContesto."}>
      <Verificar supabase={supabase} factor={factor} boton="Entrar" />
      <p className="acceso-ayuda">
        ¿Perdiste tu celular o borraste la app? El dueño de la clínica restablece tu código en «Personal». Si eres dueño, pídeselo a
        otro dueño de tu clínica.
      </p>
      <button type="button" className="boton boton-texto" onClick={alSalir}>
        No soy yo: salir
      </button>
    </Columna>
  );
}

// ── La contraseña propia, si entraste con una temporal ────────────────────────────────────────────────

function NuevaContrasena(props: {
  supabase: Cliente;
  alTerminar: (correo: string, contrasena: string) => Promise<void>;
  alSalir: () => void;
}) {
  const { supabase, alTerminar, alSalir } = props;
  const [nueva, setNueva] = useState("");
  const [otraVez, setOtraVez] = useState("");
  const [errores, setErrores] = useState<{ nueva?: string; otraVez?: string; general?: string }>({});
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const problema = problemaDeContrasena(nueva);
    if (problema) return setErrores({ nueva: problema });
    if (nueva !== otraVez) return setErrores({ otraVez: "No es igual a la de arriba." });
    setErrores({});
    setEnviando(true);
    marcarUso();
    const { data } = await supabase.auth.getSession();
    const r = await fetch("/api/contrasena", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify({ nueva }),
    }).catch(() => null);
    if (!r?.ok) {
      setEnviando(false);
      const cuerpo = (await r?.json().catch(() => null)) as { error?: string; campos?: { nueva?: string } } | null;
      return setErrores({ nueva: cuerpo?.campos?.nueva, general: cuerpo?.error ?? "No se pudo guardar. Revisa tu conexión." });
    }
    // Supabase cierra la sesión al cambiar la contraseña: se entra de nuevo con la nueva y el token ya no trae la marca
    await alTerminar(data.session?.user.email ?? "", nueva);
  }

  return (
    <Columna
      titulo="Elige tu contraseña"
      que="Entraste con una contraseña temporal. Elige la tuya: solo tú la sabrás, ni el dueño de la clínica."
    >
      <form className="formulario" onSubmit={guardar} noValidate>
        <Campo
          etiqueta="Tu contraseña nueva"
          ayuda={`Al menos ${LARGO_MINIMO_CONTRASENA} caracteres. Una frase corta sirve.`}
          error={errores.nueva}
          entrada={(p) => (
            <input {...p} className="campo-entrada" type="password" autoComplete="new-password" autoFocus value={nueva} onChange={(e) => setNueva(e.target.value)} />
          )}
        />
        <Campo
          etiqueta="Escríbela otra vez"
          error={errores.otraVez}
          entrada={(p) => (
            <input {...p} className="campo-entrada" type="password" autoComplete="new-password" value={otraVez} onChange={(e) => setOtraVez(e.target.value)} />
          )}
        />
        {errores.general && (
          <p className="campo-error" role="alert">
            {errores.general}
          </p>
        )}
        <div className="formulario-acciones">
          <button className="boton boton-principal" type="submit" disabled={enviando || !nueva || !otraVez}>
            {enviando ? "Guardando…" : "Guardar y entrar"}
          </button>
          <button type="button" className="boton boton-texto" onClick={alSalir}>
            Salir
          </button>
        </div>
      </form>
    </Columna>
  );
}

/** El paso que le toca a quien entra, mientras la sesión no está completa */
export default function Acceso(props: {
  supabase: Cliente;
  etapa: Exclude<Etapa, { tipo: "lista" } | { tipo: "sin_red" }>;
  motivo: string | null;
  alSalir: () => void;
  alEntrarConLaNueva: (correo: string, contrasena: string) => Promise<void>;
}) {
  const { supabase, etapa, motivo, alSalir, alEntrarConLaNueva } = props;
  switch (etapa.tipo) {
    case "quien":
      return <Quien supabase={supabase} motivo={motivo} />;
    case "inscribir":
      return <Inscribir supabase={supabase} alSalir={alSalir} />;
    case "codigo":
      return <Codigo supabase={supabase} factor={etapa.factor} motivo={motivo} alSalir={alSalir} />;
    case "contrasena":
      return <NuevaContrasena supabase={supabase} alTerminar={alEntrarConLaNueva} alSalir={alSalir} />;
  }
}
