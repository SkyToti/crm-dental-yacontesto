/**
 * Lo que la pantalla de pacientes le pide a la base (subfase 1.3). Todo va con el token de quien entró: lo que la
 * base no le deja ver no llega (las reglas por fila; docs/decisiones/0005). La búsqueda y los duplicados son
 * funciones de la base (public.buscar_pacientes y public.posibles_duplicados) con los permisos de quien llama.
 */
import type { Database } from "@crm/db/tipos";
import type { Candidato } from "@crm/dominio/importar";
import type { DatosPaciente } from "@crm/dominio/pacientes";
import type { Cliente } from "../supabase";
import { rangoDe } from "../datos/rango";
import { erroresDeLaBase, type CitaDePaciente } from "./logica";

const COLUMNAS = "id, nombre, telefono, correo, fecha_nacimiento, curp, activo, creado_en, pre_registro";

export interface Paciente {
  id: string;
  nombre: string;
  telefono: string | null;
  correo: string | null;
  fecha_nacimiento: string | null;
  curp: string | null;
  activo: boolean;
  creado_en: string;
  /** lo dio de alta la recepcionista de WhatsApp con solo su nombre y su teléfono (1.5): recepción lo completa */
  pre_registro: boolean;
}

export type Coincidencia = Database["public"]["Functions"]["posibles_duplicados"]["Returns"][number];

export const POR_PAGINA = 50;

const falla = (que: string) => new Error(`No pude leer ${que}. Revisa tu conexión e intenta de nuevo.`);

/** Una página de la lista, en orden alfabético (sin acentos, así «Álvarez» va con la A), y cuántos son en total */
export async function pagina(supabase: Cliente, empresa: string, desde: number): Promise<{ pacientes: Paciente[]; total: number }> {
  const { data, error, count } = await supabase
    .from("pacientes")
    .select(COLUMNAS, { count: "exact" })
    .eq("empresa_id", empresa)
    .order("nombre_busqueda")
    .order("id")
    .range(desde, desde + POR_PAGINA - 1);
  if (error) throw falla("la lista de pacientes");
  return { pacientes: data, total: count ?? data.length };
}

/** La búsqueda que perdona errores: la hace la base, por nombre, teléfono o CURP; lo más parecido primero */
export async function buscar(supabase: Cliente, empresa: string, texto: string): Promise<Paciente[]> {
  const { data, error } = await supabase.rpc("buscar_pacientes", { p_empresa: empresa, p_texto: texto, p_cuantos: POR_PAGINA }).select(COLUMNAS);
  if (error) throw falla("la búsqueda");
  return data;
}

/** Sus citas: solo las de las sucursales que ve quien mira (las citas son de cada sucursal); la dueña, todas */
export async function citasDe(supabase: Cliente, paciente: string): Promise<CitaDePaciente[]> {
  const { data, error } = await supabase
    .from("citas")
    .select("id, rango, estado, sucursales(nombre, zona_horaria), doctores(nombre), servicios(nombre)")
    .eq("paciente_id", paciente)
    .order("rango", { ascending: false })
    .limit(200);
  if (error) throw falla("sus citas");
  return data.flatMap((c) => {
    const rango = rangoDe(c.rango);
    if (!rango) return [];
    return [
      {
        id: c.id,
        ...rango,
        estado: c.estado,
        sucursal: c.sucursales?.nombre ?? "Sucursal",
        zona: c.sucursales?.zona_horaria ?? "America/Mexico_City",
        doctor: c.doctores?.nombre ?? null,
        servicio: c.servicios?.nombre ?? null,
      },
    ];
  });
}

/** Quién de la empresa ya tiene ese teléfono o esa CURP (sin contar al que se está editando) */
export async function duplicados(
  supabase: Cliente,
  empresa: string,
  candidato: { nombre: string; telefono: string | null; curp: string | null },
  excepto: string | null,
): Promise<Coincidencia[]> {
  if (!candidato.telefono && !candidato.curp) return [];
  const { data, error } = await supabase.rpc("posibles_duplicados", {
    p_empresa: empresa,
    p_candidatos: [{ n: 1, ...candidato }],
    ...(excepto && { p_excepto: excepto }),
  });
  if (error) throw falla("si ya está dado de alta");
  return data;
}

/**
 * Da de alta (sin id) o cambia sus datos. Si la base dice que no, lo que dijo, junto a su campo. Guardar sus datos completa
 * el pre-registro de WhatsApp (1.5): se le quita la marca.
 */
export async function guardar(
  supabase: Cliente,
  empresa: string,
  datos: DatosPaciente,
  id: string | null,
): Promise<{ paciente: Paciente } | { errores: Record<string, string> }> {
  const r = id
    ? await supabase.from("pacientes").update({ ...datos, pre_registro: false }).eq("id", id).select(COLUMNAS).single()
    : await supabase.from("pacientes").insert({ empresa_id: empresa, ...datos }).select(COLUMNAS).single();
  if (r.error || !r.data) return { errores: erroresDeLaBase(r.error && r.status ? r.error : null) };
  return { paciente: r.data };
}

// ── La importación (Importar.tsx) ────────────────────────────────────────────────────────────────────

/** Cuántos pacientes tiene la empresa: antes y después de importar, para el cuadre */
export async function contar(supabase: Cliente, empresa: string): Promise<number> {
  const { count, error } = await supabase.from("pacientes").select("id", { count: "exact", head: true }).eq("empresa_id", empresa);
  if (error || count === null) throw falla("cuántos pacientes hay");
  return count;
}

/** public.posibles_duplicados para un bloque de candidatos de la importación */
export const duplicadosDe =
  (supabase: Cliente, empresa: string) =>
  async (candidatos: Candidato[]): Promise<Coincidencia[]> => {
    const { data, error } = await supabase.rpc("posibles_duplicados", { p_empresa: empresa, p_candidatos: candidatos.map((c) => ({ ...c })) });
    if (error) throw falla("si ya estaban dados de alta");
    return data;
  };

/** Da de alta un bloque de un jalón: una petición, así que entra entero o no entra. null si entró. */
export async function insertar(supabase: Cliente, empresa: string, datos: DatosPaciente[]): Promise<string | null> {
  const { error, status } = await supabase.from("pacientes").insert(datos.map((d) => ({ empresa_id: empresa, ...d })));
  if (!error) return null;
  return Object.values(erroresDeLaBase(status ? error : null))[0] ?? "La base no los aceptó.";
}
