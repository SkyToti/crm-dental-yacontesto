/**
 * Quién firma y su firma con el dedo (subfase 1.6): el paciente o su representante (con su parentesco), o un testigo.
 * Lo usan el cierre de una nota (NOM-013-SSA2-2015, 9.3.7) y el consentimiento (9.6.9.11).
 */
import { useId, type Ref } from "react";
import type { Quien } from "@crm/dominio/expediente";
import { Campo } from "../sesion/Acceso";
import { Firma, type ManejoFirma } from "../ui/Firma";

export interface DatosFirmante {
  quien: Quien;
  nombre: string;
  parentesco: string;
}

interface Props {
  titulo: string;
  valor: DatosFirmante;
  alCambiar: (valor: DatosFirmante) => void;
  /** el paciente que firma por sí mismo (al elegir «Paciente» se pone su nombre) */
  paciente?: string;
  firma: Ref<ManejoFirma>;
  errores?: Partial<Record<"nombre" | "parentesco" | "firma", string>>;
}

export default function Firmante({ titulo, valor, alCambiar, paciente, firma, errores = {} }: Props) {
  const grupo = useId();
  const porElPaciente = valor.quien !== "testigo";
  return (
    <fieldset className="exp-firmante">
      <legend className="exp-firmante-titulo">{titulo}</legend>
      {porElPaciente && (
        <div className="exp-quien" role="radiogroup" aria-label="Quién firma">
          {(["paciente", "representante"] as const).map((q) => (
            <label key={q} className="opcion">
              <input
                type="radio"
                name={grupo}
                checked={valor.quien === q}
                onChange={() =>
                  alCambiar({ ...valor, quien: q, nombre: q === "paciente" && paciente ? paciente : valor.quien === "paciente" ? "" : valor.nombre })
                }
              />
              <span>{q === "paciente" ? "El paciente" : "Su representante (madre, padre o tutor)"}</span>
            </label>
          ))}
        </div>
      )}
      <div className="exp-firmante-datos">
        <Campo
          etiqueta="Nombre completo"
          error={errores.nombre}
          entrada={(p) => (
            <input {...p} className="campo-entrada" autoComplete="off" value={valor.nombre} onChange={(e) => alCambiar({ ...valor, nombre: e.target.value })} />
          )}
        />
        {valor.quien === "representante" && (
          <Campo
            etiqueta="Parentesco"
            error={errores.parentesco}
            entrada={(p) => (
              <input {...p} className="campo-entrada" autoComplete="off" value={valor.parentesco} onChange={(e) => alCambiar({ ...valor, parentesco: e.target.value })} />
            )}
          />
        )}
      </div>
      <Firma ref={firma} etiqueta={`Firma de ${valor.nombre.trim() || (porElPaciente ? "quien firma por el paciente" : "el testigo")}`} />
      {errores.firma && (
        <span className="campo-error" role="alert">
          {errores.firma}
        </span>
      )}
    </fieldset>
  );
}
