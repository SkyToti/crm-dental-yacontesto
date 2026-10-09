/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

// Las únicas variables que ve la app (CRM-DENTAL/.env.local; en Vercel, las del proyecto). Las dos son
// públicas: la URL del proyecto y la llave publicable. La llave secreta nunca llega aquí.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
