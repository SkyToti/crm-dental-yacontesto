/**
 * Quién ya entró en esta computadora (o tableta), para «cambiar de usuario» rápido: se toca el nombre y solo
 * faltan la contraseña y el código. Se guarda el correo y el nombre, nada secreto.
 *
 * Vive en localStorage de este navegador. Puede venir vacío o fallar (ventana privada, datos borrados), así
 * que todo va en try/catch y la pantalla funciona igual sin la lista.
 */
export interface Reciente {
  correo: string;
  nombre: string;
}

const CLAVE = "crm.recientes";
const MAXIMO = 8;

type Almacen = Pick<Storage, "getItem" | "setItem">;

/** El último en entrar va primero, sin repetirse */
export function recordar(lista: Reciente[], quien: Reciente): Reciente[] {
  return [quien, ...lista.filter((r) => r.correo !== quien.correo)].slice(0, MAXIMO);
}

export function olvidar(lista: Reciente[], correo: string): Reciente[] {
  return lista.filter((r) => r.correo !== correo);
}

export function leerRecientes(almacen: Almacen | null): Reciente[] {
  try {
    const crudo: unknown = JSON.parse(almacen?.getItem(CLAVE) ?? "[]");
    if (!Array.isArray(crudo)) return [];
    return crudo
      .filter(
        (r): r is Reciente =>
          typeof r === "object" && r !== null && typeof r.correo === "string" && typeof r.nombre === "string",
      )
      .slice(0, MAXIMO);
  } catch {
    return [];
  }
}

export function guardarRecientes(almacen: Almacen | null, lista: Reciente[]): void {
  try {
    almacen?.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    // sin almacén, la lista solo dura esta sesión de la pantalla
  }
}

/** localStorage, o null si este navegador no lo deja usar */
export function almacenLocal(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
