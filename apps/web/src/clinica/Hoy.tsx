import { useEffect, useState } from "react";
import { diaLegible, horaLegible } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Donde } from "../sesion/donde";
import { IconoHoy } from "../ui/iconos";
import { citasDeHoy, type CitaDeHoy, type EstadoCita } from "./datos";

const ESTADO: Record<EstadoCita, string> = {
  agendada: "Agendada",
  en_sillon: "En sillón",
  atendida: "Atendida",
  no_llego: "No llegó",
  cancelada: "Cancelada",
};

/** La hora de la sucursal, al minuto (se revisa cada 15 s para no quedarse atrás al cambiar de minuto) */
function useAhora(): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return ahora;
}

/**
 * Hoy en la sucursal activa: las citas del día, solo para leer. Es lo mínimo para ver lo de cada puesto; la
 * agenda de verdad (crear, mover, arrastrar) llega en la subfase 1.4.
 */
export default function Hoy({ supabase, donde }: { supabase: Cliente; donde: Donde }) {
  const ahora = useAhora();
  const zona = donde.sucursal.zona_horaria;
  const dia = diaLegible(ahora, zona);
  const [citas, setCitas] = useState<CitaDeHoy[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    setCitas(null);
    setError(null);
    citasDeHoy(supabase, donde.sucursal)
      .then((c) => vigente && setCitas(c))
      .catch((e: Error) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
    // el día cambia a medianoche de la sucursal: entonces se vuelve a pedir
  }, [supabase, donde.sucursal, dia]);

  const vivas = citas?.filter((c) => c.estado !== "cancelada").length ?? 0;

  return (
    <>
      <div className="agenda-cabeza">
        <div>
          <h1 className="agenda-titulo">Hoy</h1>
          <p className="agenda-que inicio-fecha">
            <span>{dia}</span>
            <span className="inicio-ahora">
              <span className="inicio-punto" aria-hidden="true" />
              <span>
                <span className="sr-only">Ahora: </span>
                {horaLegible(ahora, zona)}
              </span>
            </span>
          </p>
        </div>
        {citas && citas.length > 0 && (
          <p className="agenda-cifra">
            <span className="agenda-cifra-valor">{vivas}</span>
            <span className="agenda-cifra-etiqueta">{vivas === 1 ? "cita" : "citas"} en {donde.sucursal.nombre}</span>
          </p>
        )}
      </div>

      <section className="hoy" aria-label={`Las citas de hoy en ${donde.sucursal.nombre}`} aria-busy={citas === null && !error}>
        {error && (
          <p className="campo-error" role="alert">
            {error}
          </p>
        )}
        {citas?.length === 0 && (
          <div className="inicio-vacio">
            <IconoHoy tam={28} />
            <p className="inicio-vacio-titulo">Hoy no hay citas en {donde.sucursal.nombre}.</p>
            <p className="inicio-vacio-texto">Para agendar, falta la agenda de verdad (subfase 1.4).</p>
          </div>
        )}
        {citas && citas.length > 0 && (
          <ol className="citas">
            {citas.map((c) => (
              <li key={c.id} className="cita" data-estado={c.estado}>
                <span className="cita-hora">
                  {horaLegible(c.inicio, zona)} – {horaLegible(c.fin, zona)}
                </span>
                <span className="cita-quien">{c.paciente ?? "Paciente"}</span>
                <span className="cita-estado">{ESTADO[c.estado]}</span>
                <span className="cita-detalle">{[c.servicio, c.doctor, c.sillon].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
