/**
 * El código de 6 dígitos de la app del doctor, para volver a identificarse al cerrar una nota o guardar un
 * consentimiento (subfase 1.6). Es el mismo campo que al entrar (sesion/Acceso.tsx); lo revisa Supabase Auth y la base
 * pide que se haya tecleado hace menos de 2 minutos. No es firma electrónica avanzada: identifica a quien cierra.
 */
import { Campo } from "../sesion/Acceso";

interface Props {
  valor: string;
  alCambiar: (codigo: string) => void;
  error?: string | null;
  /** «para cerrar la nota», «para guardar el consentimiento» */
  para: string;
}

export function CampoCodigo({ valor, alCambiar, error, para }: Props) {
  return (
    <Campo
      etiqueta={`Tu código, ${para}`}
      error={error ?? undefined}
      ayuda="El número de 6 dígitos de tu app de códigos: identifica a quien cierra. No es firma electrónica avanzada."
      entrada={(p) => (
        <input
          {...p}
          className="campo-entrada campo-codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          value={valor}
          onChange={(e) => alCambiar(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />
      )}
    />
  );
}
