/**
 * Lo que la bitácora le pide a la base (subfase 1.7). Solo el dueño la lee: lo decide la regla por fila de
 * public.bitacora (1.1), no esta pantalla. Se pide un día a la vez (el índice es por empresa y hora), de la más nueva a
 * la más vieja, de POR_PAGINA en POR_PAGINA.
 */
import type { Cliente } from "../supabase";
import { catalogo } from "../agenda/datos";
import { equipo } from "../clinica/datos";
import { TEMAS, type FilaBitacora, type Nombres, type Tema } from "./logica";

export const POR_PAGINA = 200;

const falla = (que: string) => new Error(`No pude leer ${que}. Revisa tu conexión e intenta de nuevo.`);

export interface Filtro {
  /** null: todos; "sistema": lo que hizo YaContesto sin usuario (la semilla, una importación) */
  persona: string | null;
  tema: Tema | null;
}

/** Una página de la bitácora de un día, de la más nueva a la más vieja; `antesDe`: la última que ya se ve */
export async function leerBitacora(
  supabase: Cliente,
  empresa: string,
  dia: { desde: Date; hasta: Date },
  filtro: Filtro,
  antesDe?: number,
): Promise<{ filas: FilaBitacora[]; hayMas: boolean }> {
  // El renglón de cambios_de_sucursal (la holgura, CRM-H1) solo existe para que la pantalla de la sucursal de antes se
  // entere: lo que pasó ya lo dice el cambio de la cita («Pasó la cita de … a Centro»), con quién y cuándo
  let q = supabase
    .from("bitacora")
    .select("*")
    .eq("empresa_id", empresa)
    .neq("tabla", "public.cambios_de_sucursal")
    .gte("en", dia.desde.toISOString())
    .lt("en", dia.hasta.toISOString());
  if (filtro.tema) q = q.in("tabla", TEMAS.find((t) => t.tema === filtro.tema)!.tablas);
  if (filtro.persona === "sistema") q = q.is("usuario_id", null);
  else if (filtro.persona) q = q.eq("usuario_id", filtro.persona);
  if (antesDe !== undefined) q = q.lt("id", antesDe);
  const { data, error } = await q.order("id", { ascending: false }).limit(POR_PAGINA + 1);
  if (error) throw falla("la bitácora");
  return { filas: data.slice(0, POR_PAGINA), hayMas: data.length > POR_PAGINA };
}

/** Los nombres de lo que no cambia de una página a otra: el equipo, los doctores, los sillones y los servicios */
export async function nombresDeLaClinica(
  supabase: Cliente,
  empresa: string,
  sucursales: { id: string; nombre: string }[],
  zona: string,
): Promise<Nombres> {
  const [e, c] = await Promise.all([equipo(supabase, empresa), catalogo(supabase, empresa)]).catch(() => {
    throw falla("los nombres del equipo");
  });
  return {
    zona,
    personas: new Map(e.personas.map((p) => [p.usuario_id, { nombre: p.nombre, puesto: p.puesto }])),
    pacientes: new Map(),
    doctores: new Map(c.doctores.map((d) => [d.id, d.nombre])),
    sillones: new Map(c.sillones.map((s) => [s.id, s.nombre])),
    sucursales: new Map(sucursales.map((s) => [s.id, s.nombre])),
    servicios: new Map(c.servicios.map((s) => [s.id, s.nombre])),
  };
}

/**
 * De qué paciente es cada renglón del expediente (D2): public.pacientes_de_la_bitacora da, de los ids de filas clínicas,
 * su paciente; nunca el contenido, y solo al dueño (lo decide la base). De 500 en 500, su tope.
 */
export async function pacientesDeLoClinico(supabase: Cliente, empresa: string, filas: FilaBitacora[]): Promise<Map<string, string>> {
  const ids = [...new Set(filas.filter((f) => f.tabla.startsWith("clinico.") && f.fila_id).map((f) => f.fila_id!))];
  const mapa = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 500) {
    const { data, error } = await supabase.rpc("pacientes_de_la_bitacora", { p_empresa: empresa, p_filas: ids.slice(i, i + 500) });
    if (error) throw falla("de quién es cada renglón del expediente");
    for (const r of data) mapa.set(r.fila_id, r.paciente_id);
  }
  return mapa;
}

/** Los nombres de unos pacientes, de 100 en 100 (para que la dirección de la petición no crezca de más) */
export async function nombresDePacientes(supabase: Cliente, ids: string[]): Promise<Map<string, string>> {
  const nombres = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("pacientes").select("id, nombre").in("id", ids.slice(i, i + 100));
    if (error) throw falla("los nombres de los pacientes");
    for (const p of data) nombres.set(p.id, p.nombre);
  }
  return nombres;
}
