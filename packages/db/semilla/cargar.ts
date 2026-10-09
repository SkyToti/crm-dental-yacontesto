/**
 * Carga la semilla «Clínica Dental Ejemplo» en el proyecto de la nube (subfase 1.2), con la llave secreta.
 *
 *   node packages/db/semilla/cargar.ts                     → la semana actual y la siguiente
 *   node packages/db/semilla/cargar.ts --lunes 2026-10-12  → dos semanas desde ese lunes
 *
 * Son las mismas filas que el SQL de semilla.ts (pruebas/semilla.test.ts lo comprueba), por la API de datos:
 * así no hay que pasar 130 KB de SQL por el MCP. Primero borra la empresa de ejemplo con todo lo suyo, también
 * sus miembros: después hay que volver a correr usuarios.ts. Al final cuadra cada tabla contra el generador.
 *
 * Desde 1.7 la borra por su puerta, public.reiniciar_la_demostracion(): es la empresa de demostración, la única que
 * se borra entera con su expediente. Para no perder a quien trabaja en ella (la cuenta de Diego), mejor reiniciar.ts.
 */
import { pathToFileURL } from "node:url";
import { EMPRESA_EJEMPLO, filasDeSemilla } from "./semilla.ts";
import { nube, type Nube } from "./nube.ts";

const TABLAS = ["empresas", "sucursales", "doctores", "sillones", "horarios_doctor", "servicios", "pacientes", "citas"] as const;

export async function cargarSemilla(n: Nube = nube(), lunes?: string) {
  const filas = filasDeSemilla(lunes ? { lunes } : {});
  // La de antes, por su puerta (solo la llave secreta; con su expediente): si no es la de demostración, no la toca y la
  // carga choca con ella
  await n.rpc("reiniciar_la_demostracion");
  for (const tabla of TABLAS) await n.insertar(tabla, filas[tabla]);

  const cuadre: { tabla: string; esperadas: number; en_la_nube: number }[] = [];
  for (const tabla of TABLAS) {
    const filtro = tabla === "empresas" ? `id=eq.${EMPRESA_EJEMPLO}` : `empresa_id=eq.${EMPRESA_EJEMPLO}`;
    cuadre.push({ tabla, esperadas: filas[tabla].length, en_la_nube: await n.contar(tabla, filtro) });
  }
  return { cuadre, cuadra: cuadre.every((c) => c.esperadas === c.en_la_nube), primeraCita: filas.citas[0]?.rango };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--lunes");
  const { cuadre, cuadra } = await cargarSemilla(nube(), i >= 0 ? process.argv[i + 1] : undefined);
  console.table(cuadre);
  console.log(cuadra ? "Cuadra: la nube tiene todo lo que escribió el generador." : "NO CUADRA: revisa la tabla de arriba.");
  console.log("Ahora: node packages/db/semilla/usuarios.ts (la carga borró los miembros de la empresa de ejemplo).");
  if (!cuadra) process.exit(1);
}
