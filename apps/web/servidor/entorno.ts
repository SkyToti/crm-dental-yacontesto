/**
 * Lo que las funciones de Vercel necesitan del entorno. En Vercel son las variables del proyecto (1.7); en la
 * PC salen de CRM-DENTAL/.env.local, que el plugin de desarrollo de vite.config.ts carga al proceso.
 *
 * La llave secreta vive SOLO aquí, del lado del servidor: la app nunca la ve (Vite solo le pasa las variables
 * que empiezan con VITE_, y esta no).
 */
export interface Entorno {
  url: string;
  /** La llave publicable: con ella y el token de quien llama, la base aplica sus reglas por fila */
  publicable: string;
  /** La llave secreta (sb_secret_…): solo para crear cuentas y cambiar contraseñas en Supabase Auth */
  secreta: string;
  /** Para las pruebas: un fetch falso en lugar de la red */
  fetch?: typeof fetch;
}

/** Lo que necesita la puerta de la recepcionista de WhatsApp (1.5): sin la llave secreta, ni en el objeto. Entra con la llave
 * publicable y el token del asistente, así que la base aplica su regla por fila (docs/decisiones/0009) */
export type EntornoPublico = Pick<Entorno, "url" | "publicable" | "fetch">;

export function entornoPublico(): EntornoPublico {
  const url = process.env.SUPABASE_URL;
  const publicable = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const faltan = Object.entries({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publicable })
    .filter(([, valor]) => !valor?.trim())
    .map(([nombre]) => nombre);
  if (faltan.length > 0) throw new Error(`Faltan variables de entorno: ${faltan.join(", ")}`);
  return { url: url!, publicable: publicable! };
}

export function entornoDelProceso(): Entorno {
  const url = process.env.SUPABASE_URL;
  const publicable = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const secreta = process.env.SUPABASE_SECRET_KEY;
  const faltan = Object.entries({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publicable, SUPABASE_SECRET_KEY: secreta })
    .filter(([, valor]) => !valor?.trim())
    .map(([nombre]) => nombre);
  if (faltan.length > 0) throw new Error(`Faltan variables de entorno: ${faltan.join(", ")}`);
  return { url: url!, publicable: publicable!, secreta: secreta! };
}
