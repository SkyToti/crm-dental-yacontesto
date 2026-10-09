/**
 * Quién abrió el expediente (subfase 1.6): lo ve solo el dueño (las reglas por fila de public.consultas). Cada lectura de
 * una parte deja su renglón; aquí se juntan las seguidas de una misma persona en una visita, con lo que abrió. Mirar
 * esta lista no es abrir el expediente (no trae nada clínico): no deja renglón.
 */
import { useEffect, useState } from "react";
import { agruparConsultas, NOMBRE_PARTE, type Visita } from "@crm/dominio/expediente";
import { NOMBRE_DEL_PUESTO, type Puesto } from "../clinica/datos";
import { consultasDe } from "./datos";
import type { ContextoExpediente } from "./Expediente";
import { fechaHora } from "./logica";

export default function Consultas({ ctx }: { ctx: ContextoExpediente }) {
  const [visitas, setVisitas] = useState<Visita[] | null>(null);
  const [lecturas, setLecturas] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    consultasDe(ctx.supabase, ctx.paciente.id)
      .then((c) => {
        setLecturas(c.length);
        setVisitas(agruparConsultas(c));
      })
      .catch((e: Error) => setError(e.message));
  }, [ctx.supabase, ctx.paciente.id]);

  const zona = ctx.sucursal.zona_horaria;
  const partes = (v: Visita) => {
    const nombres = v.partes.map((p) => NOMBRE_PARTE[p]);
    return nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0];
  };

  return (
    <section className="exp-consultas" aria-label="Quién abrió este expediente">
      <p className="exp-cuenta" aria-live="polite">
        {visitas === null
          ? "Leyendo quién lo abrió…"
          : lecturas === 0
            ? "Nadie lo ha abierto todavía."
            : `${lecturas} ${lecturas === 1 ? "lectura" : "lecturas"} en ${visitas.length} ${visitas.length === 1 ? "visita" : "visitas"}, de la más reciente a la más vieja.`}
      </p>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      {visitas && visitas.length > 0 && (
        <ol className="exp-lista exp-visitas">
          {visitas.map((v) => (
            <li key={`${v.usuario_id}-${v.desde}`} className="exp-visita">
              <span className="exp-fila-titulo">
                {ctx.personas.get(v.usuario_id) ?? "Alguien que ya no está en el equipo"} · {NOMBRE_DEL_PUESTO[v.puesto as Puesto] ?? v.puesto}
              </span>
              <span className="exp-fila-meta">
                Abrió {partes(v)} · {fechaHora(v.hasta, zona)}
                {v.lecturas > 1 ? ` · ${v.lecturas} lecturas desde las ${fechaHora(v.desde, zona).split(", ")[1]}` : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="exp-pista">Solo tú, como dueño, ves esta lista. Nadie la puede cambiar ni borrar, ni la llave maestra.</p>
    </section>
  );
}
