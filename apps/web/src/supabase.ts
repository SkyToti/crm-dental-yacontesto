import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@crm/db/tipos";

export type Cliente = SupabaseClient<Database>;

const url = import.meta.env.VITE_SUPABASE_URL;
const llave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/**
 * El cliente de la app: la URL y la llave publicable, y la sesión de quien entró. La sesión se guarda en este
 * navegador, pero no vive más que el cierre por falta de uso (sesion/uso.ts): al volver se revisa primero.
 * null si falta configurar, como en el build de la revisión automática, que no tiene .env.local.
 */
export const supabase: Cliente | null =
  url && llave
    ? createClient<Database>(url, llave, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "crm-sesion" },
      })
    : null;
