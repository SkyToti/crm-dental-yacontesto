/**
 * Lo que no se ve al abrir baja aparte (subfase 1.7): Pacientes (con Zod), el expediente (con la firma), Importar,
 * Personal, la bitácora, la cita nueva, desde F2.1, «Clínica», desde F2.4, la cuenta de un paciente y la caja, y desde F2.5 el tablero del dueño. Así la primera pantalla (entrar) y la agenda no esperan a lo que solo abre
 * alguien a veces. Es el truco de src/perezosas.ts del prototipo: mientras no llega, React.lazy; ya llegado, el
 * componente tal cual. React.lazy suspendería el primer dibujo aunque el módulo ya estuviera, y React retrasa ~300 ms
 * lo que sale de un Suspense: para entonces el botón de origen ya cambió y la pantalla no crecería desde él (layoutId).
 * Por eso se piden todas en cuanto la app tiene un rato libre (precargar, desde App). Sus estilos siguen en la hoja
 * inicial (main.tsx): comparten clases.
 *
 * Si una no baja (sin internet y sin la copia del service worker), lo dice en su lugar y deja intentar otra vez: sin
 * esto, el error tumbaría la app entera.
 */
import { Component, lazy, Suspense, useReducer, useState, type ComponentType, type ReactNode } from "react";

function perezosa<P extends object>(cargar: () => Promise<{ default: ComponentType<P> }>) {
  let listo: ComponentType<P> | null = null;
  let pedido: Promise<{ default: ComponentType<P> }> | null = null;
  const pedir = () =>
    (pedido ??= cargar().then(
      (m) => {
        listo = m.default;
        return m;
      },
      (e: unknown) => {
        pedido = null; // la siguiente vez se vuelve a pedir
        throw e;
      },
    ));
  // React.lazy guarda su promesa para siempre, también si falló: para reintentar hace falta otra
  let Diferida = lazy(pedir);
  function Componente(props: P) {
    const [, otraVez] = useReducer((n: number) => n + 1, 0);
    // Si ya había bajado al abrirse, se dibuja directo; si no, por Diferida, y así se queda aunque baje después. Cambiar
    // de una a otra es cambiar de árbol, y React desmontaría la pantalla con lo que tuviera a medias: lo encontró la
    // holgura (CRM-H1) con el alta de «Personal», que se vaciaba al volver a la pestaña (supabase-js avisa SIGNED_IN y la
    // app entera se vuelve a dibujar). Ya bajada, Diferida se dibuja sin suspender
    const [directo] = useState(() => listo !== null);
    const Listo = listo;
    if (directo && Listo) return <Listo {...props} />;
    return (
      <Respaldo
        alReintentar={() => {
          Diferida = lazy(pedir);
          otraVez();
        }}
      >
        <Suspense fallback={null}>
          <Diferida {...props} />
        </Suspense>
      </Respaldo>
    );
  }
  return { Componente, pedir };
}

class Respaldo extends Component<{ alReintentar: () => void; children: ReactNode }, { fallo: boolean }> {
  override state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  override render() {
    if (!this.state.fallo) return this.props.children;
    return (
      <p className="campo-error perezosa-fallo" role="alert">
        No se pudo abrir esta parte de la app. Revisa la conexión.{" "}
        <button
          type="button"
          className="boton"
          onClick={() => {
            this.setState({ fallo: false });
            this.props.alReintentar();
          }}
        >
          Intentar otra vez
        </button>
      </p>
    );
  }
}

const pacientes = perezosa(() => import("./pacientes/Pacientes"));
const expediente = perezosa(() => import("./expediente/Expediente"));
const importar = perezosa(() => import("./pacientes/Importar"));
const personal = perezosa(() => import("./clinica/Personal"));
const fichaNueva = perezosa(() => import("./agenda/FichaNueva"));
const bitacora = perezosa(() => import("./bitacora/Bitacora"));
const configuracion = perezosa(() => import("./configuracion/Configuracion"));
const cuenta = perezosa(() => import("./cobros/Cuenta"));
const caja = perezosa(() => import("./cobros/Caja"));
const tablero = perezosa(() => import("./tablero/Tablero"));
const todas = [pacientes, expediente, importar, personal, fichaNueva, bitacora, configuracion, cuenta, caja, tablero];

export const Pacientes = pacientes.Componente;
export const Expediente = expediente.Componente;
export const Importar = importar.Componente;
export const Personal = personal.Componente;
export const FichaNueva = fichaNueva.Componente;
export const Bitacora = bitacora.Componente;
export const Configuracion = configuracion.Componente;
export const Cuenta = cuenta.Componente;
export const Caja = caja.Componente;
export const Tablero = tablero.Componente;

let pedidas = false;
/**
 * Las pide todas, una sola vez, cuando la app tiene un rato libre después de dibujar la primera pantalla: lo que baja
 * después no le quita red ni procesador a la primera vista. Si alguna falla, se vuelve a pedir al abrirla.
 */
export function precargar() {
  if (pedidas) return;
  pedidas = true;
  const pedirTodas = () => void Promise.all(todas.map((t) => t.pedir().catch(() => undefined)));
  if ("requestIdleCallback" in window) window.requestIdleCallback(pedirTodas, { timeout: 2000 });
  else setTimeout(pedirTodas, 600);
}
