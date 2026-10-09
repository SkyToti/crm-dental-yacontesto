/**
 * El proyecto de la nube (CRM-DENTAL), para los scripts de la PC: cargar la semilla y preparar los usuarios
 * de ejemplo (subfase 1.2). Usa la llave secreta de CRM-DENTAL/.env.local, que solo vive en esta PC; en
 * producción, solo en las funciones de Vercel. Nunca la imprime.
 *
 * Habla directo con la API de datos (PostgREST) y con la administración de Supabase Auth: la llave secreta
 * va solo en el encabezado apikey, como pide Supabase para sus llaves nuevas (sb_secret_…).
 */
import { existsSync } from "node:fs";

export interface UsuarioAuth {
  id: string;
  email?: string;
  app_metadata?: Record<string, unknown>;
}

export function nube() {
  const archivo = new URL("../../../.env.local", import.meta.url);
  if (existsSync(archivo)) process.loadEnvFile(archivo);
  const url = process.env.SUPABASE_URL?.trim();
  const llave = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !llave) throw new Error("Faltan SUPABASE_URL o SUPABASE_SECRET_KEY en CRM-DENTAL/.env.local");

  async function pedir<T>(ruta: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
    const respuesta = await fetch(`${url}${ruta}`, {
      ...init,
      headers: { apikey: llave!, "content-type": "application/json", ...init.headers },
    });
    const texto = await respuesta.text();
    if (!respuesta.ok) {
      throw new Error(`${init.method ?? "GET"} ${ruta.split("?")[0]} → ${respuesta.status}: ${texto.slice(0, 300)}`);
    }
    return { datos: (texto ? JSON.parse(texto) : null) as T, respuesta };
  }

  const minimo = { prefer: "return=minimal" };
  return {
    url,
    leer: async <T>(tabla: string, consulta: string) => (await pedir<T[]>(`/rest/v1/${tabla}?${consulta}`)).datos,
    /** con `conflicto` (las columnas de la llave), si ya existe se actualiza */
    insertar: (tabla: string, filas: object[], conflicto?: string) =>
      pedir(`/rest/v1/${tabla}${conflicto ? `?on_conflict=${conflicto}` : ""}`, {
        method: "POST",
        body: JSON.stringify(filas),
        headers: { prefer: conflicto ? "resolution=merge-duplicates,return=minimal" : "return=minimal" },
      }),
    cambiar: (tabla: string, filtro: string, cambios: object) =>
      pedir(`/rest/v1/${tabla}?${filtro}`, { method: "PATCH", body: JSON.stringify(cambios), headers: minimo }),
    borrar: (tabla: string, filtro: string) => pedir(`/rest/v1/${tabla}?${filtro}`, { method: "DELETE", headers: minimo }),
    contar: async (tabla: string, filtro: string) => {
      const { respuesta } = await pedir(`/rest/v1/${tabla}?select=*&${filtro}`, { method: "HEAD", headers: { prefer: "count=exact" } });
      return Number(respuesta.headers.get("content-range")?.split("/")[1] ?? Number.NaN);
    },
    /** Una función de la base por la API (POST /rest/v1/rpc/<nombre>), con la llave secreta */
    rpc: async <T>(funcion: string, args: object = {}) =>
      (await pedir<T>(`/rest/v1/rpc/${funcion}`, { method: "POST", body: JSON.stringify(args) })).datos,
    storage: {
      /** Los nombres de todos los archivos bajo una carpeta de una cubeta, recorriendo sus subcarpetas (1.7) */
      todos: async (cubeta: string, carpeta: string): Promise<string[]> => {
        const nombres: string[] = [];
        const pendientes = [carpeta.replace(/\/?$/, "/")];
        while (pendientes.length) {
          const prefijo = pendientes.shift()!;
          for (let desde = 0; ; desde += 1000) {
            const lista = (
              await pedir<{ name: string; id: string | null }[]>(`/storage/v1/object/list/${cubeta}`, {
                method: "POST",
                body: JSON.stringify({ prefix: prefijo, limit: 1000, offset: desde }),
              })
            ).datos;
            // las carpetas vienen sin id; los archivos, con el suyo
            for (const x of lista) (x.id ? nombres : pendientes).push(x.id ? `${prefijo}${x.name}` : `${prefijo}${x.name}/`);
            if (lista.length < 1000) break;
          }
        }
        return nombres;
      },
      /** Borra estos archivos de una cubeta (de 100 en 100) */
      borrar: async (cubeta: string, nombres: string[]) => {
        for (let i = 0; i < nombres.length; i += 100) {
          await pedir(`/storage/v1/object/${cubeta}`, { method: "DELETE", body: JSON.stringify({ prefixes: nombres.slice(i, i + 100) }) });
        }
      },
    },
    auth: {
      usuarios: async () => (await pedir<{ users: UsuarioAuth[] }>("/auth/v1/admin/users?page=1&per_page=1000")).datos.users,
      crear: async (datos: object) => (await pedir<UsuarioAuth>("/auth/v1/admin/users", { method: "POST", body: JSON.stringify(datos) })).datos,
      cambiar: async (id: string, datos: object) =>
        (await pedir<UsuarioAuth>(`/auth/v1/admin/users/${id}`, { method: "PUT", body: JSON.stringify(datos) })).datos,
      borrar: (id: string) => pedir(`/auth/v1/admin/users/${id}`, { method: "DELETE" }),
      factores: async (id: string) => (await pedir<{ id: string }[]>(`/auth/v1/admin/users/${id}/factors`)).datos ?? [],
      borrarFactor: (id: string, factor: string) => pedir(`/auth/v1/admin/users/${id}/factors/${factor}`, { method: "DELETE" }),
    },
  };
}

export type Nube = ReturnType<typeof nube>;
