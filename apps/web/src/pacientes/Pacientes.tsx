/**
 * Pacientes (subfase 1.3): la lista en renglones a la izquierda y la ficha a la derecha; en el teléfono, una sola
 * columna. Crece desde su botón en la barra (DISENO.md §4). Es el Pacientes.tsx del prototipo con los datos de la
 * base, y su búsqueda es la de Buscar.tsx: el campo arriba, las flechas mueven, Enter abre y Esc limpia o regresa.
 * Buscar lo hace la base (public.buscar_pacientes), que perdona errores de dedo y acentos.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m as motion } from "motion/react";
import { edad, telefonoLegible, type DatosPaciente } from "@crm/dominio/pacientes";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Opcion, Sucursal } from "../sesion/donde";
import { Aviso, type DatosAviso } from "../ui/Aviso";
import Pantalla from "../ui/PantallaCompleta";
import { useTelefono } from "../ui/pantalla";
import { buscar, guardar, pagina, POR_PAGINA, type Paciente } from "./datos";
import Ficha from "./Ficha";
import FormularioPaciente from "./FormularioPaciente";
import { Cuenta, Expediente, Importar } from "../perezosas";
import { consultaUtil } from "./logica";

type Derecha = { tipo: "vacio" } | { tipo: "ficha"; paciente: Paciente } | { tipo: "alta" } | { tipo: "editar"; paciente: Paciente };

const datosDe = (p: Paciente): DatosPaciente => ({
  nombre: p.nombre,
  telefono: p.telefono,
  correo: p.correo,
  fecha_nacimiento: p.fecha_nacimiento,
  curp: p.curp,
});

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  sucursal: Sucursal;
  /** quien entró (su id de Supabase Auth): el expediente lo usa para saber si tiene ficha de doctor */
  usuario: string;
  alCerrar: () => void;
  /** el dueño importa la hoja de la clínica (lo «hecho por ti» de la instalación) */
  puedeImportar?: boolean;
  /** abrir de entrada la ficha de este paciente (desde una cita de la agenda) */
  inicial?: string | null;
  /** «Agendar cita» desde su ficha: la agenda lo agenda en el hueco que se toque (1.4) */
  alAgendar?: (p: Paciente) => void;
}

export default function Pacientes({ supabase, opcion, sucursal, usuario, alCerrar, puedeImportar = false, inicial = null, alAgendar }: Props) {
  const empresa = opcion.empresa_id;
  const telefono = useTelefono();
  const hoy = fechaLocalYMD(new Date(), sucursal.zona_horaria);
  const campo = useRef<HTMLInputElement>(null);

  const [q, setQ] = useState("");
  const [consulta, setConsulta] = useState<string | null>(null);
  // La lista y la búsqueda para la que se cargó: mientras llega la nueva, la de antes no se hace pasar por ella
  const [resultado, setResultado] = useState<{ para: string | null; pacientes: Paciente[] } | null>(null);
  const lista = resultado?.pacientes ?? null;
  const cargando = resultado === null || resultado.para !== consulta;
  const cambiarEnLista = (p: Paciente) => setResultado((r) => r && { ...r, pacientes: r.pacientes.map((x) => (x.id === p.id ? p : x)) });
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState(-1);
  const [derecha, setDerecha] = useState<Derecha>({ tipo: "vacio" });
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [importando, setImportando] = useState(false);
  // El expediente (1.6) lo ven el dueño y los doctores; recepción y el asistente, no (docs/decisiones/0005)
  const [expediente, setExpediente] = useState<Paciente | null>(null);
  const veExpediente = opcion.puesto === "dueno" || opcion.puesto === "doctor";
  // La cuenta (F2.4, D6): el dinero lo ven el dueño, los doctores y recepción; el asistente, no
  const [cuenta, setCuenta] = useState<Paciente | null>(null);
  const veCuenta = opcion.puesto !== "asistente";
  // estable: el aviso cuenta sus 6 s desde que aparece, no desde la última tecla
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const version = useRef(0);

  // Lo que se escribe se busca cuando se deja de teclear un momento, y solo si vale la pena (logica.ts)
  useEffect(() => {
    const t = window.setTimeout(() => setConsulta(consultaUtil(q)), 180);
    return () => window.clearTimeout(t);
  }, [q]);

  /**
   * La lista desde arriba: la búsqueda si la hay; si no, la primera página en orden alfabético. `enfocar`: el que
   * se acaba de dar de alta, para que la ficha se quede con él y no salte al primero de la búsqueda.
   */
  const cargar = useCallback(async (enfocar?: string) => {
    const v = ++version.current;
    setError(null);
    try {
      if (consulta) {
        const encontrados = await buscar(supabase, empresa, consulta);
        if (v !== version.current) return;
        setResultado({ para: consulta, pacientes: encontrados });
        setSel(enfocar ? encontrados.findIndex((p) => p.id === enfocar) : encontrados.length ? 0 : -1);
      } else {
        const p = await pagina(supabase, empresa, 0);
        if (v !== version.current) return;
        setResultado({ para: null, pacientes: p.pacientes });
        setTotal(p.total);
        setSel(-1);
      }
    } catch (e) {
      if (v === version.current) setError((e as Error).message);
    }
  }, [supabase, empresa, consulta]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const verMas = async () => {
    if (!lista || consulta) return;
    const v = version.current;
    try {
      const p = await pagina(supabase, empresa, lista.length);
      if (v !== version.current) return;
      setResultado({ para: null, pacientes: [...lista, ...p.pacientes] });
      setTotal(p.total);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // En la PC y la tableta, la ficha sigue al renglón elegido con las flechas (un momento después, para no pedir
  // las citas de cada renglón por el que se pasa). En el teléfono se abre al tocarlo.
  const elegido = lista && sel >= 0 ? lista[sel] : undefined;
  useEffect(() => {
    if (telefono || !elegido) return;
    const t = window.setTimeout(() => {
      setDerecha((d) => (d.tipo === "alta" || d.tipo === "editar" ? d : { tipo: "ficha", paciente: elegido }));
    }, 150);
    return () => window.clearTimeout(t);
  }, [elegido, telefono]);

  // En la PC el foco empieza en la búsqueda (después de «Regresar», que es donde lo pone la pantalla); «/» lo trae
  useEffect(() => {
    let r = 0;
    if (!telefono) r = requestAnimationFrame(() => (r = requestAnimationFrame(() => campo.current?.focus({ preventScroll: true }))));
    const tecla = (e: KeyboardEvent) => {
      const en = e.target as HTMLElement | null;
      if (e.key !== "/" || en?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      campo.current?.focus();
    };
    window.addEventListener("keydown", tecla);
    return () => {
      cancelAnimationFrame(r);
      window.removeEventListener("keydown", tecla);
    };
  }, [telefono]);

  const abrir = (p: Paciente) => setDerecha({ tipo: "ficha", paciente: p });

  /** Abre la ficha de alguien que quizá no está en la lista de ahora (un duplicado) */
  const abrirPorId = async (id: string) => {
    const enLista = lista?.find((p) => p.id === id);
    if (enLista) return abrir(enLista);
    const { data } = await supabase
      .from("pacientes")
      .select("id, nombre, telefono, correo, fecha_nacimiento, curp, activo, creado_en, pre_registro")
      .eq("id", id)
      .maybeSingle();
    if (data) abrir(data);
  };

  // Desde una cita: su paciente, de entrada
  useEffect(() => {
    if (inicial) void abrirPorId(inicial);
  }, [inicial]); // eslint: solo cuando cambia el paciente que se pide

  const alGuardar = (p: Paciente, antes: Paciente | null) => {
    abrir(p);
    if (!antes) {
      void cargar(p.id); // la lista, en su orden, ya con el nuevo (y la cifra al día)
      setAviso({ texto: `Se dio de alta a ${p.nombre}.` });
      return;
    }
    cambiarEnLista(p);
    setAviso({
      texto: `Se guardaron los cambios de ${p.nombre}.`,
      deshacer: () => {
        void guardar(supabase, empresa, datosDe(antes), antes.id).then((r) => {
          if ("errores" in r) return setAviso({ texto: `No se pudo deshacer: ${Object.values(r.errores)[0] ?? "intenta de nuevo"}` });
          cambiarEnLista(r.paciente);
          abrir(r.paciente);
          setAviso({ texto: `Se deshizo el cambio: ${r.paciente.nombre} quedó como estaba.` });
        });
      },
    });
  };

  const alEsc = () => {
    if (derecha.tipo === "alta" || derecha.tipo === "editar") {
      setDerecha(derecha.tipo === "editar" ? { tipo: "ficha", paciente: derecha.paciente } : { tipo: "vacio" });
      return true;
    }
    if (telefono && derecha.tipo === "ficha") {
      setDerecha({ tipo: "vacio" });
      return true;
    }
    if (q) {
      setQ("");
      return true;
    }
    return false;
  };

  const enFicha = derecha.tipo !== "vacio";
  const sub =
    opcion.sucursales.length > 1 ? `Los de toda ${opcion.empresa}: cualquier sucursal los atiende.` : `Los de ${opcion.empresa}.`;

  return (
    <Pantalla
      layoutId="pacientes"
      titulo="Pacientes"
      sub={sub}
      clase="pacientes"
      alCerrar={alCerrar}
      alEsc={alEsc}
      lado={
        <div className="pac-lado">
          {total !== null && (
            <p className="agenda-cifra">
              <span className="agenda-cifra-valor">{total.toLocaleString("es-MX")}</span>
              <span className="agenda-cifra-etiqueta">{total === 1 ? "paciente" : "pacientes"}</span>
            </p>
          )}
          {puedeImportar && (
            <motion.button layoutId="importar" type="button" className="boton" onClick={() => setImportando(true)}>
              Importar
            </motion.button>
          )}
          <button type="button" className="boton boton-principal" onClick={() => setDerecha({ tipo: "alta" })}>
            Nuevo paciente
          </button>
        </div>
      }
    >
      <div className="pac-cuerpo">
        <div className="pac-lista-col" data-oculta={(telefono && enFicha) || undefined}>
          <div className="buscar pac-buscar" role="search">
            <input
              ref={campo}
              className="buscar-campo pac-buscar-campo"
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls="pac-lista"
              aria-activedescendant={elegido ? `pac-${elegido.id}` : undefined}
              aria-label="Buscar paciente por nombre, teléfono o CURP"
              placeholder="Buscar por nombre, teléfono o CURP"
              autoComplete="off"
              spellCheck={false}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                const n = lista?.length ?? 0;
                if (e.key === "ArrowDown" && n) {
                  e.preventDefault();
                  setSel((s) => Math.min(n - 1, s + 1));
                } else if (e.key === "ArrowUp" && n) {
                  e.preventDefault();
                  setSel((s) => Math.max(0, s - 1));
                } else if (e.key === "Enter" && elegido) {
                  e.preventDefault();
                  abrir(elegido);
                }
              }}
            />
          </div>
          <p className="pac-cuenta" aria-live="polite">
            {cargando
              ? consulta && `Buscando «${consulta}»…`
              : consulta
                ? lista?.length === 0
                  ? `Nadie coincide con «${consulta}».`
                  : `${lista?.length} ${lista?.length === 1 ? "coincide" : "coinciden"} con «${consulta}»`
                : "De la A a la Z"}
          </p>
          {error && (
            <p className="campo-error" role="alert">
              {error}
            </p>
          )}
          <ul id="pac-lista" className="pac-lista" role="listbox" aria-label="Pacientes" aria-busy={cargando && !error}>
            {lista?.map((p, i) => (
              <li
                key={p.id}
                id={`pac-${p.id}`}
                role="option"
                aria-selected={i === sel}
                className="pac-fila"
                data-abierta={(derecha.tipo === "ficha" && derecha.paciente.id === p.id) || undefined}
                onClick={() => {
                  setSel(i);
                  abrir(p);
                }}
              >
                <span className="pac-fila-nombre">{p.nombre}</span>
                <span className="pac-fila-meta">
                  {[
                    p.telefono ? telefonoLegible(p.telefono) : "Sin teléfono",
                    p.fecha_nacimiento && `${edad(p.fecha_nacimiento, hoy)} años`,
                    p.pre_registro && "pre-registro de WhatsApp",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          {!cargando && consulta && lista?.length === 0 && (
            <p className="pac-vacio">Revisa cómo se escribe, o búscalo por su teléfono. Si es alguien nuevo, dalo de alta.</p>
          )}
          {!consulta && lista && total !== null && lista.length < total && (
            <button type="button" className="boton pac-mas" onClick={() => void verMas()}>
              Ver {Math.min(POR_PAGINA, total - lista.length)} más · quedan {(total - lista.length).toLocaleString("es-MX")}
            </button>
          )}
        </div>

        <div className="pac-derecha" data-oculta={(telefono && !enFicha) || undefined}>
          {derecha.tipo === "vacio" && (
            <div className="pac-ficha pac-ficha-vacia">
              <p>Busca a un paciente por su nombre, su teléfono o su CURP, o elígelo de la lista.</p>
            </div>
          )}
          {derecha.tipo === "ficha" && (
            <Ficha
              key={derecha.paciente.id}
              supabase={supabase}
              paciente={derecha.paciente}
              zona={sucursal.zona_horaria}
              hoy={hoy}
              todasLasSucursales={opcion.puesto === "dueno"}
              alEditar={() => setDerecha({ tipo: "editar", paciente: derecha.paciente })}
              alAgendar={alAgendar && (() => alAgendar(derecha.paciente))}
              alExpediente={veExpediente ? () => setExpediente(derecha.paciente) : undefined}
              alCuenta={veCuenta ? () => setCuenta(derecha.paciente) : undefined}
              alVolver={telefono ? () => setDerecha({ tipo: "vacio" }) : undefined}
            />
          )}
          {(derecha.tipo === "alta" || derecha.tipo === "editar") && (
            <FormularioPaciente
              key={derecha.tipo === "editar" ? derecha.paciente.id : "alta"}
              supabase={supabase}
              empresa={empresa}
              hoy={hoy}
              inicial={derecha.tipo === "editar" ? derecha.paciente : null}
              aviso={opcion.aviso}
              alGuardar={alGuardar}
              alCancelar={() => setDerecha(derecha.tipo === "editar" ? { tipo: "ficha", paciente: derecha.paciente } : { tipo: "vacio" })}
              alVerFicha={(id) => void abrirPorId(id)}
            />
          )}
        </div>
      </div>

      <p className="agenda-nota">
        Datos de ejemplo, ficticios · La búsqueda perdona errores de dedo y acentos · Cada alta y cada cambio quedan en la bitácora con tu nombre
      </p>
      <AnimatePresence>{aviso && <Aviso key={aviso.texto} aviso={aviso} alCerrar={cerrarAviso} />}</AnimatePresence>
      <AnimatePresence>
        {importando && (
          <Importar supabase={supabase} opcion={opcion} sucursal={sucursal} alCerrar={() => setImportando(false)} alImportar={() => void cargar()} />
        )}
        {expediente && (
          <Expediente supabase={supabase} opcion={opcion} sucursal={sucursal} usuario={usuario} paciente={expediente} alCerrar={() => setExpediente(null)} />
        )}
        {cuenta && <Cuenta supabase={supabase} opcion={opcion} sucursal={sucursal} paciente={cuenta} alCerrar={() => setCuenta(null)} />}
      </AnimatePresence>
    </Pantalla>
  );
}
