/**
 * Lo que comparten las pestañas de «Clínica» (F2.1): las horas de los turnos, cómo se dice una fecha o un rango, el campo
 * de elegir con su etiqueta afuera (como Campo) y los motivos de un toque con «Otro…».
 */
import { useId, useState, type ReactNode, type SelectHTMLAttributes } from "react";
import { diaLargo } from "../agenda/logica";

/** De 15 en 15 minutos: «06:00» … «23:45»; para cerrar, también «24:00» (un turno puede terminar a medianoche) */
export function horasDelDia(cerrar: boolean): string[] {
  const horas = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
  return cerrar ? [...horas.slice(1), "24:00"] : horas;
}

/** «al Dr. Solís», «a la Dra. Ruiz», «a Ana»: el nombre después de «a» */
export const aQuien = (nombre: string) => (/^Dr\.\s/.test(nombre) ? `al ${nombre}` : /^Dra\.\s/.test(nombre) ? `a la ${nombre}` : `a ${nombre}`);

/** «el Dr. Solís», «la Dra. Ruiz», «Ana»; con `mayuscula`, «La Dra. Ruiz» para empezar una oración */
export function conArticulo(nombre: string, mayuscula = false): string {
  const articulo = /^Dr\.\s/.test(nombre) ? "el " : /^Dra\.\s/.test(nombre) ? "la " : "";
  return `${mayuscula ? articulo.charAt(0).toUpperCase() + articulo.slice(1) : articulo}${nombre}`;
}

/** «09:00:00» (como llega un time de la base) → «9:00» */
export const hora = (t: string) => `${Number(t.slice(0, 2))}:${t.slice(3, 5)}`;
/** «09:00:00» → «09:00» (el valor de un campo de horas) */
export const hhmm = (t: string) => t.slice(0, 5);

/** «viernes 20 de noviembre», o «del lunes 21 al viernes 25 de diciembre» */
export function fechas(desde: string, hasta: string, hoy: string): string {
  if (desde === hasta) return diaLargo(desde, hoy);
  return `del ${diaLargo(desde, hoy)} al ${diaLargo(hasta, hoy)}`;
}

/** Un campo de elegir con su etiqueta afuera (htmlFor): dentro de la etiqueta, la opción elegida se metería en su nombre */
export function CampoElegir({ etiqueta, error, ayuda, children, ...props }: {
  etiqueta: string;
  error?: string | undefined;
  ayuda?: string | undefined;
  children: ReactNode;
} & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  const descrita = [error && `${id}-error`, ayuda && `${id}-ayuda`].filter(Boolean).join(" ");
  return (
    <div className="campo" data-error={error ? "" : undefined}>
      <label className="campo-etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      <select id={id} className="campo-entrada" {...(error && { "aria-invalid": true })} {...(descrita && { "aria-describedby": descrita })} {...props}>
        {children}
      </select>
      {ayuda && (
        <span className="campo-ayuda" id={`${id}-ayuda`}>
          {ayuda}
        </span>
      )}
      {error && (
        <span className="campo-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/**
 * El motivo: los de un toque (pastillas, como el filtro de doctores) y «Otro…» con su campo. Vacío = sin motivo. Lo que
 * escribe la persona es el motivo; la base lo guarda tal cual (hasta 120 letras).
 */
export function Motivo({ opciones, valor, alCambiar, error }: { opciones: readonly string[]; valor: string; alCambiar: (v: string) => void; error?: string | undefined }) {
  const id = useId();
  const [otro, setOtro] = useState(() => valor !== "" && !opciones.includes(valor));
  return (
    <fieldset className="conf-motivo">
      <legend className="campo-etiqueta">Motivo (opcional)</legend>
      <div className="conf-motivos">
        {opciones.map((m) => (
          <button
            key={m}
            type="button"
            className="agenda-motivo"
            aria-pressed={!otro && valor === m}
            onClick={() => {
              setOtro(false);
              alCambiar(valor === m ? "" : m);
            }}
          >
            {m}
          </button>
        ))}
        <button
          type="button"
          className="agenda-motivo"
          aria-pressed={otro}
          onClick={() => {
            setOtro(!otro);
            alCambiar("");
          }}
        >
          Otro…
        </button>
      </div>
      {otro && (
        <input
          className="campo-entrada"
          aria-label="El motivo"
          id={id}
          name="motivo"
          autoComplete="off"
          maxLength={120}
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          {...(error && { "aria-invalid": true })}
        />
      )}
      {error && (
        <span className="campo-error" role="alert">
          {error}
        </span>
      )}
    </fieldset>
  );
}
