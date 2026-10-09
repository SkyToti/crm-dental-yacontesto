/**
 * La imagen de una firma guardada (subfase 1.6). La trae de Storage, que solo la da a quien abrió este expediente hace
 * menos de 10 minutos, y compara su huella SHA-256 con la que se guardó al firmar: si no coincide, lo dice.
 */
import { useEffect, useState } from "react";
import { NOMBRE_QUIEN } from "@crm/dominio/expediente";
import type { Cliente } from "../supabase";
import { bajarFirma, type FirmaGuardada } from "./datos";

export default function ImagenFirma({ supabase, firma }: { supabase: Cliente; firma: FirmaGuardada }) {
  const [imagen, setImagen] = useState<{ url: string; verificada: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    let url: string | null = null;
    bajarFirma(supabase, firma)
      .then((r) => {
        url = r.url;
        if (vigente) setImagen(r);
        else URL.revokeObjectURL(r.url);
      })
      .catch((e: Error) => vigente && setError(e.message));
    return () => {
      vigente = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [supabase, firma]);

  const quien = firma.quien === "representante" && firma.parentesco ? `${NOMBRE_QUIEN.representante} (${firma.parentesco})` : NOMBRE_QUIEN[firma.quien];
  return (
    <figure className="exp-firma" data-huella={imagen ? (imagen.verificada ? "bien" : "mal") : undefined}>
      <div className="exp-firma-imagen" aria-busy={!imagen && !error}>
        {imagen && <img src={imagen.url} alt={`Firma de ${firma.nombre}`} />}
        {error && <span className="campo-error">{error}</span>}
      </div>
      <figcaption className="exp-firma-pie">
        <span className="exp-firma-nombre">{firma.nombre}</span>
        <span>{quien}</span>
        {imagen && (
          <span className="exp-firma-huella">{imagen.verificada ? "Es la imagen que se firmó (huella comprobada)" : "Esta imagen no coincide con la que se firmó"}</span>
        )}
      </figcaption>
    </figure>
  );
}
