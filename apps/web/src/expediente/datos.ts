/**
 * Lo que la pantalla del expediente le pide a la base (subfase 1.6; docs/decisiones/0010). Entra por las envolturas de
 * public, con el token de quien entró: las funciones de privado revisan el puesto y anotan cada lectura en consultas.
 * Las firmas son PNG en la cubeta privada «expediente» de Storage; la base solo deja bajarlas a quien abrió ese
 * expediente hace menos de 10 minutos. Cerrar una nota o guardar un consentimiento pide el código de la app, recién
 * tecleado: identificarse() lo verifica con Supabase Auth, y la base revisa la hora en el token.
 */
import type { Database } from "@crm/db/tipos";
import type { ClaveHistoria, DatosSeccion } from "@crm/dominio/historia";
import { huellaDe, rutaDeFirma, type Consulta, type ContenidoConsentimiento, type Quien } from "@crm/dominio/expediente";
import type { EventoOdontograma, MarcaNueva } from "@crm/dominio/odontograma";
import type { Cliente } from "../supabase";

type Funciones = Database["public"]["Functions"];

/** Un error de la base con su código: la pantalla decide qué decir (40001 = alguien guardó antes; 28000 = el código) */
export class ErrorDelExpediente extends Error {
  constructor(
    mensaje: string,
    readonly codigo: string | null,
  ) {
    super(mensaje);
  }
}

function errorDe(e: { code?: string; message: string } | null, que: string): ErrorDelExpediente {
  switch (e?.code) {
    case "42501":
      return new ErrorDelExpediente("Tu puesto no puede hacer eso en el expediente.", e.code);
    case "28000":
      return new ErrorDelExpediente("Pasaron más de 2 minutos desde tu código: escríbelo otra vez.", e.code);
    case "40001":
      return new ErrorDelExpediente("Alguien más lo guardó mientras lo editabas. Se volvió a cargar: revisa y guarda otra vez.", e.code);
    case "22023":
    case "P0001":
      // los mensajes de la base del expediente están escritos para leerse («la nota ya está cerrada…»)
      return new ErrorDelExpediente(e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".", e.code);
    case "23514":
      return new ErrorDelExpediente("Algo no cabe o no es válido. Revisa los campos e intenta de nuevo.", e.code);
    default:
      return new ErrorDelExpediente(`No pude ${que}. Revisa tu conexión e intenta de nuevo.`, e?.code ?? null);
  }
}

// ── Leer: cada lectura deja su renglón en consultas ─────────────────────────────────────────────────

export interface FirmaGuardada {
  id: string;
  quien: Quien;
  nombre: string;
  parentesco: string | null;
  archivo: string;
  huella: string;
  firmada_en: string;
}

export interface NotaLeida {
  id: string;
  sucursal_id: string;
  doctor_id: string;
  autor_id: string;
  adenda_de: string | null;
  texto: string;
  datos: Record<string, string>;
  estado: "borrador" | "cerrada";
  creada_en: string;
  cerrada_en: string | null;
  identificado_en: string | null;
  firmas: FirmaGuardada[];
}

export async function leerNotas(supabase: Cliente, paciente: string): Promise<NotaLeida[]> {
  const { data, error } = await supabase.rpc("leer_notas", { p_paciente: paciente });
  if (error) throw errorDe(error, "abrir las notas");
  return data.map((n) => ({
    ...n,
    adenda_de: n.adenda_de ?? null,
    cerrada_en: n.cerrada_en ?? null,
    identificado_en: n.identificado_en ?? null,
    estado: n.estado as NotaLeida["estado"],
    datos: (n.datos ?? {}) as Record<string, string>,
    firmas: (n.firmas ?? []) as unknown as FirmaGuardada[],
  }));
}

export interface VersionSeccion {
  seccion: ClaveHistoria;
  version: number;
  datos: DatosSeccion;
  escrita_por: string;
  escrita_en: string;
}

export async function leerHistoria(supabase: Cliente, paciente: string): Promise<VersionSeccion[]> {
  const { data, error } = await supabase.rpc("leer_historia", { p_paciente: paciente });
  if (error) throw errorDe(error, "abrir la historia clínica");
  return data.map((h) => ({ ...h, seccion: h.seccion as ClaveHistoria, datos: (h.datos ?? {}) as DatosSeccion }));
}

const comoEvento = (e: Funciones["leer_odontograma"]["Returns"][number] | Funciones["anotar_odontograma"]["Returns"][number]) =>
  ({ doctor_id: "", autor_id: "", ...e, cara: e.cara ?? null }) as EventoOdontograma;

export async function leerOdontograma(supabase: Cliente, paciente: string): Promise<EventoOdontograma[]> {
  const { data, error } = await supabase.rpc("leer_odontograma", { p_paciente: paciente });
  if (error) throw errorDe(error, "abrir el odontograma");
  return data.map(comoEvento);
}

export interface ConsentimientoLeido {
  id: string;
  sucursal_id: string;
  doctor_id: string;
  tratamiento: string;
  contenido: ContenidoConsentimiento;
  firmado_en: string;
  identificado_en: string;
  firmas: FirmaGuardada[];
}

export async function leerConsentimientos(supabase: Cliente, paciente: string): Promise<ConsentimientoLeido[]> {
  const { data, error } = await supabase.rpc("leer_consentimientos", { p_paciente: paciente });
  if (error) throw errorDe(error, "abrir los consentimientos");
  return data.map((c) => ({
    ...c,
    contenido: c.contenido as unknown as ContenidoConsentimiento,
    firmas: (c.firmas ?? []) as unknown as FirmaGuardada[],
  }));
}

/** Quién abrió el expediente: solo el dueño las ve (sus reglas por fila). Las más recientes primero. */
export async function consultasDe(supabase: Cliente, paciente: string): Promise<Consulta[]> {
  const { data, error } = await supabase
    .from("consultas")
    .select("usuario_id, puesto, que, en")
    .eq("paciente_id", paciente)
    .order("en", { ascending: false })
    .limit(300);
  if (error) throw errorDe(error, "leer quién abrió el expediente");
  return data as Consulta[];
}

/** Los nombres que se enseñan: las fichas de doctor (con su cédula) y, para el dueño, su equipo. Y mi ficha, si tengo. */
export async function nombresDe(supabase: Cliente, empresa: string, usuario: string) {
  const [doctores, miembros] = await Promise.all([
    supabase.from("doctores").select("id, nombre, cedula, usuario_id, activo").eq("empresa_id", empresa),
    supabase.from("miembros").select("usuario_id, nombre").eq("empresa_id", empresa),
  ]);
  if (doctores.error || miembros.error) throw errorDe(null, "leer los nombres del equipo");
  // Quién es cada usuario: como lo conoce su equipo (miembros, el nombre de «Personal»). El dueño ve a todo su equipo;
  // los demás solo su renglón, así que para ellos va el nombre de la ficha de doctor de quien escribió
  const personas = new Map<string, string>();
  for (const d of doctores.data) if (d.usuario_id) personas.set(d.usuario_id, d.nombre);
  for (const m of miembros.data) if (m.nombre) personas.set(m.usuario_id, m.nombre);
  return {
    doctores: new Map(doctores.data.map((d) => [d.id, { nombre: d.nombre, cedula: d.cedula }])),
    personas,
    /** escribe en el expediente solo quien tiene su ficha de doctor activa (docs/decisiones/0005) */
    miFicha: doctores.data.find((d) => d.usuario_id === usuario && d.activo)?.id ?? null,
  };
}

// ── Escribir ─────────────────────────────────────────────────────────────────────────────────────────

/** Guarda una sección como la versión siguiente de la que se vio. 40001: alguien la guardó antes. */
export async function guardarSeccion(supabase: Cliente, paciente: string, seccion: ClaveHistoria, datos: DatosSeccion, vista: number) {
  const { data, error } = await supabase.rpc("guardar_historia", {
    p_paciente: paciente,
    p_seccion: seccion,
    p_datos: datos,
    p_version_vista: vista,
  });
  if (error) throw errorDe(error, "guardar la sección");
  return data;
}

export async function anotar(supabase: Cliente, paciente: string, sucursal: string, marcas: MarcaNueva[]): Promise<EventoOdontograma[]> {
  const { data, error } = await supabase.rpc("anotar_odontograma", {
    p_paciente: paciente,
    p_sucursal: sucursal,
    p_marcas: marcas.map((m) => ({ ...m, accion: m.accion ?? "marca" })),
  });
  if (error) throw errorDe(error, "anotar el odontograma");
  return data.map(comoEvento);
}

export async function escribirNota(
  supabase: Cliente,
  paciente: string,
  sucursal: string,
  texto: string,
  datos: Record<string, string>,
  adendaDe: string | null,
): Promise<string> {
  const { data, error } = await supabase.rpc("escribir_nota", {
    p_paciente: paciente,
    p_sucursal: sucursal,
    p_texto: texto,
    p_datos: datos,
    ...(adendaDe && { p_adenda_de: adendaDe }),
  });
  if (error) throw errorDe(error, "guardar la nota");
  return data;
}

export async function editarNota(supabase: Cliente, nota: string, texto: string, datos: Record<string, string>) {
  const { error } = await supabase.rpc("editar_nota", { p_nota: nota, p_texto: texto, p_datos: datos });
  if (error) throw errorDe(error, "guardar la nota");
}

export async function descartarNota(supabase: Cliente, nota: string) {
  const { error } = await supabase.rpc("descartar_nota", { p_nota: nota });
  if (error) throw errorDe(error, "descartar el borrador");
}

export interface FirmaParaGuardar {
  id: string;
  quien: Quien;
  nombre: string;
  parentesco?: string;
  huella: string;
}

export async function cerrarNota(supabase: Cliente, nota: string, firma: FirmaParaGuardar | null): Promise<string> {
  const { data, error } = await supabase.rpc("cerrar_nota", { p_nota: nota, ...(firma && { p_firma: { ...firma } }) });
  if (error) throw errorDe(error, "cerrar la nota");
  return data;
}

export async function firmarConsentimiento(
  supabase: Cliente,
  paciente: string,
  sucursal: string,
  tratamiento: string,
  contenido: ContenidoConsentimiento,
  firmas: FirmaParaGuardar[],
): Promise<string> {
  const { data, error } = await supabase.rpc("firmar_consentimiento", {
    p_paciente: paciente,
    p_sucursal: sucursal,
    p_tratamiento: tratamiento,
    p_contenido: contenido,
    p_firmas: firmas.map((f) => ({ ...f })),
  });
  if (error) throw errorDe(error, "guardar el consentimiento");
  return data;
}

// ── Las firmas en Storage ────────────────────────────────────────────────────────────────────────────

/** Sube la imagen de una firma (sin sobrescribir nunca) y devuelve su id y su huella */
export async function subirFirma(supabase: Cliente, empresa: string, paciente: string, png: Blob): Promise<{ id: string; huella: string }> {
  const id = crypto.randomUUID();
  const huella = await huellaDe(new Uint8Array(await png.arrayBuffer()));
  const { error } = await supabase.storage
    .from("expediente")
    .upload(rutaDeFirma(empresa, paciente, id), png, { contentType: "image/png", upsert: false });
  if (error) throw new ErrorDelExpediente("No pude guardar la imagen de la firma. Revisa tu conexión e intenta de nuevo.", null);
  return { id, huella };
}

/** La imagen de una firma para enseñarla, y si su huella es la que se guardó al firmar */
export async function bajarFirma(supabase: Cliente, firma: FirmaGuardada): Promise<{ url: string; verificada: boolean }> {
  const { data, error } = await supabase.storage.from("expediente").download(firma.archivo);
  if (error || !data) throw new ErrorDelExpediente("No pude traer la imagen de la firma.", null);
  const huella = await huellaDe(new Uint8Array(await data.arrayBuffer()));
  return { url: URL.createObjectURL(data), verificada: huella === firma.huella };
}

// ── Volver a identificarse ───────────────────────────────────────────────────────────────────────────

/**
 * Verifica el código de la app (TOTP) de quien entró. Supabase Auth renueva su token con la hora de este código, y la
 * base pide que sea de hace menos de 2 minutos para cerrar una nota o guardar un consentimiento. null si salió bien.
 */
export async function identificarse(supabase: Cliente, codigo: string): Promise<string | null> {
  const { data: lista, error: e1 } = await supabase.auth.mfa.listFactors();
  const factor = lista?.totp.find((f) => f.status === "verified");
  if (e1 || !factor) return "No encuentro tu app de códigos. Sal y vuelve a entrar.";
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo });
  if (!error) return null;
  if (error.code === "mfa_verification_failed" || error.code === "mfa_challenge_expired") {
    return "Ese código no es. Escribe el que aparece ahora en tu app (cambia cada 30 segundos).";
  }
  if (error.code === "over_request_rate_limit") return "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.";
  return "No se pudo revisar tu código. Revisa tu conexión e intenta de nuevo.";
}
