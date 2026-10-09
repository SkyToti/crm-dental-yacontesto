/**
 * En qué paso va quien entra (subfase 1.2). La base no da nada sin la sesión completa (aal2 y sin contraseña
 * temporal), así que la app lleva a cada quien al paso que le falta, en este orden:
 *   sin sesión → quién eres · sin factor → inscribirlo · con factor → el código · con la temporal → la suya.
 * «sin_red» (1.7): la sesión guardada sigue viva, pero sin internet no se puede revisar con Supabase Auth; se ve la
 * agenda del día guardada, si la hay, y nada más.
 */
export type Etapa =
  | { tipo: "quien" }
  | { tipo: "inscribir" }
  | { tipo: "codigo"; factor: string }
  | { tipo: "contrasena" }
  | { tipo: "lista" }
  | { tipo: "sin_red" };

export interface DatosDeSesion {
  /** el nivel actual del token (getAuthenticatorAssuranceLevel().currentLevel) */
  aal: string | null;
  factores: { id: string; verificado: boolean }[];
  /** app_metadata.contrasena_temporal: la marca que pone el alta y quita /api/contrasena */
  temporal: boolean;
}

export function etapaDe(sesion: DatosDeSesion | null): Etapa {
  if (!sesion) return { tipo: "quien" };
  if (sesion.aal !== "aal2") {
    const factor = sesion.factores.find((f) => f.verificado);
    return factor ? { tipo: "codigo", factor: factor.id } : { tipo: "inscribir" };
  }
  return sesion.temporal ? { tipo: "contrasena" } : { tipo: "lista" };
}
