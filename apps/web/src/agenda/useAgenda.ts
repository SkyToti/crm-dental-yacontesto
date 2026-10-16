/**
 * Las citas que se ven, al día y en vivo (subfase 1.4). Lee las de la ventana (de lo que pide la vista) y escucha las
 * de sus sucursales: lo que cambia otra pantalla llega por Realtime y se aplica con su versión (aplicar, logica.ts).
 * Si el canal se cae y vuelve, se vuelve a leer todo: lo que pasó mientras tanto no llegó en vivo.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Cliente } from "../supabase";
import type { CopiaDelDia } from "../sinRed/copia";
import { catalogo as leerCatalogo, citasEntre, escucharCitas, nombresDe, type Catalogo, type EstadoDelCanal } from "./datos";
import { aplicar, quitar, quitarSiSigueEn, type Cita } from "./logica";

/**
 * Los doctores, sillones, servicios, horarios y días cerrados y abiertos; sin internet, los de la copia del día
 * (`guardado`) y no se piden. `recargar` (y `refresco`, que sube desde afuera cuando el dueño cambia algo en «Clínica»,
 * F2.1) los vuelve a leer sin quitar lo que se ve: lo nuevo reemplaza a lo de antes cuando llega, y si no llega, se queda
 * lo de antes.
 */
export function useCatalogo(supabase: Cliente, empresa: string, guardado: Catalogo | null = null, refresco = 0) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(guardado);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  // ¿ya hay uno de esta empresa? Si volver a leer falla, se queda el que hay y no se avisa
  const tiene = useRef(false);
  // otra empresa: «Cargando la agenda…» hasta que llegue la suya
  useEffect(() => {
    if (guardado) return;
    tiene.current = false;
    setCatalogo(null);
  }, [supabase, empresa, guardado]);
  useEffect(() => {
    if (guardado) return;
    let vigente = true;
    leerCatalogo(supabase, empresa)
      .then((c) => {
        if (!vigente) return;
        tiene.current = true;
        setCatalogo(c);
        setError(null);
      })
      .catch((e: Error) => {
        if (vigente && !tiene.current) setError(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [supabase, empresa, guardado, vuelta, refresco]);
  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  return { catalogo, error, recargar };
}

/**
 * Las citas de la ventana, al día y en vivo. Con `copia` (sin internet desde que se abrió la app, 1.7) son las de la
 * agenda guardada del día: no se piden ni se escuchan, y el canal se queda «sin conexión».
 */
export function useCitas(supabase: Cliente, sucursales: readonly string[], ventana: { desde: Date; hasta: Date }, copia: CopiaDelDia | null = null) {
  const [citas, setCitas] = useState<Cita[] | null>(null);
  const [nombres, setNombres] = useState<Map<string, string>>(() => new Map());
  const [error, setError] = useState<string | null>(null);
  const [canal, setCanal] = useState<EstadoDelCanal>("conectando");
  const clave = sucursales.join(",");
  const desde = ventana.desde.getTime();
  const hasta = ventana.hasta.getTime();
  // lo que se ve, para lo que llega en vivo: una cita que se movió fuera de la ventana sale
  const seVe = useCallback((c: Cita) => c.inicio.getTime() >= desde && c.inicio.getTime() < hasta && clave.split(",").includes(c.sucursal), [desde, hasta, clave]);
  const version = useRef(0);

  const leer = useCallback(async () => {
    const v = ++version.current;
    setError(null);
    if (copia) {
      setCitas(copia.citas.filter((c) => c.inicio.getTime() >= desde && c.inicio.getTime() < hasta && clave.split(",").includes(c.sucursal)));
      setNombres(new Map(copia.nombres));
      return;
    }
    try {
      const r = await citasEntre(supabase, clave.split(","), new Date(desde), new Date(hasta));
      if (v !== version.current) return;
      setCitas(r.citas);
      setNombres((n) => new Map([...n, ...r.nombres]));
    } catch (e) {
      if (v === version.current) setError((e as Error).message);
    }
  }, [supabase, clave, desde, hasta, copia]);

  useEffect(() => {
    setCitas(null);
    void leer();
  }, [leer]);

  // Los nombres de los pacientes que llegaron en vivo y no estaban: se piden juntos, un momento después
  const faltan = useRef(new Set<string>());
  const pedirNombres = useRef<number | null>(null);
  const nombrar = useCallback(
    (paciente: string) => {
      faltan.current.add(paciente);
      if (pedirNombres.current !== null) return;
      pedirNombres.current = window.setTimeout(() => {
        const ids = [...faltan.current];
        faltan.current.clear();
        pedirNombres.current = null;
        void nombresDe(supabase, ids).then((m) => setNombres((n) => new Map([...n, ...m])));
      }, 120);
    },
    [supabase],
  );

  // En vivo: lo de las mismas sucursales, con las reglas por fila de quien mira
  const seVeRef = useRef(seVe);
  seVeRef.current = seVe;
  const nombresRef = useRef(nombres);
  nombresRef.current = nombres;
  useEffect(() => {
    if (copia) {
      setCanal("sin_conexion");
      return;
    }
    let caido = false;
    setCanal("conectando");
    const dejar = escucharCitas(
      supabase,
      clave.split(","),
      (e) => {
        if (e.tipo === "baja") return setCitas((cs) => cs && quitar(cs, e.id));
        if (e.tipo === "salio") return setCitas((cs) => cs && quitarSiSigueEn(cs, e.id, e.de));
        if (!nombresRef.current.has(e.cita.paciente)) nombrar(e.cita.paciente);
        setCitas((cs) => cs && aplicar(cs, e.cita, seVeRef.current));
      },
      (estado) => {
        setCanal(estado);
        if (estado === "sin_conexion") caido = true;
        else if (estado === "en_vivo" && caido) {
          caido = false;
          void leer(); // lo que pasó mientras no hubo conexión
        }
      },
    );
    return () => {
      dejar();
      if (pedirNombres.current !== null) window.clearTimeout(pedirNombres.current);
      pedirNombres.current = null;
    };
  }, [supabase, clave, nombrar, leer, copia]);

  /** Lo que contestó la base a un cambio de esta pantalla (o lo que se pinta antes de que conteste) */
  const poner = useCallback((c: Cita) => setCitas((cs) => cs && aplicar(cs, c, seVeRef.current)), []);
  const nombre = useCallback((paciente: string, n: string) => setNombres((m) => new Map(m).set(paciente, n)), []);

  return { citas, nombres, error, canal, recargar: leer, poner, nombre };
}
