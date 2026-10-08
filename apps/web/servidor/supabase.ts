import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@crm/db/tipos";
import type { Entorno, EntornoPublico } from "./entorno";

export type Cliente = SupabaseClient<Database>;

// En el servidor no hay sesión que guardar: cada petición trae su token (documentación de Supabase,
// «Performing administration tasks on the server side with a secret key»)
const sinSesion = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/** Con la llave secreta: solo para Supabase Auth (crear cuentas y cambiar contraseñas), nunca para leer datos */
export function clienteServicio(e: Entorno): Cliente {
  return createClient<Database>(e.url, e.secreta, { auth: sinSesion, ...(e.fetch && { global: { fetch: e.fetch } }) });
}

/** Como quien llama: la llave publicable y su token, así que la base aplica sus reglas por fila y su bitácora */
export function clienteComo(e: EntornoPublico, token: string): Cliente {
  return createClient<Database>(e.url, e.publicable, {
    auth: sinSesion,
    global: { headers: { Authorization: `Bearer ${token}` }, ...(e.fetch && { fetch: e.fetch }) },
  });
}
