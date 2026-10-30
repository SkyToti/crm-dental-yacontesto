/**
 * Adentro (subfase 1.2): la sesión ya está completa. Se lee dónde trabaja quien entró, se elige la empresa y
 * la sucursal activas (sola, si solo hay una) y se muestra la agenda (1.4; antes, Hoy). El dueño abre además
 * «Personal», la bitácora, desde F2.1, «Clínica» (lo que cambia ahí lo vuelven a leer la agenda, con refresco, y la lista de
 * sucursales) y, desde F2.5, el tablero de la semana. Todo lo de aquí se desmonta al cambiar de usuario (App lo monta con la clave del usuario): nada de
 * una persona queda en la pantalla de la siguiente.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, m as motion } from "motion/react";
import type { Session } from "@supabase/supabase-js";
import type { Cliente } from "../supabase";
import { elegirDonde, opcionesDe, type Donde, type Opcion } from "../sesion/donde";
import { almacenLocal, guardarRecientes, leerRecientes, recordar } from "../sesion/recientes";
import type { CopiaDelDia } from "../sinRed/copia";
import { useEnLinea } from "../sinRed/useEnLinea";
import { Arcada, IconoBitacora, IconoBuscar, IconoCaja, IconoClinica, IconoEquipo, IconoTablero } from "../ui/iconos";
import Agenda from "../agenda/Agenda";
import { Bitacora, Caja, Configuracion, Pacientes, Personal, Tablero } from "../perezosas";
import Pantalla from "../ui/PantallaCompleta";
import { dondeTrabajo, NOMBRE_DEL_PUESTO } from "./datos";

const claveDonde = (usuario: string) => `crm.donde.${usuario}`;

function leerDonde(usuario: string): { empresa: string; sucursal: string } | null {
  try {
    const d: unknown = JSON.parse(almacenLocal()?.getItem(claveDonde(usuario)) ?? "null");
    return d && typeof d === "object" && "empresa" in d && "sucursal" in d ? (d as { empresa: string; sucursal: string }) : null;
  } catch {
    return null;
  }
}

function guardarDonde(usuario: string, d: Donde) {
  try {
    almacenLocal()?.setItem(claveDonde(usuario), JSON.stringify({ empresa: d.opcion.empresa_id, sucursal: d.sucursal.id }));
  } catch {
    // se vuelve a preguntar la próxima vez
  }
}

export default function Clinica({
  supabase,
  sesion,
  alCambiarUsuario,
  copia = null,
}: {
  supabase: Cliente;
  sesion: Session;
  alCambiarUsuario: () => void;
  /** sin internet desde que se abrió la app (1.7): la agenda guardada del día, y nada que pida internet */
  copia?: CopiaDelDia | null;
}) {
  const usuario = sesion.user.id;
  const [opciones, setOpciones] = useState<Opcion[] | null>(null);
  // sin opciones: si el dueño lo dio de baja (CRM-H1) o si todavía no tiene sucursal
  const [sinDonde, setSinDonde] = useState<"baja" | "sin_sucursal">("sin_sucursal");
  const [error, setError] = useState<string | null>(null);
  const [donde, setDonde] = useState<Donde | null>(null);
  const [eligiendo, setEligiendo] = useState(false);
  const [personal, setPersonal] = useState(false);
  const [bitacora, setBitacora] = useState(false);
  const [configurando, setConfigurando] = useState(false);
  // la caja de la sucursal activa (F2.4, D6): la ven recepción y el dueño
  const [caja, setCaja] = useState(false);
  // el tablero de la semana (F2.5): solo el dueño
  const [tablero, setTablero] = useState(false);
  // sube con cada cambio en «Clínica» (F2.1): la agenda vuelve a leer sus horarios, y aquí se vuelven a leer las sucursales
  const [refresco, setRefresco] = useState(0);
  const [pacientes, setPacientes] = useState(false);
  // desde una cita: abrir la ficha de su paciente; desde la ficha de un paciente: agendarlo en la agenda
  const [pacienteInicial, setPacienteInicial] = useState<string | null>(null);
  const [agendarA, setAgendarA] = useState<{ id: string; nombre: string } | null>(null);

  const enLinea = useEnLinea();
  // Pacientes, Personal y la bitácora piden internet: con la copia guardada no se ofrecen; si se va, se apagan
  const sinRed = copia ? "oculto" : enLinea ? null : "apagado";

  useEffect(() => {
    if (copia) {
      setOpciones([copia.donde.opcion]);
      setDonde(copia.donde);
      return;
    }
    dondeTrabajo(supabase, usuario)
      .then(({ membresias, sucursales, misSucursales, sinDonde: motivo }) => {
        const o = opcionesDe(membresias, sucursales, misSucursales);
        setSinDonde(motivo);
        setOpciones(o);
        setDonde(elegirDonde(o, leerDonde(usuario)));
        // Para «cambiar de usuario» la próxima vez: su nombre y su correo, nada más
        const nombre = membresias.find((m) => m.nombre)?.nombre ?? sesion.user.email ?? "Sin nombre";
        if (sesion.user.email) {
          const almacen = almacenLocal();
          guardarRecientes(almacen, recordar(leerRecientes(almacen), { correo: sesion.user.email, nombre }));
        }
      })
      .catch((e: Error) => setError(e.message));
  }, [supabase, usuario, sesion.user.email, copia, refresco]);

  const elegir = (d: Donde) => {
    setDonde(d);
    guardarDonde(usuario, d);
    setEligiendo(false);
  };

  // con la copia guardada solo está la agenda de su sucursal: no se cambia de sucursal
  const varias = useMemo(() => !copia && (opciones ?? []).reduce((n, o) => n + o.sucursales.length, 0) > 1, [opciones, copia]);
  const yo = donde?.opcion;
  // El asistente de WhatsApp no ve la lista de pacientes (docs/decisiones/0005): ni el botón, ni la base se la da
  const vePacientes = !!yo && yo.puesto !== "asistente";

  // «/» abre Pacientes desde Hoy, como la búsqueda del prototipo (ya abierta, «/» lleva a su campo)
  useEffect(() => {
    if (!vePacientes || sinRed || pacientes || personal || bitacora || configurando || caja || tablero || eligiendo) return;
    const tecla = (e: KeyboardEvent) => {
      const en = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || en?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setPacientes(true);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [vePacientes, sinRed, pacientes, personal, bitacora, configurando, caja, tablero, eligiendo]);

  if (error) {
    return (
      <main className="inicio">
        <Barra alCambiarUsuario={alCambiarUsuario} />
        <p className="campo-error" role="alert">
          {error}
        </p>
      </main>
    );
  }
  if (!opciones) return <main className="inicio" aria-busy="true" />;
  if (opciones.length === 0) {
    return (
      <main className="inicio">
        <Barra alCambiarUsuario={alCambiarUsuario} />
        {sinDonde === "baja" ? (
          <div className="inicio-vacio">
            <p className="inicio-vacio-titulo">Ya no tienes acceso a esta clínica.</p>
            <p className="inicio-vacio-texto">El dueño te dio de baja. Si es un error, pídele que te reactive en «Personal».</p>
          </div>
        ) : (
          <div className="inicio-vacio">
            <p className="inicio-vacio-titulo">Todavía no tienes sucursal asignada.</p>
            <p className="inicio-vacio-texto">Pídele al dueño de la clínica que te asigne una en «Personal».</p>
          </div>
        )}
      </main>
    );
  }
  if (!donde) {
    return (
      <main className="inicio">
        <Barra alCambiarUsuario={alCambiarUsuario} />
        <ElegirDonde opciones={opciones} alElegir={elegir} />
      </main>
    );
  }

  return (
    <main className="inicio inicio-agenda">
      <Barra alCambiarUsuario={alCambiarUsuario} quien={yo ? `${yo.nombre ?? sesion.user.email} · ${NOMBRE_DEL_PUESTO[yo.puesto]}` : undefined}>
        <motion.button
          layoutId="donde"
          type="button"
          className="inicio-clinica"
          onClick={() => varias && setEligiendo(true)}
          aria-disabled={!varias || undefined}
          aria-label={varias ? `${donde.opcion.empresa}, ${donde.sucursal.nombre}. Cambiar de sucursal` : undefined}
        >
          {donde.opcion.empresa} · {donde.sucursal.nombre}
        </motion.button>
        {vePacientes && sinRed !== "oculto" && (
          <motion.button
            layoutId="pacientes"
            type="button"
            className="boton barra-boton"
            onClick={() => setPacientes(true)}
            disabled={sinRed === "apagado"}
            aria-keyshortcuts="/"
            title={sinRed ? "Pacientes necesita internet" : "Pacientes (tecla /)"}
          >
            <IconoBuscar tam={20} />
            Pacientes
          </motion.button>
        )}
        {(yo?.puesto === "dueno" || yo?.puesto === "recepcion") && sinRed !== "oculto" && (
          <motion.button layoutId="caja" type="button" className="boton barra-boton" onClick={() => setCaja(true)} disabled={sinRed === "apagado"}>
            <IconoCaja tam={20} />
            Caja
          </motion.button>
        )}
        {yo?.puesto === "dueno" && sinRed !== "oculto" && (
          <motion.button layoutId="tablero" type="button" className="boton barra-boton" onClick={() => setTablero(true)} disabled={sinRed === "apagado"}>
            <IconoTablero tam={20} />
            Tablero
          </motion.button>
        )}
        {yo?.puesto === "dueno" && sinRed !== "oculto" && (
          <motion.button layoutId="personal" type="button" className="boton barra-boton" onClick={() => setPersonal(true)} disabled={sinRed === "apagado"}>
            <IconoEquipo tam={20} />
            Personal
          </motion.button>
        )}
        {yo?.puesto === "dueno" && sinRed !== "oculto" && (
          <motion.button layoutId="clinica" type="button" className="boton barra-boton" onClick={() => setConfigurando(true)} disabled={sinRed === "apagado"}>
            <IconoClinica tam={20} />
            Clínica
          </motion.button>
        )}
        {yo?.puesto === "dueno" && sinRed !== "oculto" && (
          <motion.button layoutId="bitacora" type="button" className="boton barra-boton" onClick={() => setBitacora(true)} disabled={sinRed === "apagado"}>
            <IconoBitacora tam={20} />
            Bitácora
          </motion.button>
        )}
      </Barra>

      <Agenda
        supabase={supabase}
        donde={donde}
        usuario={usuario}
        tapada={pacientes || personal || bitacora || configurando || caja || tablero || eligiendo}
        agendarA={agendarA}
        alTerminarDeAgendar={() => setAgendarA(null)}
        alElegirSucursal={(s) => elegir({ opcion: donde.opcion, sucursal: s })}
        alAbrirPaciente={(id) => {
          setPacienteInicial(id);
          setPacientes(true);
        }}
        copia={copia}
        refresco={refresco}
      />

      <footer className="agenda-nota">
        Clínica ficticia y datos de ejemplo · Cada cambio queda en la bitácora con tu nombre
      </footer>

      <AnimatePresence>
        {eligiendo && (
          <Pantalla layoutId="donde" titulo="¿Dónde trabajas hoy?" sub="Lo que ves en la agenda es de la sucursal que elijas." alCerrar={() => setEligiendo(false)}>
            <ElegirDonde opciones={opciones} alElegir={elegir} actual={donde} />
          </Pantalla>
        )}
        {personal && yo && <Personal supabase={supabase} opcion={yo} usuario={usuario} alCerrar={() => setPersonal(false)} />}
        {bitacora && yo && <Bitacora supabase={supabase} opcion={yo} alCerrar={() => setBitacora(false)} />}
        {tablero && yo && <Tablero supabase={supabase} opcion={yo} alCerrar={() => setTablero(false)} />}
        {caja && yo && <Caja supabase={supabase} opcion={yo} sucursal={donde.sucursal} alCerrar={() => setCaja(false)} />}
        {configurando && yo && (
          <Configuracion supabase={supabase} opcion={yo} alCambiar={() => setRefresco((n) => n + 1)} alCerrar={() => setConfigurando(false)} />
        )}
        {pacientes && yo && (
          <Pacientes
            supabase={supabase}
            opcion={yo}
            sucursal={donde.sucursal}
            usuario={usuario}
            puedeImportar={yo.puesto === "dueno"}
            inicial={pacienteInicial}
            alAgendar={(p) => {
              setPacientes(false);
              setPacienteInicial(null);
              setAgendarA({ id: p.id, nombre: p.nombre });
            }}
            alCerrar={() => {
              setPacientes(false);
              setPacienteInicial(null);
            }}
          />
        )}
      </AnimatePresence>
    </main>
  );
}

function Barra({ alCambiarUsuario, quien, children }: { alCambiarUsuario: () => void; quien?: string | undefined; children?: ReactNode }) {
  return (
    <header className="inicio-barra">
      <span className="inicio-marca">
        <Arcada tam={24} />
        CRM YaContesto
      </span>
      <div className="barra-lado">
        {children}
        {quien && <span className="barra-quien">{quien}</span>}
        <button type="button" className="boton barra-boton" onClick={alCambiarUsuario}>
          Cambiar de usuario
        </button>
      </div>
    </header>
  );
}

function ElegirDonde({ opciones, alElegir, actual }: { opciones: Opcion[]; alElegir: (d: Donde) => void; actual?: Donde }) {
  return (
    <section className="donde" aria-label="Elige empresa y sucursal">
      {!actual && (
        <div>
          <h1 className="agenda-titulo">¿Dónde trabajas hoy?</h1>
          <p className="agenda-que">Elige la sucursal. La próxima vez entrarás directo a ella.</p>
        </div>
      )}
      {opciones.map((o) => (
        <div key={o.empresa_id} className="donde-empresa">
          <h2 className="donde-empresa-nombre">
            {o.empresa} <span className="donde-puesto">· {NOMBRE_DEL_PUESTO[o.puesto]}</span>
          </h2>
          <ul className="recientes">
            {o.sucursales.map((s) => (
              <li key={s.id} className="reciente">
                <button
                  type="button"
                  className="reciente-elegir"
                  aria-current={actual?.sucursal.id === s.id || undefined}
                  onClick={() => alElegir({ opcion: o, sucursal: s })}
                >
                  <span className="reciente-nombre">{s.nombre}</span>
                  {actual?.sucursal.id === s.id && <span className="reciente-correo">Donde estás ahora</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
