/**
 * Reinicia la «Clínica Dental Ejemplo» antes de una demo de venta (subfase 1.7; decisión de Diego, D1: el sello de
 * demo). Es la empresa de demostración: la única que se puede borrar entera, con su expediente, y solo con la llave
 * secreta (migración empresa_de_demostracion; supabase/tests/016_demostracion.test.sql).
 *
 *   node packages/db/semilla/reiniciar.ts                     → con las citas de la semana actual y la siguiente
 *   node packages/db/semilla/reiniciar.ts --lunes 2026-10-12  → dos semanas desde ese lunes
 *
 * 1. Guarda quién trabaja en ella (los dueños, doctores y recepción: la cuenta de Diego y las de ejemplo), en qué
 *    sucursales y con qué ficha de doctor. Las cuentas de la recepcionista de WhatsApp no: sus llaves se van con la
 *    empresa, y la prueba de punta a punta emite otras.
 * 2. Borra sus firmas de Storage (con la llave secreta; las de otra empresa ni se tocan).
 * 3. La borra entera por su puerta y carga la semilla otra vez (cargar.ts): los ids de la semilla salen iguales cada vez.
 * 4. Devuelve a cada quien su lugar: su renglón, sus sucursales y su ficha. Las cuentas (contraseña y código de la app)
 *    no se tocan: Diego entra igual que antes.
 *
 * La bitácora y «Quién lo abrió» de la demo no se borran nunca: se quedan, con el reinicio anotado.
 */
import { pathToFileURL } from "node:url";
import { cargarSemilla } from "./cargar.ts";
import { EMPRESA_EJEMPLO } from "./semilla.ts";
import { nube, type Nube } from "./nube.ts";

const E = `empresa_id=eq.${EMPRESA_EJEMPLO}`;

export async function reiniciarDemo(n: Nube = nube(), lunes?: string) {
  // 1. Quién trabaja en ella
  const miembros = await n.leer<{ usuario_id: string; puesto: string; nombre: string | null; activo: boolean }>(
    "miembros",
    `select=usuario_id,puesto,nombre,activo&${E}&puesto=neq.asistente`,
  );
  const quienes = new Set(miembros.map((m) => m.usuario_id));
  const asignadas = (await n.leer<{ usuario_id: string; sucursal_id: string }>("miembro_sucursales", `select=usuario_id,sucursal_id&${E}`)).filter(
    (a) => quienes.has(a.usuario_id),
  );
  const fichas = (await n.leer<{ id: string; usuario_id: string }>("doctores", `select=id,usuario_id&${E}&usuario_id=not.is.null`)).filter((f) =>
    quienes.has(f.usuario_id),
  );

  // 2. Sus firmas en Storage
  const firmas = await n.storage.todos("expediente", `${EMPRESA_EJEMPLO}/`);
  await n.storage.borrar("expediente", firmas);

  // 3. La empresa entera, por su puerta, y la semilla otra vez
  const carga = await cargarSemilla(n, lunes);

  // 4. Cada quien a su lugar
  if (miembros.length) await n.insertar("miembros", miembros.map((m) => ({ empresa_id: EMPRESA_EJEMPLO, ...m })));
  if (asignadas.length) await n.insertar("miembro_sucursales", asignadas.map((a) => ({ empresa_id: EMPRESA_EJEMPLO, ...a })));
  for (const f of fichas) await n.cambiar("doctores", `id=eq.${f.id}&${E}`, { usuario_id: f.usuario_id });

  const devueltos = await n.contar("miembros", E);
  return { ...carga, firmas: firmas.length, miembros: miembros.length, devueltos, fichas: fichas.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--lunes");
  const r = await reiniciarDemo(nube(), i >= 0 ? process.argv[i + 1] : undefined);
  console.table(r.cuadre);
  console.log(`Firmas borradas de Storage: ${r.firmas}.`);
  console.log(`Quienes trabajan en ella, de vuelta: ${r.devueltos} de ${r.miembros} (con ${r.fichas} fichas de doctor ligadas).`);
  console.log(r.cuadra && r.devueltos === r.miembros ? "Listo: la Clínica Dental Ejemplo está como nueva." : "ALGO NO CUADRA: revisa la tabla de arriba.");
  if (!r.cuadra || r.devueltos !== r.miembros) process.exit(1);
}
