/**
 * «Clínica» (F2.1; docs/decisiones/0014): el dueño configura su clínica sin llamar a YaContesto. Las sucursales con su
 * domicilio y su zona, los turnos de cada doctor, los días cerrados y abiertos por fecha, los servicios con su precio, los
 * sillones y el enlace del aviso de privacidad.
 *
 * Solo la ve el dueño (la barra no le enseña el botón a nadie más), y decide la base: la matriz 0005 le deja cambiar esto al
 * dueño y a nadie más, y la bitácora anota cada cambio con su nombre. Todo se lee de una vez (leerLaClinica); después de
 * cada cambio se vuelve a leer, la agenda también (alCambiar), y el aviso ofrece deshacerlo cuando se puede.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Opcion } from "../sesion/donde";
import { marcarUso } from "../sesion/uso";
import { Aviso, type DatosAviso } from "../ui/Aviso";
import Pantalla from "../ui/PantallaCompleta";
import AvisoDePrivacidad from "./AvisoDePrivacidad";
import { leerLaClinica, type LaClinica } from "./datos";
import Horarios from "./Horarios";
import PorFecha from "./PorFecha";
import Servicios from "./Servicios";
import Sillones from "./Sillones";
import Sucursales from "./Sucursales";

type Pestana = "sucursales" | "horarios" | "por-fecha" | "servicios" | "sillones" | "aviso";
const PESTANAS: [Pestana, string][] = [
  ["sucursales", "Sucursales"],
  ["horarios", "Horarios"],
  ["por-fecha", "Días cerrados y abiertos"],
  ["servicios", "Servicios"],
  ["sillones", "Sillones"],
  ["aviso", "Aviso de privacidad"],
];

/** Lo que cada pestaña necesita: la clínica leída, con qué escribir y cómo responder a un cambio */
export interface Contexto {
  supabase: Cliente;
  empresa: string;
  clinica: LaClinica;
  /** hoy, en la hora de la primera sucursal: lo de por fecha se divide en próximo y pasado */
  hoy: string;
  /** un cambio quedó: el aviso (con «Deshacer» si se puede), y se vuelven a leer la clínica y la agenda */
  hecho: (texto: string, deshacer?: () => Promise<string | null>) => void;
}

export default function Configuracion({ supabase, opcion, alCambiar, alCerrar }: { supabase: Cliente; opcion: Opcion; alCambiar: () => void; alCerrar: () => void }) {
  const [clinica, setClinica] = useState<LaClinica | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>("sucursales");
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const cerrarAviso = useMemo(() => () => setAviso(null), []);

  const leer = useCallback(
    () =>
      leerLaClinica(supabase, opcion.empresa_id)
        .then((c) => {
          setClinica(c);
          setError(null);
        })
        .catch((e: Error) => setError(e.message)),
    [supabase, opcion.empresa_id],
  );
  useEffect(() => {
    void leer();
  }, [leer]);

  const hecho = useCallback(
    (texto: string, deshacer?: () => Promise<string | null>) => {
      marcarUso();
      void leer();
      alCambiar();
      setAviso({
        texto,
        ...(deshacer && {
          deshacer: () =>
            void deshacer().then((problema) => {
              void leer();
              alCambiar();
              if (problema) setAviso({ texto: problema });
            }),
        }),
      });
    },
    [leer, alCambiar],
  );

  const zona = clinica?.sucursales[0]?.zona_horaria ?? opcion.sucursales[0]?.zona_horaria ?? "America/Mexico_City";
  const ctx: Contexto | null = clinica && { supabase, empresa: opcion.empresa_id, clinica, hoy: fechaLocalYMD(new Date(), zona), hecho };

  return (
    <Pantalla
      layoutId="clinica"
      titulo="Clínica"
      sub={`Cómo trabaja ${opcion.empresa}: lo que usan la agenda, tu equipo y la recepcionista de WhatsApp. Solo tú la ves.`}
      clase="configuracion"
      alCerrar={alCerrar}
    >
      <div className="conf-cuerpo" aria-busy={!ctx && !error}>
        <div className="agenda-unidades conf-pestanas" role="tablist" aria-label="Partes de la clínica">
          {PESTANAS.map(([id, nombre]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`conf-pestana-${id}`}
              aria-selected={pestana === id}
              aria-controls={`conf-panel-${id}`}
              className="agenda-unidad"
              onClick={() => setPestana(id)}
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
        {ctx && (
          <div id={`conf-panel-${pestana}`} role="tabpanel" aria-labelledby={`conf-pestana-${pestana}`} className="conf-panel">
            {pestana === "sucursales" && <Sucursales ctx={ctx} />}
            {pestana === "horarios" && <Horarios ctx={ctx} />}
            {pestana === "por-fecha" && <PorFecha ctx={ctx} />}
            {pestana === "servicios" && <Servicios ctx={ctx} />}
            {pestana === "sillones" && <Sillones ctx={ctx} />}
            {pestana === "aviso" && <AvisoDePrivacidad ctx={ctx} />}
          </div>
        )}
      </div>
      <p className="agenda-nota">Clínica ficticia y datos de ejemplo · Cada cambio queda en la bitácora con tu nombre</p>
      <AnimatePresence>{aviso && <Aviso key={aviso.texto} aviso={aviso} alCerrar={cerrarAviso} />}</AnimatePresence>
    </Pantalla>
  );
}
