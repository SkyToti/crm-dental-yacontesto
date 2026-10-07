import { useEffect } from "react";
import { m as motion } from "motion/react";

export interface DatosAviso {
  texto: string;
  /** hay algo que deshacer */
  deshacer?: () => void;
  /** un choque: se queda hasta que se deshaga o se mueva otra cosa */
  choque?: boolean;
}

/**
 * La confirmación discreta de un cambio, con «Deshacer»: la misma en la agenda, los pacientes y el
 * expediente (DISENO.md §5). Se va sola a los 6 s; la de un choque se queda.
 */
export function Aviso({ aviso, alCerrar, clase }: { aviso: DatosAviso; alCerrar: () => void; clase?: string }) {
  useEffect(() => {
    if (aviso.choque) return;
    const t = window.setTimeout(alCerrar, 6000);
    return () => window.clearTimeout(t);
  }, [aviso, alCerrar]);
  return (
    <motion.div
      className={`agenda-aviso ${clase ?? ""}`}
      data-choque={aviso.choque || undefined}
      role="status"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <span className="agenda-aviso-texto">{aviso.texto}</span>
      {aviso.deshacer && (
        <button
          type="button"
          className="agenda-aviso-deshacer"
          onClick={() => {
            aviso.deshacer?.();
            alCerrar();
          }}
        >
          Deshacer
        </button>
      )}
    </motion.div>
  );
}
