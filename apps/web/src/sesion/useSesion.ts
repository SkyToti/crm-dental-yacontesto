import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Cliente } from "../supabase";
import { borrarCopias } from "../sinRed/copia";
import { etapaDe, type Etapa } from "./etapa";
import { almacenLocal } from "./recientes";
import { marcarUso, sesionVencida } from "./uso";

/** ¿El error es porque no hay internet? supabase-js lo marca como reintentable (status 0) cuando la petición no salió */
export function sinRed(error: { name?: string; status?: number }): boolean {
  return (typeof navigator !== "undefined" && !navigator.onLine) || error.name === "AuthRetryableFetchError" || error.status === 0;
}

export interface EstadoSesion {
  cargando: boolean;
  sesion: Session | null;
  etapa: Etapa;
  /** por qué se cerró la sesión anterior, para decirlo en «¿Quién eres?» */
  motivo: string | null;
}

/**
 * La sesión de Supabase Auth y el paso en que va quien entra. Se recalcula con cada aviso de Supabase (entrar,
 * pasar el código, refrescar el token, salir). Si la sesión guardada ya pasó su tiempo sin uso, se cierra
 * aquí, antes de pintar nada de adentro.
 */
export function useSesion(supabase: Cliente) {
  const [estado, setEstado] = useState<EstadoSesion>({ cargando: true, sesion: null, etapa: { tipo: "quien" }, motivo: null });
  const vuelta = useRef(0);
  /** Un aviso para el siguiente paso (por ejemplo, «escribe el código una vez más»), si lo hay */
  const avisoPendiente = useRef<string | null>(null);

  const salir = useCallback(
    async (motivo: string | null) => {
      vuelta.current++;
      // scope local: cierra la sesión de esta pantalla y no la del celular de esa persona
      await supabase.auth.signOut({ scope: "local" });
      // Sin red, supabase-js regresa con error antes de borrar la sesión guardada: se borra aquí de todos modos
      try {
        const almacen = almacenLocal();
        for (const clave of Object.keys(almacen ?? {})) if (clave.startsWith("crm-sesion")) almacen?.removeItem(clave);
      } catch {
        // sin almacén no hay nada guardado que borrar
      }
      // y la agenda del día guardada para verla sin internet: no sobrevive a la sesión (1.7)
      borrarCopias(almacenLocal());
      setEstado({ cargando: false, sesion: null, etapa: { tipo: "quien" }, motivo });
    },
    [supabase],
  );

  const recalcular = useCallback(
    async (sesion: Session | null) => {
      const esta = ++vuelta.current;
      if (!sesion) {
        setEstado((e) => ({ cargando: false, sesion: null, etapa: { tipo: "quien" }, motivo: e.motivo }));
        return;
      }
      if (sesionVencida()) {
        await salir("La sesión anterior se cerró por falta de uso.");
        return;
      }
      const [aal, factores] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      if (esta !== vuelta.current) return; // llegó otro aviso mientras tanto: manda el más nuevo
      // Sin internet, Supabase Auth no contesta (listFactors pregunta por el usuario): la sesión sigue viva por la regla de
      // los minutos sin uso, pero no se puede revisar. Se ve la agenda guardada, si la hay (1.7)
      if (factores.error && sinRed(factores.error)) {
        setEstado({ cargando: false, sesion, etapa: { tipo: "sin_red" }, motivo: null });
        return;
      }
      const etapa = etapaDe({
        aal: aal.data?.currentLevel ?? null,
        factores: (factores.data?.all ?? [])
          .filter((f) => f.factor_type === "totp")
          .map((f) => ({ id: f.id, verificado: f.status === "verified" })),
        temporal: sesion.user.app_metadata?.contrasena_temporal === true,
      });
      setEstado({ cargando: false, sesion, etapa, motivo: avisoPendiente.current });
      avisoPendiente.current = null;
    },
    [supabase, salir],
  );

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => {
      // supabase-js pide no llamar a sus otros métodos dentro de este aviso: se difiere un turno
      window.setTimeout(() => {
        // Realtime, con el token de ahora. supabase-js solo se lo da al entrar y al renovarlo, no al pasar el segundo
        // factor: el canal se suscribía con el token aal1 y las reglas por fila no dejaban pasar nada (8-oct-2026).
        // Va antes de recalcular: así la agenda, que se monta después, ya se suscribe con el bueno.
        if (sesion) void supabase.realtime.setAuth(sesion.access_token);
        void recalcular(sesion);
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [supabase, recalcular]);

  /**
   * Después de cambiar la contraseña temporal. Supabase Auth cierra todas las sesiones de quien cambia su
   * contraseña (lo dicen sus registros: «Session not found» justo después, 7-oct-2026), así que la app entra
   * de nuevo con la contraseña recién escrita y solo falta el código una vez más.
   */
  const entrarConLaNueva = useCallback(
    async (correo: string, contrasena: string) => {
      avisoPendiente.current = "Listo: ya tienes tu contraseña. Para entrar, escribe el código de tu app una vez más.";
      marcarUso();
      const { error } = await supabase.auth.signInWithPassword({ email: correo, password: contrasena });
      if (error) {
        avisoPendiente.current = null;
        await salir("Listo: ya tienes tu contraseña. Vuelve a entrar con ella.");
      }
    },
    [supabase, salir],
  );

  return { ...estado, salir, entrarConLaNueva };
}
