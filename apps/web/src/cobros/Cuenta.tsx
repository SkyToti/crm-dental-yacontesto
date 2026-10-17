/**
 * La cuenta de un paciente (F2.4; docs/decisiones/0017): crece desde «Cuenta» en su ficha y regresa a ella. Sus
 * presupuestos (el plan de tratamiento con sus precios), sus cobros y su saldo, que suma la base. Con D6: la ven el dueño,
 * los doctores y recepción; arman el presupuesto el dueño y los doctores; registran que el paciente lo acepta, con su
 * firma, los tres; cobran el dueño y recepción. Lo que no le toca a un puesto no se le ofrece, y de todos modos decide la
 * base.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { pesos } from "@crm/dominio/dinero";
import type { Cliente } from "../supabase";
import type { Opcion, Sucursal } from "../sesion/donde";
import type { Paciente } from "../pacientes/datos";
import { Aviso, type DatosAviso } from "../ui/Aviso";
import Pantalla from "../ui/PantallaCompleta";
import { useTelefono } from "../ui/pantalla";
import { fecha, fechaHora } from "../expediente/logica";
import ArmarPresupuesto from "./ArmarPresupuesto";
import Cobrar from "./Cobrar";
import { catalogoDe, doctoresDe, leerCuenta, type Cuenta as DatosCuenta } from "./datos";
import HojaPresupuesto from "./HojaPresupuesto";
import { ESTADO_DEL_PRESUPUESTO, metodoEnFrase, saldoEnPalabras, seConfunden } from "./logica";
import Recibo from "./Recibo";

export interface ContextoCuenta {
  supabase: Cliente;
  opcion: Opcion;
  sucursal: Sucursal;
  paciente: Paciente;
  catalogo: { id: string; nombre: string; precio: number }[];
  doctores: ReadonlyMap<string, string>;
  puedeArmar: boolean;
  puedeAceptar: boolean;
  puedeCobrar: boolean;
  avisar: (aviso: DatosAviso) => void;
}

type Vista =
  | { tipo: "nada" }
  | { tipo: "presupuesto"; id: string }
  | { tipo: "armar"; id: string | null }
  | { tipo: "cobrar"; presupuesto: string | null }
  | { tipo: "cobro"; id: string };

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  sucursal: Sucursal;
  paciente: Paciente;
  alCerrar: () => void;
}

export default function Cuenta({ supabase, opcion, sucursal, paciente, alCerrar }: Props) {
  const [cuenta, setCuenta] = useState<DatosCuenta | null>(null);
  const [catalogo, setCatalogo] = useState<ContextoCuenta["catalogo"] | null>(null);
  const [doctores, setDoctores] = useState<ReadonlyMap<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>({ tipo: "nada" });
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  // en el teléfono la hoja va debajo de la lista: al abrir algo, se desliza a la vista
  const telefono = useTelefono();
  const derecha = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (telefono && vista.tipo !== "nada") derecha.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [telefono, vista]);

  const cargar = useCallback(async () => {
    try {
      setCuenta(await leerCuenta(supabase, paciente.id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [supabase, paciente.id]);

  useEffect(() => {
    void cargar();
    Promise.all([catalogoDe(supabase, opcion.empresa_id), doctoresDe(supabase, opcion.empresa_id)])
      .then(([c, d]) => {
        setCatalogo(c);
        setDoctores(d);
      })
      .catch((e: Error) => setError(e.message));
  }, [cargar, supabase, opcion.empresa_id]);

  const ctx: ContextoCuenta | null = useMemo(
    () =>
      catalogo && {
        supabase,
        opcion,
        sucursal,
        paciente,
        catalogo,
        doctores,
        puedeArmar: opcion.puesto === "dueno" || opcion.puesto === "doctor",
        puedeAceptar: opcion.puesto !== "asistente",
        puedeCobrar: opcion.puesto === "dueno" || opcion.puesto === "recepcion",
        avisar: setAviso,
      },
    [catalogo, supabase, opcion, sucursal, paciente, doctores],
  );

  const zona = sucursal.zona_horaria;
  const saldo = cuenta ? saldoEnPalabras(cuenta.saldo.saldo) : null;
  const presupuesto = vista.tipo === "presupuesto" ? cuenta?.presupuestos.find((p) => p.id === vista.id) : undefined;
  const aArmar = vista.tipo === "armar" && vista.id ? cuenta?.presupuestos.find((p) => p.id === vista.id) : undefined;
  const cobro = vista.tipo === "cobro" ? cuenta?.cobros.find((c) => c.id === vista.id) : undefined;
  const aceptados = cuenta?.presupuestos.filter((p) => p.estado === "aceptado") ?? [];
  const confusos = seConfunden(cuenta?.presupuestos ?? [], (p) => fecha(p.creado_en, zona));

  return (
    <Pantalla
      layoutId="cuenta"
      titulo={paciente.nombre}
      sub="Presupuestos y cobros · Lo ven el dueño, los doctores y recepción · Un cobro no se borra: se cancela con su motivo"
      clase="expediente cuenta"
      alCerrar={alCerrar}
    >
      <div className="exp-cuerpo cuenta-cuerpo" aria-busy={(!cuenta || !ctx) && !error}>
        <div className="agenda-resumen cuenta-resumen" aria-live="polite">
          <p className="agenda-cifra cuenta-saldo" data-tono={saldo?.tono}>
            <span className="agenda-cifra-valor">{saldo ? saldo.texto : "…"}</span>
            <span className="agenda-cifra-etiqueta">su saldo</span>
          </p>
          <p className="agenda-cifra">
            <span className="agenda-cifra-valor">{cuenta ? pesos(cuenta.saldo.aceptado) : "…"}</span>
            <span className="agenda-cifra-etiqueta">en presupuestos aceptados</span>
          </p>
          <p className="agenda-cifra">
            <span className="agenda-cifra-valor">{cuenta ? pesos(cuenta.saldo.pagado) : "…"}</span>
            <span className="agenda-cifra-etiqueta">pagado</span>
          </p>
        </div>
        {error && (
          <p className="campo-error" role="alert">
            {error}
          </p>
        )}
        <div className="exp-dos">
          <div className="exp-lista-col cuenta-lista-col">
            <div className="exp-lista-cabeza">
              <h2 className="cuenta-seccion">Presupuestos</h2>
              {ctx?.puedeArmar && (
                <button type="button" className="boton boton-principal" onClick={() => setVista({ tipo: "armar", id: null })}>
                  Nuevo presupuesto
                </button>
              )}
            </div>
            <ul className="exp-lista cuenta-lista" aria-label="Presupuestos">
              {cuenta?.presupuestos.length === 0 && <li className="cuenta-vacio">Sin presupuestos todavía.</li>}
              {cuenta?.presupuestos.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="exp-fila"
                    data-abierta={(vista.tipo === "presupuesto" && vista.id === p.id) || undefined}
                    onClick={() => setVista({ tipo: "presupuesto", id: p.id })}
                  >
                    <span className="exp-fila-titulo">
                      {pesos(p.total)} · {ESTADO_DEL_PRESUPUESTO[p.estado]}
                    </span>
                    <span className="exp-fila-meta">
                      {(confusos.has(p.id) ? fechaHora : fecha)(p.creado_en, zona)} · {p.partidas.length} {p.partidas.length === 1 ? "partida" : "partidas"}
                      {p.estado === "aceptado" && ` · abonado ${pesos(p.pagado)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="exp-lista-cabeza">
              <h2 className="cuenta-seccion">Cobros</h2>
              {ctx?.puedeCobrar && (
                <button type="button" className="boton boton-principal" onClick={() => setVista({ tipo: "cobrar", presupuesto: aceptados[0]?.id ?? null })}>
                  Cobrar
                </button>
              )}
            </div>
            <ul className="exp-lista cuenta-lista" aria-label="Cobros">
              {cuenta?.cobros.length === 0 && <li className="cuenta-vacio">Sin cobros todavía.</li>}
              {cuenta?.cobros.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="exp-fila"
                    data-abierta={(vista.tipo === "cobro" && vista.id === c.id) || undefined}
                    data-cancelado={c.cancelado_en ? true : undefined}
                    onClick={() => setVista({ tipo: "cobro", id: c.id })}
                  >
                    <span className="exp-fila-titulo">
                      {pesos(c.monto)} {metodoEnFrase(c.metodo)}
                      {c.cancelado_en && " · cancelado"}
                    </span>
                    <span className="exp-fila-meta">
                      {fecha(c.recibido_en, zona)} · folio {c.folio} · {c.presupuesto_id ? "abono a su presupuesto" : "a cuenta"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="exp-derecha" ref={derecha}>
            {ctx && cuenta && (
              <>
                {vista.tipo === "nada" && (
                  <div className="exp-hoja exp-hoja-vacia">
                    <p>Elige un presupuesto o un cobro para verlo.</p>
                  </div>
                )}
                {presupuesto && (
                  <HojaPresupuesto
                    key={`${presupuesto.id}-${presupuesto.version}-${presupuesto.estado}`}
                    ctx={ctx}
                    p={presupuesto}
                    alCambiar={() => void cargar()}
                    alVolverAArmar={() => setVista({ tipo: "armar", id: presupuesto.id })}
                    alCobrar={() => setVista({ tipo: "cobrar", presupuesto: presupuesto.id })}
                  />
                )}
                {vista.tipo === "armar" && (vista.id === null || aArmar) && (
                  <ArmarPresupuesto
                    ctx={ctx}
                    actual={aArmar ?? null}
                    alGuardar={(id) => {
                      void cargar().then(() => setVista({ tipo: "presupuesto", id }));
                    }}
                    alCancelar={() => setVista(aArmar ? { tipo: "presupuesto", id: aArmar.id } : { tipo: "nada" })}
                  />
                )}
                {vista.tipo === "cobrar" && (
                  <Cobrar
                    ctx={ctx}
                    aceptados={aceptados}
                    inicial={vista.presupuesto}
                    alCobrar={(id) => {
                      void cargar().then(() => setVista({ tipo: "cobro", id }));
                    }}
                    alCancelar={() => setVista({ tipo: "nada" })}
                  />
                )}
                {cobro && (
                  <Recibo
                    key={`${cobro.id}-${cobro.cancelado_en ?? ""}`}
                    supabase={supabase}
                    empresa={opcion.empresa}
                    sucursales={opcion.sucursales}
                    zona={zona}
                    paciente={paciente.nombre}
                    cobro={cobro}
                    saldo={cuenta.saldo.saldo}
                    puedeCancelar={ctx.puedeCobrar}
                    alCambiar={() => void cargar()}
                    avisar={setAviso}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <p className="agenda-nota">Datos de ejemplo, ficticios · Recibo simple, sin factura (CFDI) · Cada cobro y cada cambio quedan en la bitácora</p>
      <AnimatePresence>{aviso && <Aviso key={aviso.texto} aviso={aviso} alCerrar={cerrarAviso} />}</AnimatePresence>
    </Pantalla>
  );
}
