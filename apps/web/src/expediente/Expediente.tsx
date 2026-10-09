/**
 * El expediente de un paciente (subfase 1.6; docs/decisiones/0010): crece desde «Expediente» en su ficha y regresa a
 * ella (DISENO.md §4). Lo ven el dueño y los doctores; escribe solo quien tiene su ficha de doctor. Cada pestaña lee su
 * parte la primera vez que se abre, y cada lectura deja su renglón en consultas: por eso no se lee todo de entrada. Las
 * pestañas ya abiertas se quedan montadas (cambiar de pestaña no vuelve a leer).
 */
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { edad as edadDe } from "@crm/dominio/pacientes";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Opcion, Sucursal } from "../sesion/donde";
import type { Paciente } from "../pacientes/datos";
import { Aviso, type DatosAviso } from "../ui/Aviso";
import Pantalla from "../ui/PantallaCompleta";
import Consentimientos from "./Consentimientos";
import Consultas from "./Consultas";
import { nombresDe } from "./datos";
import Historia from "./Historia";
import Notas from "./Notas";
import PanelOdontograma from "./PanelOdontograma";

type Pestana = "notas" | "historia" | "odontograma" | "consentimientos" | "consultas";

export interface ContextoExpediente {
  supabase: Cliente;
  empresa: string;
  empresaNombre: string;
  sucursal: Sucursal;
  paciente: Paciente;
  usuario: string;
  edad: number | null;
  /** la ficha de doctor de quien entró: sin ella se lee, pero no se escribe (docs/decisiones/0005) */
  miFicha: string | null;
  doctores: ReadonlyMap<string, { nombre: string; cedula: string | null }>;
  personas: ReadonlyMap<string, string>;
  avisar: (aviso: DatosAviso) => void;
}

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  sucursal: Sucursal;
  usuario: string;
  paciente: Paciente;
  alCerrar: () => void;
}

export default function Expediente({ supabase, opcion, sucursal, usuario, paciente, alCerrar }: Props) {
  const esDueno = opcion.puesto === "dueno";
  const pestanas: [Pestana, string][] = [
    ["notas", "Notas"],
    ["historia", "Historia clínica"],
    ["odontograma", "Odontograma"],
    ["consentimientos", "Consentimientos"],
    ...(esDueno ? ([["consultas", "Quién lo abrió"]] as [Pestana, string][]) : []),
  ];
  const [pestana, setPestana] = useState<Pestana>("notas");
  const [abiertas, setAbiertas] = useState<Set<Pestana>>(() => new Set(["notas"]));
  const [nombres, setNombres] = useState<Awaited<ReturnType<typeof nombresDe>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const cerrarAviso = useCallback(() => setAviso(null), []);

  useEffect(() => {
    nombresDe(supabase, opcion.empresa_id, usuario)
      .then(setNombres)
      .catch((e: Error) => setError(e.message));
  }, [supabase, opcion.empresa_id, usuario]);

  const elegir = (p: Pestana) => {
    setPestana(p);
    setAbiertas((a) => (a.has(p) ? a : new Set([...a, p])));
  };

  const hoy = fechaLocalYMD(new Date(), sucursal.zona_horaria);
  const edad = paciente.fecha_nacimiento ? edadDe(paciente.fecha_nacimiento, hoy) : null;
  const ctx: ContextoExpediente | null = nombres && {
    supabase,
    empresa: opcion.empresa_id,
    empresaNombre: opcion.empresa,
    sucursal,
    paciente,
    usuario,
    edad,
    miFicha: nombres.miFicha,
    doctores: nombres.doctores,
    personas: nombres.personas,
    avisar: setAviso,
  };

  return (
    <Pantalla
      layoutId="expediente"
      titulo={paciente.nombre}
      sub={`Expediente clínico${edad !== null ? ` · ${edad} años` : ""} · Lo ven el dueño y los doctores, y cada vez que alguien lo abre queda anotado.`}
      clase="expediente"
      alCerrar={alCerrar}
    >
      <div className="exp-cuerpo" aria-busy={!ctx && !error}>
        {/* las pestañas, debajo del título, como las sucursales en la agenda: así caben las cinco del dueño */}
        <div className="agenda-unidades exp-pestanas" role="tablist" aria-label="Partes del expediente">
          {pestanas.map(([id, nombre]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`exp-pestana-${id}`}
              aria-selected={pestana === id}
              aria-controls={`exp-panel-${id}`}
              className="agenda-unidad"
              onClick={() => elegir(id)}
            >
              {nombre}
            </button>
          ))}
        </div>
        {error && (
          <p className="campo-error" role="alert">
            {error}
          </p>
        )}
        {ctx &&
          pestanas.map(([id]) =>
            abiertas.has(id) ? (
              <div key={id} id={`exp-panel-${id}`} role="tabpanel" aria-labelledby={`exp-pestana-${id}`} className="exp-panel" hidden={pestana !== id}>
                {id === "notas" && <Notas ctx={ctx} />}
                {id === "historia" && <Historia ctx={ctx} />}
                {id === "odontograma" && <PanelOdontograma ctx={ctx} />}
                {id === "consentimientos" && <Consentimientos ctx={ctx} />}
                {id === "consultas" && <Consultas ctx={ctx} />}
              </div>
            ) : null,
          )}
      </div>
      <p className="agenda-nota">Datos de ejemplo, ficticios · Lo cerrado no cambia: se corrige con una adenda · Cada lectura queda anotada</p>
      <AnimatePresence>{aviso && <Aviso key={aviso.texto} aviso={aviso} alCerrar={cerrarAviso} />}</AnimatePresence>
    </Pantalla>
  );
}
