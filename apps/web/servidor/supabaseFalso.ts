/**
 * Un Supabase falso para probar las funciones sin red (solo pruebas). Responde lo mínimo de cada servicio en
 * la forma en que lo hace el real: Auth (la llave pública ES256 y la administración de cuentas y de sus factores) y la
 * API de datos (el renglón propio de miembros, la función alta_de_personal y el renglón de un restablecimiento). Firma
 * los tokens con su propia llave, como el proyecto CRM-DENTAL, así que getClaims los valida de verdad. Anota cada
 * llamada para revisarla.
 */
import type { JwtPayload } from "@supabase/supabase-js";
import type { Entorno } from "./entorno";

const URL_FALSA = "https://falso.supabase.test";
const KID = "llave-de-prueba";
export const CUENTA_NUEVA = "99999999-9999-4999-8999-999999999999";

export interface Llamada {
  metodo: string;
  ruta: string;
  busqueda: string;
  apikey: string | null;
  autorizacion: string | null;
  cuerpo: unknown;
}

const base64url = (datos: ArrayBuffer | Uint8Array | string) =>
  Buffer.from(typeof datos === "string" ? datos : new Uint8Array(datos)).toString("base64url");

// Una sola llave para todo el archivo de pruebas, como el proyecto real: supabase-js guarda la llave pública
// en caché por proyecto durante minutos, así que una llave nueva por prueba haría fallar la firma.
const ecdsa = { name: "ECDSA", namedCurve: "P-256" } as const;
const llaves = Promise.all([
  crypto.subtle.generateKey(ecdsa, true, ["sign", "verify"]),
  crypto.subtle.generateKey(ecdsa, true, ["sign", "verify"]),
]);

export async function supabaseFalso() {
  const [llave, otraLlave] = await llaves;
  const publica = await crypto.subtle.exportKey("jwk", llave.publicKey);

  const estado = {
    /** «empresa|usuario» → su renglón de miembros, como lo vería él mismo con su token */
    miembros: new Map<string, { puesto: string; activo: boolean }>(),
    correos: new Set<string>(),
    /** Lo que contestará la base a alta_de_personal, si debe fallar */
    falloDeLaBase: null as null | { status: number; code: string; message: string },
    /** Lo que contestará la base al renglón de un restablecimiento (la holgura, CRM-H1), si debe fallar */
    falloDelRestablecimiento: null as null | { status: number; code: string; message: string },
    /** Los factores de cada cuenta (el segundo factor), como los lista la administración de Auth */
    factores: new Map<string, { id: string; status: "verified" | "unverified" }[]>(),
    /** Si Auth debe fallar al cambiar una cuenta (PUT) o al borrar un factor: el estado HTTP */
    falloDeAuth: null as null | number,
    llamadas: [] as Llamada[],
  };

  const fetchFalso: typeof fetch = async (entrada, init) => {
    const req = new Request(entrada, init);
    const u = new URL(req.url);
    const texto = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
    const cuerpo: unknown = texto ? JSON.parse(texto) : undefined;
    estado.llamadas.push({
      metodo: req.method,
      ruta: u.pathname,
      busqueda: u.search,
      apikey: req.headers.get("apikey"),
      autorizacion: req.headers.get("authorization"),
      cuerpo,
    });
    const datos = cuerpo as Record<string, unknown> | undefined;

    if (u.pathname === "/auth/v1/.well-known/jwks.json") {
      return Response.json({ keys: [{ ...publica, kid: KID, alg: "ES256", use: "sig", key_ops: ["verify"] }] });
    }
    if (req.method === "GET" && u.pathname === "/rest/v1/miembros") {
      const empresa = u.searchParams.get("empresa_id")?.replace(/^eq\./, "");
      const usuario = u.searchParams.get("usuario_id")?.replace(/^eq\./, "");
      const renglon = estado.miembros.get(`${empresa}|${usuario}`);
      return Response.json(renglon ? [renglon] : []);
    }
    if (req.method === "POST" && u.pathname === "/auth/v1/admin/users") {
      const correo = String(datos?.email);
      if (estado.correos.has(correo)) {
        return Response.json(
          { code: 422, error_code: "email_exists", msg: "A user with this email address has already been registered" },
          { status: 422 },
        );
      }
      estado.correos.add(correo);
      return Response.json({ id: CUENTA_NUEVA, aud: "authenticated", email: correo, app_metadata: datos?.app_metadata, user_metadata: {} });
    }
    const factores = u.pathname.match(/^\/auth\/v1\/admin\/users\/([^/]+)\/factors(?:\/([^/]+))?$/);
    if (factores && req.method === "GET") {
      const lista = estado.factores.get(factores[1]!) ?? [];
      return Response.json(lista.map((f) => ({ ...f, factor_type: "totp", friendly_name: "CRM YaContesto" })));
    }
    if (factores && req.method === "DELETE") {
      if (estado.falloDeAuth) return Response.json({ code: estado.falloDeAuth, msg: "falla de Auth" }, { status: estado.falloDeAuth });
      const lista = estado.factores.get(factores[1]!) ?? [];
      estado.factores.set(factores[1]!, lista.filter((f) => f.id !== factores[2]));
      return Response.json({ id: factores[2] });
    }
    if (u.pathname.startsWith("/auth/v1/admin/users/") && (req.method === "DELETE" || req.method === "PUT")) {
      if (req.method === "PUT" && estado.falloDeAuth) return Response.json({ code: estado.falloDeAuth, msg: "falla de Auth" }, { status: estado.falloDeAuth });
      return Response.json({ id: u.pathname.split("/").pop(), aud: "authenticated", app_metadata: datos?.app_metadata ?? {} });
    }
    if (req.method === "POST" && u.pathname === "/rest/v1/restablecimientos") {
      const f = estado.falloDelRestablecimiento;
      if (f) return Response.json({ code: f.code, message: f.message, details: null, hint: null }, { status: f.status });
      return new Response(null, { status: 201 });
    }
    if (req.method === "POST" && u.pathname === "/rest/v1/rpc/alta_de_personal") {
      const f = estado.falloDeLaBase;
      if (f) return Response.json({ code: f.code, message: f.message, details: null, hint: null }, { status: f.status });
      return new Response(null, { status: 204 });
    }
    return Response.json({ error: `ruta no simulada: ${req.method} ${u.pathname}` }, { status: 501 });
  };

  /** Un token de Supabase Auth para ese usuario, firmado con la llave del proyecto falso (o con otra) */
  async function token(
    sub: string,
    claims: Partial<JwtPayload> = {},
    { firma = "propia", vence = 3600 }: { firma?: "propia" | "otra"; vence?: number } = {},
  ): Promise<string> {
    const ahora = Math.floor(Date.now() / 1000);
    const cuerpo = {
      iss: `${URL_FALSA}/auth/v1`,
      sub,
      aud: "authenticated",
      role: "authenticated",
      aal: "aal2",
      session_id: "00000000-0000-4000-8000-0000000000aa",
      iat: ahora,
      exp: ahora + vence,
      app_metadata: { provider: "email", providers: ["email"] },
      ...claims,
    };
    const datos = `${base64url(JSON.stringify({ alg: "ES256", typ: "JWT", kid: KID }))}.${base64url(JSON.stringify(cuerpo))}`;
    const privada = (firma === "propia" ? llave : otraLlave).privateKey;
    const sello = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privada, new TextEncoder().encode(datos));
    return `${datos}.${base64url(sello)}`;
  }

  const entorno: Entorno = { url: URL_FALSA, publicable: "llave-publicable-falsa", secreta: "llave-secreta-falsa", fetch: fetchFalso };
  const llamadasA = (metodo: string, ruta: string) => estado.llamadas.filter((l) => l.metodo === metodo && l.ruta === ruta);
  return { entorno, estado, token, llamadasA };
}
