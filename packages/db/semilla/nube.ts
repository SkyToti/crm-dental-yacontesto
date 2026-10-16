/**
 * El proyecto de la nube (CRM-DENTAL), para los scripts de la PC: cargar la semilla y preparar los usuarios
 * de ejemplo (subfase 1.2). Usa la llave secreta de CRM-DENTAL/.env.local, que solo vive en esta PC; en
 * producción, solo en las funciones de Vercel. Nunca la imprime.
 *
 * Habla directo con la API de datos (PostgREST) y con la administración de Supabase Auth: la llave secreta
 * va solo en el encabezado apikey, como pide Supabase para sus llaves nuevas (sb_secret_…).
 *
 * Desde F2.0 (docs/PRODUCCION.md), con CRM_NUBE=produccion apunta al proyecto de producción (.env.produccion, que
 * git ignora), y solo para los scripts de producción: los de la demo, la semilla y las pruebas se niegan.
 */
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { parseEnv } from "node:util";

export interface UsuarioAuth {
  id: string;
  email?: string;
  app_metadata?: Record<string, unknown>;
}

/** Los scripts que pueden apuntar a producción. Los demás nunca: en producción no existe la empresa de demostración (4g) */
export const SCRIPTS_DE_PRODUCCION = ["alta.ts", "esquema.ts", "firmas.ts", "restablecer.ts", "llave.ts"];

/** A qué proyecto apunta este proceso: sin nada, al de desarrollo; con CRM_NUBE=produccion, al de producción */
export function entornoDe(
  env: Record<string, string | undefined> = process.env,
  script: string = process.argv[1] ?? "",
): { nombre: "desarrollo" | "produccion"; archivo: string } {
  const pedido = env.CRM_NUBE?.trim() || "desarrollo";
  if (pedido === "desarrollo") return { nombre: "desarrollo", archivo: ".env.local" };
  if (pedido !== "produccion") throw new Error(`CRM_NUBE es «desarrollo» o «produccion» (dice «${pedido}»)`);
  const nombre = posix.basename(script.replace(/\\/g, "/"));
  if (!SCRIPTS_DE_PRODUCCION.includes(nombre)) {
    throw new Error(`${nombre || "Este proceso"} no apunta a producción: solo ${SCRIPTS_DE_PRODUCCION.join(", ")} (docs/PRODUCCION.md).`);
  }
  return { nombre: "produccion", archivo: ".env.produccion" };
}

export function nube() {
  const entorno = entornoDe();
  const archivo = new URL(`../../../${entorno.archivo}`, import.meta.url);
  let url: string | undefined;
  let llave: string | undefined;
  if (entorno.nombre === "produccion") {
    // Solo lo del archivo: que nada del proceso (una variable que quedó puesta) lo mezcle con otro proyecto
    if (!existsSync(archivo)) throw new Error("Falta CRM-DENTAL/.env.produccion: lo pega Diego (docs/PRODUCCION.md, paso 1.3).");
    const valores = parseEnv(readFileSync(archivo, "utf8"));
    url = valores.SUPABASE_URL?.trim();
    llave = valores.SUPABASE_SECRET_KEY?.trim();
  } else {
    if (existsSync(archivo)) process.loadEnvFile(archivo);
    url = process.env.SUPABASE_URL?.trim();
    llave = process.env.SUPABASE_SECRET_KEY?.trim();
  }
  if (!url || !llave) throw new Error(`Faltan SUPABASE_URL o SUPABASE_SECRET_KEY en CRM-DENTAL/${entorno.archivo}`);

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
    /** «desarrollo» o «produccion»: cada script lo dice al empezar, junto al proyecto */
    entorno: entorno.nombre,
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
      /** Los nombres de todos los archivos bajo una carpeta de una cubeta («» = toda), recorriendo sus subcarpetas (1.7) */
      todos: async (cubeta: string, carpeta: string): Promise<string[]> => {
        const nombres: string[] = [];
        const pendientes = [carpeta ? carpeta.replace(/\/?$/, "/") : ""];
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
      /** Baja un archivo de una cubeta, tal cual (F2.0: la copia de las firmas); null si no está */
      bajar: async (cubeta: string, nombre: string): Promise<Uint8Array | null> => {
        const ruta = nombre.split("/").map(encodeURIComponent).join("/");
        const respuesta = await fetch(`${url}/storage/v1/object/${cubeta}/${ruta}`, { headers: { apikey: llave! } });
        if (respuesta.status === 404 || respuesta.status === 400) {
          // Storage contesta 400 «not_found» a lo que no existe
          const texto = await respuesta.text();
          if (respuesta.status === 404 || /not.?found/i.test(texto)) return null;
          throw new Error(`GET /storage/v1/object/${cubeta} → ${respuesta.status}: ${texto.slice(0, 300)}`);
        }
        if (!respuesta.ok) throw new Error(`GET /storage/v1/object/${cubeta} → ${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`);
        return new Uint8Array(await respuesta.arrayBuffer());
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
