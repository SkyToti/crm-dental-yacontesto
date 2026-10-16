/**
 * Un Supabase falso para probar la puerta de la recepcionista de WhatsApp sin red (solo pruebas; subfase 1.5). Hace lo
 * que la base real hace con el asistente, en chico:
 * - Auth: entrar con contraseña (aal1) y pasar el segundo factor con el código del TOTP (aal2);
 * - la API de datos con la regla por fila del asistente: sin aal2, nada; con su cuenta apagada (llave revocada), solo su
 *   propio renglón de miembros y de sus sucursales;
 * - las funciones: paciente_del_asistente, citas_del_telefono, agendar_cita, mover_cita y cambiar_estado_cita, con los
 *   choques por doctor, sillón y paciente, y la versión;
 * - desde F2.1, los días cerrados y abiertos de su sucursal. Como en la base, cerrar un día no estorba a las funciones de
 *   aquí: lo que se prueba es que la puerta no lo ofrezca;
 * - desde F2.2, el catálogo con su duración y su precio, las columnas que se piden (`select`, con `precio::text` como
 *   lo da PostgreSQL: con sus dos decimales) y los filtros `in.(…)` de citas y doctores;
 * - desde F2.3, lo que contestó el paciente y su recordatorio: citas_por_recordar (las de mañana de su sucursal, con el
 *   teléfono y el primer nombre), recordatorio_de_cita y confirmar_cita, y mover o cancelar los borra (como el disparador).
 * Anota cada llamada (con qué llave y qué token) para revisarla. Los datos son ficticios.
 */
import { armarLlave, correoDelAsistente, type PartesDeLlave } from "@crm/dominio/llave";
import { normalizarNombre } from "@crm/dominio/pacientes";
import { totp } from "@crm/dominio/totp";
import type { EntornoPublico } from "./entorno";

const URL_FALSA = "https://asistente-falso.supabase.test";
export const EMPRESA = "e1e00000-0000-4000-8000-000000000001";
export const NORTE = "22222222-2222-4222-8222-222222222222";
export const CENTRO = "33333333-3333-4333-8333-333333333333";
export const RUIZ = "d0c00000-0000-4000-8000-000000000001";
export const IBARRA = "d0c00000-0000-4000-8000-000000000002";
export const SILLON_1 = "5111e000-0000-4000-8000-000000000001";
export const LIMPIEZA = "5e000000-0000-4000-8000-000000000001";
export const ASISTENTE = "a5150000-0000-4000-8000-000000000001";

export const PARTES: PartesDeLlave = {
  id: "3f2a9b1c-0d4e-4f5a-8b6c-7d8e9f0a1b2c",
  contrasena: "c".repeat(43),
  totp: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
};
export const LLAVE = armarLlave(PARTES);

export interface Llamada {
  metodo: string;
  ruta: string;
  busqueda: string;
  apikey: string | null;
  autorizacion: string | null;
  cuerpo: unknown;
}

interface CitaFalsa {
  id: string;
  sucursal_id: string;
  doctor_id: string;
  sillon_id: string | null;
  paciente_id: string;
  servicio_id: string | null;
  inicio: Date;
  fin: Date;
  estado: string;
  version: number;
  /** F2.3: lo que contestó el paciente y cuándo se apartó su recordatorio */
  confirmacion: "confirmada" | "no_puede" | null;
  recordatorio_en: Date | null;
}
type Respuesta = { resultado: string; cita_id: string | null; version: number | null; choque_por: string | null; choque_id: string | null };

const base64url = (texto: string) => Buffer.from(texto).toString("base64url");
/** Un token con forma de JWT (la puerta no lo valida: lo valida la base); la firma no importa aquí */
function token(claims: Record<string, unknown>): string {
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = { aud: "authenticated", role: "authenticated", iat: ahora, exp: ahora + 3600, ...claims };
  return `${base64url(JSON.stringify({ alg: "ES256", typ: "JWT" }))}.${base64url(JSON.stringify(cuerpo))}.firma-falsa`;
}
const leerToken = (autorizacion: string | null): Record<string, unknown> | null => {
  const t = autorizacion?.match(/^Bearer (\S+)$/)?.[1];
  const cuerpo = t?.split(".")[1];
  if (!cuerpo) return null;
  try {
    return JSON.parse(Buffer.from(cuerpo, "base64url").toString());
  } catch {
    return null;
  }
};

/**
 * Las columnas que pidió el `select`, como PostgREST: con `col::text`, el texto que da PostgreSQL (un numeric(12, 2)
 * sale con sus dos decimales: 600 → «600.00»). Sin `select`, la fila entera.
 */
function proyectar(fila: Record<string, unknown>, select: string | null): Record<string, unknown> {
  if (!select || select === "*") return fila;
  return Object.fromEntries(
    select.split(",").map((pedida) => {
      const [columna, cast] = pedida.trim().split("::") as [string, string | undefined];
      const valor = fila[columna];
      return [columna, cast === "text" && typeof valor === "number" ? valor.toFixed(2) : valor];
    }),
  );
}

let siguienteId = 1;
const nuevoId = () => `c17a0000-0000-4000-8000-${String(siguienteId++).padStart(12, "0")}`;
const VIVAS = ["agendada", "en_sillon", "atendida"];
const seEmpalman = (a: { inicio: Date; fin: Date }, b: { inicio: Date; fin: Date }) => a.inicio < b.fin && b.inicio < a.fin;

export function asistenteFalso() {
  const estado = {
    usuario: ASISTENTE,
    factor: "fac70000-0000-4000-8000-000000000001",
    miembro: { empresa_id: EMPRESA, puesto: "asistente", activo: true },
    miembroSucursales: [{ sucursal_id: NORTE }],
    sucursales: [
      { id: NORTE, zona_horaria: "America/Mexico_City" },
      { id: CENTRO, zona_horaria: "America/Mexico_City" },
    ],
    horarios: [
      { doctor_id: RUIZ, sucursal_id: NORTE, dia: 1, abre: "09:00:00", cierra: "13:00:00" },
      { doctor_id: IBARRA, sucursal_id: NORTE, dia: 1, abre: "11:00:00", cierra: "18:00:00" },
      { doctor_id: IBARRA, sucursal_id: CENTRO, dia: 2, abre: "09:00:00", cierra: "18:00:00" },
    ],
    doctores: [
      { id: RUIZ, nombre: "Dra. Ruiz (ficticia)", activo: true },
      { id: IBARRA, nombre: "Dr. Ibarra (ficticio)", activo: true },
    ],
    servicios: [{ id: LIMPIEZA, nombre: "Limpieza", duracion_min: 45, precio: 600, activo: true }] as {
      id: string;
      nombre: string;
      duracion_min: number;
      /** numeric(12, 2) en la base */
      precio: number;
      activo: boolean;
    }[],
    // lo de por fecha (F2.1): los días cerrados y abiertos de cada sucursal
    cerrados: [] as { sucursal_id: string; doctor_id: string | null; desde: string; hasta: string; motivo: string | null }[],
    abiertos: [] as { sucursal_id: string; doctor_id: string; fecha: string; abre: string; cierra: string; motivo: string | null }[],
    pacientes: [] as { id: string; nombre: string; telefono: string; pre_registro: boolean }[],
    citas: [] as CitaFalsa[],
    /** Cuántas veces entró con contraseña y cuántas pasó el segundo factor */
    entradas: 0,
    verificaciones: 0,
    /** La próxima consulta de datos contesta «el token venció» (como PostgREST con un token que ya no sirve) */
    tokenVencido: false,
    /** Esa tabla contesta 500 (la base falló): la puerta no debe dar nada por libre */
    falla: null as string | null,
    /** Lo que contestará cada función, si debe fallar o si debe contestar otra cosa (una por llamada, en orden) */
    forzar: {} as Record<string, ({ status: number; code: string; message: string } | Respuesta)[]>,
    llamadas: [] as Llamada[],
  };

  const respuestaDeAuth = (aal: string) => ({
    access_token: token({ sub: estado.usuario, aal, app_metadata: { provider: "email" } }),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `refresco-${aal}`,
    user: {
      id: estado.usuario,
      aud: "authenticated",
      email: correoDelAsistente(PARTES.id),
      app_metadata: { provider: "email" },
      user_metadata: {},
      factors: [{ id: estado.factor, factor_type: "totp", status: "verified", friendly_name: "asistente" }],
      created_at: "2026-10-08T00:00:00Z",
    },
  });

  const filaDeCita = (c: CitaFalsa) => ({
    id: c.id,
    doctor_id: c.doctor_id,
    sillon_id: c.sillon_id,
    confirmacion: c.confirmacion,
    recordatorio_en: c.recordatorio_en?.toISOString().replace(".000Z", "+00:00") ?? null,
    rango: `["${c.inicio.toISOString().replace("T", " ").replace(".000Z", "+00")}","${c.fin.toISOString().replace("T", " ").replace(".000Z", "+00")}")`,
  });

  /** Como la base: si choca, con qué; si no, null */
  function choque(cita: Omit<CitaFalsa, "id" | "version" | "estado" | "confirmacion" | "recordatorio_en">, excepto?: string): Respuesta | null {
    for (const lado of ["doctor", "sillon", "paciente"] as const) {
      const otra = estado.citas.find(
        (c) =>
          c.id !== excepto &&
          VIVAS.includes(c.estado) &&
          seEmpalman(c, cita) &&
          (lado === "doctor" ? c.doctor_id === cita.doctor_id : lado === "sillon" ? cita.sillon_id !== null && c.sillon_id === cita.sillon_id : c.paciente_id === cita.paciente_id),
      );
      if (otra) return { resultado: "choque", cita_id: null, version: null, choque_por: lado, choque_id: otra.id };
    }
    return null;
  }

  const fetchFalso: typeof fetch = async (entrada, init) => {
    const req = new Request(entrada, init);
    const u = new URL(req.url);
    const texto = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
    const cuerpo: Record<string, unknown> = texto ? JSON.parse(texto) : {};
    const autorizacion = req.headers.get("authorization");
    estado.llamadas.push({ metodo: req.method, ruta: u.pathname, busqueda: u.search, apikey: req.headers.get("apikey"), autorizacion, cuerpo });

    // ── Auth ──
    if (req.method === "POST" && u.pathname === "/auth/v1/token" && u.searchParams.get("grant_type") === "password") {
      if (cuerpo.email !== correoDelAsistente(PARTES.id) || cuerpo.password !== PARTES.contrasena) {
        return Response.json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, { status: 400 });
      }
      estado.entradas++;
      return Response.json(respuestaDeAuth("aal1"));
    }
    const factor = u.pathname.match(/^\/auth\/v1\/factors\/([^/]+)\/(challenge|verify)$/);
    if (req.method === "POST" && factor) {
      if (leerToken(autorizacion)?.sub !== estado.usuario || factor[1] !== estado.factor) {
        return Response.json({ code: 404, error_code: "mfa_factor_not_found", msg: "Factor not found" }, { status: 404 });
      }
      if (factor[2] === "challenge") return Response.json({ id: "reto-1", type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
      if (cuerpo.code !== totp(PARTES.totp)) {
        return Response.json({ code: 422, error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" }, { status: 422 });
      }
      estado.verificaciones++;
      return Response.json(respuestaDeAuth("aal2"));
    }

    // ── Los datos, con la regla por fila del asistente ──
    if (u.pathname.startsWith("/rest/v1/")) {
      if (estado.tokenVencido) {
        estado.tokenVencido = false;
        return Response.json({ code: "PGRST303", message: "JWT expired", details: null, hint: null }, { status: 401 });
      }
      const claims = leerToken(autorizacion);
      const completa = claims?.aal === "aal2" && claims?.sub === estado.usuario;
      const activo = completa && estado.miembro.activo;
      const igual = (col: string) => u.searchParams.get(col)?.match(/^eq\.(.*)$/)?.[1];
      const enLista = (col: string) => u.searchParams.get(col)?.match(/^in\.\((.*)\)$/)?.[1]?.split(",");
      const tabla = u.pathname.slice("/rest/v1/".length);

      if (req.method === "GET" && tabla === estado.falla) {
        return Response.json({ code: "XX000", message: "la base falló (prueba)", details: null, hint: null }, { status: 500 });
      }
      if (req.method === "GET") {
        switch (tabla) {
          case "miembros":
            return Response.json(completa && igual("usuario_id") === estado.usuario ? [estado.miembro] : []);
          case "miembro_sucursales":
            return Response.json(completa && igual("usuario_id") === estado.usuario ? estado.miembroSucursales : []);
          case "sucursales":
            return Response.json(activo ? estado.sucursales : []);
          case "horarios_doctor":
            return Response.json(activo ? estado.horarios.filter((h) => h.sucursal_id === igual("sucursal_id")) : []);
          case "dias_cerrados":
            return Response.json(activo ? estado.cerrados.filter((c) => c.sucursal_id === igual("sucursal_id")) : []);
          case "dias_abiertos":
            return Response.json(activo ? estado.abiertos.filter((a) => a.sucursal_id === igual("sucursal_id")) : []);
          case "doctores": {
            // la regla por fila del asistente deja ver a todos los de su empresa, también a los que ya no están activos
            let doctores = activo ? estado.doctores : [];
            if (igual("activo") === "true") doctores = doctores.filter((d) => d.activo);
            const ids = enLista("id");
            if (ids) doctores = doctores.filter((d) => ids.includes(d.id));
            return Response.json(doctores.map(({ id, nombre }) => ({ id, nombre })));
          }
          case "servicios": {
            // como en la base: el asistente ve todo el catálogo de su empresa, también lo archivado, si no pide solo lo activo
            let servicios = activo ? estado.servicios : [];
            if (igual("activo") === "true") servicios = servicios.filter((s) => s.activo);
            return Response.json(servicios.map((s) => proyectar(s, u.searchParams.get("select"))));
          }
          case "citas": {
            const mias = estado.miembroSucursales.map((m) => m.sucursal_id);
            let citas = activo ? estado.citas.filter((c) => mias.includes(c.sucursal_id)) : [];
            if (igual("id")) citas = citas.filter((c) => c.id === igual("id"));
            const ids = enLista("id");
            if (ids) citas = citas.filter((c) => ids.includes(c.id));
            if (igual("sucursal_id")) citas = citas.filter((c) => c.sucursal_id === igual("sucursal_id"));
            const estados = u.searchParams.get("estado")?.match(/^in\.\((.*)\)$/)?.[1]?.split(",");
            if (estados) citas = citas.filter((c) => estados.includes(c.estado));
            for (const filtro of u.searchParams.getAll("inicio")) {
              const [op, valor] = [filtro.slice(0, filtro.indexOf(".")), new Date(filtro.slice(filtro.indexOf(".") + 1))];
              citas = citas.filter((c) => (op === "gte" ? c.inicio >= valor : c.inicio < valor));
            }
            return Response.json(citas.map((c) => proyectar(filaDeCita(c), u.searchParams.get("select"))));
          }
        }
      }

      // Cambiar el servicio de una cita (mover con otro servicio): como el asistente, con su versión
      if (req.method === "PATCH" && tabla === "citas") {
        const cita = estado.citas.find((c) => c.id === igual("id") && c.version === Number(igual("version")) && c.estado === "agendada");
        if (!activo || !cita) return Response.json([]);
        cita.servicio_id = (cuerpo.servicio_id as string | null) ?? null;
        cita.version++;
        return Response.json([{ version: cita.version }]);
      }

      const funcion = tabla.match(/^rpc\/(\w+)$/)?.[1];
      if (req.method === "POST" && funcion) {
        const forzado = estado.forzar[funcion]?.shift();
        if (forzado && "status" in forzado) {
          return Response.json({ code: forzado.code, message: forzado.message, details: null, hint: null }, { status: forzado.status });
        }
        if (forzado) return Response.json([forzado]);
        if (!activo) return Response.json({ code: "42501", message: "solo la recepcionista de WhatsApp", details: null, hint: null }, { status: 403 });
        const delTelefono = (tel: unknown) => estado.pacientes.filter((p) => p.telefono === tel).map((p) => p.id);
        switch (funcion) {
          case "paciente_del_asistente": {
            const nombre = String(cuerpo.p_nombre).replace(/\s+/g, " ").trim();
            const ya = estado.pacientes.find((p) => p.telefono === cuerpo.p_telefono && normalizarNombre(p.nombre) === normalizarNombre(nombre));
            if (ya) return Response.json(ya.id);
            const nuevo = { id: nuevoId(), nombre, telefono: String(cuerpo.p_telefono), pre_registro: true };
            estado.pacientes.push(nuevo);
            return Response.json(nuevo.id);
          }
          case "citas_del_telefono": {
            const pacientes = delTelefono(cuerpo.p_telefono);
            const mias = estado.miembroSucursales.map((m) => m.sucursal_id);
            return Response.json(
              estado.citas
                .filter((c) => pacientes.includes(c.paciente_id) && c.estado === "agendada" && c.inicio >= new Date() && mias.includes(c.sucursal_id))
                .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())
                .map((c) => ({
                  cita_id: c.id,
                  version: c.version,
                  inicio: c.inicio.toISOString().replace(".000Z", "+00:00"),
                  fin: c.fin.toISOString().replace(".000Z", "+00:00"),
                  servicio: estado.servicios.find((s) => s.id === c.servicio_id)?.nombre ?? null,
                })),
            );
          }
          case "agendar_cita": {
            const nueva = {
              sucursal_id: String(cuerpo.p_sucursal),
              doctor_id: String(cuerpo.p_doctor),
              sillon_id: (cuerpo.p_sillon as string | null) ?? null,
              paciente_id: String(cuerpo.p_paciente),
              servicio_id: (cuerpo.p_servicio as string | null) ?? null,
              inicio: new Date(String(cuerpo.p_inicio)),
              fin: new Date(String(cuerpo.p_fin)),
            };
            const c = choque(nueva);
            if (c) return Response.json([c]);
            const id = nuevoId();
            estado.citas.push({ ...nueva, id, estado: "agendada", version: 1, confirmacion: null, recordatorio_en: null });
            return Response.json([{ resultado: "listo", cita_id: id, version: 1, choque_por: null, choque_id: null }]);
          }
          case "mover_cita": {
            const actual = estado.citas.find((c) => c.id === cuerpo.p_cita);
            if (!actual || actual.estado !== "agendada") return Response.json({ code: "42501", message: "no puedes mover esta cita", details: null, hint: null }, { status: 403 });
            if (actual.version !== cuerpo.p_version) return Response.json([{ resultado: "cambio", cita_id: actual.id, version: actual.version, choque_por: null, choque_id: null }]);
            const movida = { ...actual, doctor_id: String(cuerpo.p_doctor), sillon_id: (cuerpo.p_sillon as string | null) ?? null, inicio: new Date(String(cuerpo.p_inicio)), fin: new Date(String(cuerpo.p_fin)) };
            const c = choque(movida, actual.id);
            if (c) return Response.json([{ ...c, cita_id: actual.id, version: actual.version }]);
            // como el disparador privado.olvidar_confirmacion (F2.3): a otra hora, el paciente no ha confirmado nada
            const otraHora = movida.inicio.getTime() !== actual.inicio.getTime() || movida.fin.getTime() !== actual.fin.getTime();
            Object.assign(actual, movida, { version: actual.version + 1 }, otraHora && { confirmacion: null, recordatorio_en: null });
            return Response.json([{ resultado: "listo", cita_id: actual.id, version: actual.version, choque_por: null, choque_id: null }]);
          }
          case "cambiar_estado_cita": {
            const actual = estado.citas.find((c) => c.id === cuerpo.p_cita);
            if (!actual || actual.estado !== "agendada") return Response.json({ code: "42501", message: "no puedes cambiar el estado", details: null, hint: null }, { status: 403 });
            if (actual.version !== cuerpo.p_version) return Response.json([{ resultado: "cambio", cita_id: actual.id, version: actual.version, choque_por: null, choque_id: null }]);
            actual.estado = String(cuerpo.p_estado);
            actual.version++;
            if (actual.estado === "cancelada") Object.assign(actual, { confirmacion: null, recordatorio_en: null });
            return Response.json([{ resultado: "listo", cita_id: actual.id, version: actual.version, choque_por: null, choque_id: null }]);
          }
          // F2.3: las citas de mañana (en la hora de la sucursal) de su sucursal, sin recordatorio ni respuesta, de pacientes
          // con teléfono; del paciente, solo el teléfono y el primer nombre
          case "citas_por_recordar": {
            const mias = estado.miembroSucursales.map((m) => m.sucursal_id);
            const zonaDe = (sucursal: string) => estado.sucursales.find((x) => x.id === sucursal)?.zona_horaria ?? "America/Mexico_City";
            const local = (d: Date, zona: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(d);
            return Response.json(
              estado.citas
                .filter((c) => {
                  const zona = zonaDe(c.sucursal_id);
                  const manana = new Date(`${local(new Date(), zona)}T12:00:00Z`);
                  manana.setUTCDate(manana.getUTCDate() + 1);
                  const paciente = estado.pacientes.find((p) => p.id === c.paciente_id);
                  return mias.includes(c.sucursal_id) && c.estado === "agendada" && c.inicio > new Date() && local(c.inicio, zona) === manana.toISOString().slice(0, 10)
                    && c.confirmacion === null && c.recordatorio_en === null && !!paciente?.telefono;
                })
                .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())
                .map((c) => {
                  const paciente = estado.pacientes.find((p) => p.id === c.paciente_id)!;
                  return {
                    cita_id: c.id,
                    version: c.version,
                    inicio: c.inicio.toISOString().replace(".000Z", "+00:00"),
                    fin: c.fin.toISOString().replace(".000Z", "+00:00"),
                    telefono: paciente.telefono,
                    nombre: paciente.nombre.trim().split(/\s+/)[0],
                  };
                }),
            );
          }
          case "recordatorio_de_cita": {
            const mias = estado.miembroSucursales.map((m) => m.sucursal_id);
            const actual = estado.citas.find((c) => c.id === cuerpo.p_cita && mias.includes(c.sucursal_id));
            if (!actual) return Response.json({ code: "42501", message: "solo la recepcionista de WhatsApp de esa sucursal manda recordatorios", details: null, hint: null }, { status: 403 });
            if (actual.version !== cuerpo.p_version) return Response.json("cambio");
            if (!cuerpo.p_apartar) {
              actual.recordatorio_en = null;
              return Response.json("listo");
            }
            if (actual.estado !== "agendada" || actual.inicio <= new Date()) return Response.json("no_se_puede");
            if (actual.recordatorio_en) return Response.json("ya");
            actual.recordatorio_en = new Date();
            return Response.json("listo");
          }
          case "confirmar_cita": {
            const mias = estado.miembroSucursales.map((m) => m.sucursal_id);
            const actual = estado.citas.find((c) => c.id === cuerpo.p_cita && mias.includes(c.sucursal_id));
            if (!actual) return Response.json({ code: "42501", message: "esa cita no existe o no es tuya", details: null, hint: null }, { status: 403 });
            const fila = (resultado: string) => Response.json([{ resultado, cita_id: actual.id, version: actual.version }]);
            if (actual.version !== cuerpo.p_version) return fila("cambio");
            if (actual.estado !== "agendada" || actual.inicio <= new Date()) return fila("no_se_puede");
            actual.confirmacion = cuerpo.p_respuesta as "confirmada" | "no_puede";
            return fila("listo");
          }
        }
      }
    }
    return Response.json({ error: `ruta no simulada: ${req.method} ${u.pathname}` }, { status: 501 });
  };

  /** Una cita ya en la base (como la agendaría recepción): para armar cada prueba */
  function cita(c: Partial<CitaFalsa> & Pick<CitaFalsa, "doctor_id" | "inicio" | "fin">): CitaFalsa {
    const completa: CitaFalsa = {
      id: nuevoId(),
      sucursal_id: NORTE,
      sillon_id: null,
      paciente_id: nuevoId(),
      servicio_id: null,
      estado: "agendada",
      version: 1,
      confirmacion: null,
      recordatorio_en: null,
      ...c,
    };
    estado.citas.push(completa);
    return completa;
  }
  /** Un paciente ya dado de alta, con su teléfono en E.164 */
  function paciente(nombre: string, telefono: string) {
    const p = { id: nuevoId(), nombre, telefono, pre_registro: false };
    estado.pacientes.push(p);
    return p;
  }

  const entorno: EntornoPublico = { url: URL_FALSA, publicable: "llave-publicable-falsa", fetch: fetchFalso };
  const llamadasA = (metodo: string, ruta: string) => estado.llamadas.filter((l) => l.metodo === metodo && l.ruta === ruta);
  return { entorno, estado, cita, paciente, llamadasA };
}
