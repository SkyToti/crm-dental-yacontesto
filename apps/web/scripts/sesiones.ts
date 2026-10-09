/**
 * Las sesiones de los usuarios ficticios para los scripts de revisión de 1.7 (el recorrido, el contraste, la fluidez y
 * Lighthouse). Cada usuario entra UNA vez por la API, como la app: contraseña, inscribe su factor y pasa su código
 * (aal2). Luego esa sesión se pone en el almacén del navegador de cada página que se abre: así se revisan muchas
 * pantallas en cuatro tamaños sin pasar por «Entrar» cada vez (Supabase Auth acepta 15 códigos por minuto por IP). La
 * pantalla de entrar se revisa aparte, sin sesión. Los usuarios son los de semilla/usuarios.ts: cada corrida les pone
 * contraseñas nuevas y les quita el factor, igual que las pruebas de punta a punta (no se corren a la vez).
 */
import { createClient, type Session } from "@supabase/supabase-js";
import type { BrowserContext } from "playwright";
import type { Database } from "@crm/db/tipos";
import { nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";
import { prepararUsuariosDeEjemplo, type Credencial } from "@crm/db/semilla/usuarios";
import { codigoDe } from "../e2e/comun.ts";

export type Quien = "duena" | "ruiz" | "ferrer" | "norte";

export interface Sesion {
  credencial: Credencial;
  sesion: Session;
  /** la clave de su factor, por si una pantalla pide el código otra vez */
  clave: string;
  /** la sucursal con que entra (la recuerda la app: «¿Dónde trabajas hoy?» ya no se pregunta) */
  sucursal: string | null;
}

/** Deja listos los usuarios de ejemplo y entra con los que se piden; devuelve sus sesiones con el segundo factor */
export async function prepararSesiones(quienes: Quien[]): Promise<Map<Quien, Sesion>> {
  const n = nube();
  const publicable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!publicable) throw new Error("Falta VITE_SUPABASE_PUBLISHABLE_KEY en CRM-DENTAL/.env.local");
  const credenciales = await prepararUsuariosDeEjemplo(n);
  const sucursales = await n.leer<{ id: string; nombre: string }>("sucursales", `select=id,nombre&empresa_id=eq.${EMPRESA_EJEMPLO}`);
  const sesiones = new Map<Quien, Sesion>();
  for (const quien of quienes) {
    const c = credenciales.find((x) => x.clave === quien);
    if (!c) throw new Error(`No hay usuario de ejemplo «${quien}»`);
    const cliente = createClient<Database>(n.url, publicable, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const entrada = await cliente.auth.signInWithPassword({ email: c.correo, password: c.contrasena });
    if (entrada.error) throw new Error(`${quien} no entra: ${entrada.error.message}`);
    const factor = await cliente.auth.mfa.enroll({ factorType: "totp", issuer: "CRM YaContesto", friendlyName: "Revisión 1.7" });
    if (factor.error || !factor.data) throw new Error(`${quien} no inscribe su factor: ${factor.error?.message}`);
    const v = await cliente.auth.mfa.challengeAndVerify({ factorId: factor.data.id, code: await codigoDe(factor.data.totp.secret, quien) });
    if (v.error) throw new Error(`${quien} no pasa su código: ${v.error.message}`);
    const { data } = await cliente.auth.getSession();
    if (!data.session) throw new Error(`${quien} no tiene sesión`);
    // la primera de sus sucursales (Norte para recepción; la dueña, que ve todas, entra a Centro)
    const nombre = c.sucursales[0] ?? "Centro";
    sesiones.set(quien, { credencial: c, sesion: data.session, clave: factor.data.totp.secret, sucursal: sucursales.find((s) => s.nombre === nombre)?.id ?? null });
  }
  return sesiones;
}

/**
 * Pone la sesión en el almacén del navegador antes de que la app arranque, con el último uso de ahora (si no, la app la
 * cerraría por falta de uso) y la sucursal elegida. Se repite en cada carga de la página.
 */
export async function conSesion(contexto: BrowserContext, s: Sesion) {
  await contexto.addInitScript(
    ({ sesion, usuario, donde }) => {
      localStorage.setItem("crm-sesion", JSON.stringify(sesion));
      localStorage.setItem("crm.ultimo-uso", String(Date.now()));
      if (donde) localStorage.setItem(`crm.donde.${usuario}`, JSON.stringify(donde));
    },
    {
      sesion: s.sesion,
      usuario: s.credencial.usuario_id,
      donde: s.sucursal ? { empresa: EMPRESA_EJEMPLO, sucursal: s.sucursal } : null,
    },
  );
}
