import { useId, type ReactNode, type SelectHTMLAttributes } from "react";

/**
 * Un campo de elegir con su etiqueta afuera (htmlFor): dentro de la etiqueta, la opción elegida se mete en su nombre
 * (1.3). Lo usan la cita nueva y el cambio de lugar de una cita (la holgura, CRM-H1).
 */
export function Elegir({ etiqueta, children, ...props }: { etiqueta: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className="agenda-campo">
      <label htmlFor={id}>{etiqueta}</label>
      <select id={id} {...props}>
        {children}
      </select>
    </div>
  );
}
