/**
 * La agenda del día guardada en este aparato, para verla sin internet (subfase 1.7). Lo decidió el estudio (sección 13:
 * «sin internet se consulta la agenda del día guardada, sin editar: dos versiones de un expediente que luego hay que
 * reconciliar son un riesgo clínico») y Diego (D4, 9-oct-2026):
 *
 *  - se guarda la agenda de HOY de la sucursal activa: las citas, los nombres de sus pacientes, los doctores, los
 *    sillones y los horarios; cada vez que la agenda del día llega o cambia en vivo;
 *  - sirve solo a quien la guardó, solo ese día (en la hora de su sucursal) y solo mientras su sesión siga viva: el
 *    cierre por falta de uso y «Cambiar de usuario» la borran (useSesion.salir);
 *  - sin internet no se edita nada: la pantalla lo dice y apaga lo que cambia.
 *
 * Nada del expediente se guarda aquí. Vive en localStorage (unas decenas de KB) y todo va en try/catch: sin almacén,
 * simplemente no hay copia.
 */
import { SIN_FECHAS } from "@crm/dominio/agenda";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import type { Catalogo } from "../agenda/datos";
import type { Cita } from "../agenda/logica";
import type { Donde } from "../sesion/donde";

export interface CopiaDelDia {
  version: 1;
  usuario: string;
  /** cuándo se guardó (ms): «la agenda guardada a las 12:41» */
  guardada: number;
  /** el día (YYYY-MM-DD) en la hora de la sucursal */
  dia: string;
  donde: Donde;
  catalogo: Catalogo;
  citas: Cita[];
  /** los nombres de los pacientes de esas citas: [id, nombre] */
  nombres: [string, string][];
}

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const PREFIJO = "crm.copia.";

export function guardarCopia(almacen: Almacen | null, copia: CopiaDelDia) {
  try {
    const citas = copia.citas.map((c) => ({ ...c, inicio: c.inicio.toISOString(), fin: c.fin.toISOString() }));
    almacen?.setItem(`${PREFIJO}${copia.usuario}`, JSON.stringify({ ...copia, citas }));
  } catch {
    // sin almacén (o lleno) no hay copia: la agenda en línea sigue igual
  }
}

/** La copia de este usuario, si es de hoy en la hora de su sucursal; si no (o está rota), null */
export function leerCopia(almacen: Almacen | null, usuario: string, ahora = new Date()): CopiaDelDia | null {
  try {
    const c = JSON.parse(almacen?.getItem(`${PREFIJO}${usuario}`) ?? "null") as (Omit<CopiaDelDia, "citas"> & { citas: (Omit<Cita, "inicio" | "fin"> & { inicio: string; fin: string })[] }) | null;
    if (!c || c.version !== 1 || c.usuario !== usuario || !Array.isArray(c.citas) || !c.donde?.sucursal) return null;
    if (fechaLocalYMD(ahora, c.donde.sucursal.zona_horaria) !== c.dia) return null;
    // una guardada antes de F2.1 no trae los días cerrados y abiertos: se lee con nada por fecha
    const catalogo = { ...c.catalogo, porFecha: c.catalogo?.porFecha ?? SIN_FECHAS };
    return {
      ...c,
      catalogo,
      citas: c.citas.map((x) => ({
        ...x,
        inicio: new Date(x.inicio),
        fin: new Date(x.fin),
        // F2.3: lo que dijo el paciente y cuándo salió su recordatorio; JSON los guardó como texto
        ...(x.confirmacion && { confirmacion: { ...x.confirmacion, en: new Date(x.confirmacion.en) } }),
        ...(x.recordatorio && { recordatorio: new Date(x.recordatorio) }),
      })),
    };
  } catch {
    return null;
  }
}

/** Al cerrar la sesión: todas las copias de este aparato, y nada más */
export function borrarCopias(almacen: Almacen | null) {
  try {
    const claves: string[] = [];
    for (let i = 0; i < (almacen?.length ?? 0); i++) {
      const k = almacen?.key(i);
      if (k?.startsWith(PREFIJO)) claves.push(k);
    }
    for (const k of claves) almacen?.removeItem(k);
  } catch {
    // sin almacén no hay nada que borrar
  }
}
