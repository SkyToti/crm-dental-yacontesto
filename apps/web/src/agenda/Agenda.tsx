/**
 * La agenda de verdad (subfase 1.4; docs/decisiones/0008). Reemplaza a «Hoy»: es lo primero que se ve al entrar.
 * Es la Agenda.tsx del prototipo (Día, Semana y Mes; arrastrar con la sombra, el choque en ámbar antes de soltar y
 * Deshacer) con los datos de la base:
 *   - crear, mover y cambiar de estado son funciones de la base con los permisos de quien llama; si chocan, contestan
 *     con qué, y el aviso en ámbar lo dice (también si alguien ganó el hueco en el mismo segundo);
 *   - cada cambio viaja en vivo (Realtime): lo que mueve otra pantalla se desliza a su lugar aquí;
 *   - solo se ofrece lo abierto de cada doctor en la sucursal; fuera de horario, el personal agenda marcándolo;
 *   - todo en la hora de la sucursal, aunque la computadora esté en otra zona;
 *   - sin internet (1.7) se ve la agenda del día y no se edita: lo dice un aviso, y arrastrar, los huecos y las acciones
 *     de la ficha se apagan. Mientras hay internet, la del día se guarda en este aparato (sinRed/copia.ts);
 *   - un día cerrado (F2.1) lo dice con su motivo, y solo se ofrece lo abierto por fecha. Los horarios se vuelven a leer al
 *     volver a la pestaña, cuando el dueño cambia algo en «Clínica» y cuando la base contesta «fuera de horario»: así una
 *     recepción que tenía la agenda abierta ve el cierre sin recargar.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import {
  abiertosEn,
  bloquesDeLaFecha,
  choquesDe,
  cierreDe,
  conQueChoca,
  cuandoEs,
  diaIsoDe,
  enHorario,
  enLaSucursal,
  esViva,
  minutoLocal,
  tramoDelDia,
  ventanaDeDias,
  type EstadoCita,
  type Lado,
} from "@crm/dominio/agenda";
import { instanteLocal } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Donde, Sucursal } from "../sesion/donde";
import { almacenLocal } from "../sesion/recientes";
import { guardarCopia, type CopiaDelDia } from "../sinRed/copia";
import { useEnLinea } from "../sinRed/useEnLinea";
import { Aviso, type DatosAviso } from "../ui/Aviso";
import { useTelefono } from "../ui/pantalla";
import Dia, { ESTADO, type Previa, type Textos } from "./Dia";
import type { Lugar } from "./CambiarLugar";
import FichaCita from "./FichaCita";
import { FichaNueva } from "../perezosas";
import ListaDia from "./ListaDia";
import Mes from "./Mes";
import Semana from "./Semana";
import { cambiarEstado, citaPorId, confirmar, mover, type Respuesta } from "./datos";
import {
  carrilesDe,
  corto,
  diasDeLaSemana,
  diasDeLaVista,
  doctorCorto,
  hh,
  limitar,
  minutosEnElDia,
  paraReglas,
  paso,
  porHora,
  resumenDe,
  textoDelChoque,
  tituloDe,
  type Cita,
  type Vista,
} from "./logica";
import { useCatalogo, useCitas } from "./useAgenda";

/** La hora, al minuto (se revisa cada 15 s para no quedarse atrás al cambiar de minuto) */
function useAhora(): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return ahora;
}

interface Props {
  supabase: Cliente;
  donde: Donde;
  usuario: string;
  /** otra pantalla (Pacientes, Personal) la tapa: sus atajos se apagan */
  tapada: boolean;
  /** agendar a este paciente (desde su ficha): el hueco que se toque ya lo trae */
  agendarA: { id: string; nombre: string } | null;
  alTerminarDeAgendar: () => void;
  alElegirSucursal: (s: Sucursal) => void;
  alAbrirPaciente: (id: string) => void;
  /** sin internet desde que se abrió la app: la agenda guardada del día, solo para ver (1.7) */
  copia?: CopiaDelDia | null;
  /** sube cuando el dueño cambia algo en «Clínica» (F2.1): los horarios, los días cerrados y los precios se vuelven a leer */
  refresco?: number;
}

const VISTAS: [Vista, string][] = [
  ["dia", "Día"],
  ["semana", "Semana"],
  ["mes", "Mes"],
];

export default function Agenda({ supabase, donde, usuario, tapada, agendarA, alTerminarDeAgendar, alElegirSucursal, alAbrirPaciente, copia = null, refresco = 0 }: Props) {
  const telefono = useTelefono();
  const sucursal = donde.sucursal;
  const zona = sucursal.zona_horaria;
  const puesto = donde.opcion.puesto;
  const misSucursales = donde.opcion.sucursales;
  const puedeFuera = puesto !== "asistente";
  const ahora = useAhora();
  const hoy = enLaSucursal(ahora, zona).fecha;
  // sin internet no se edita nada: ni lo que se ve desde la copia guardada ni lo que ya estaba en pantalla
  const enLinea = useEnLinea();
  const soloLectura = !!copia || !enLinea;
  const ultimaEnLinea = useRef(Date.now());
  if (enLinea && !copia) ultimaEnLinea.current = Date.now();

  const [vista, setVista] = useState<Vista>("dia");
  const [fecha, setFecha] = useState(copia?.dia ?? hoy);
  const { catalogo, error: errorCatalogo, recargar: recargarCatalogo } = useCatalogo(supabase, donde.opcion.empresa_id, copia?.catalogo ?? null, refresco);

  // Al volver a la pestaña (o a la app, en el iPad), los horarios se vuelven a leer: el dueño pudo cerrar un día o cambiar un
  // precio desde otra pantalla (F2.1). No más de una vez cada 30 s
  useEffect(() => {
    if (copia) return;
    let ultima = Date.now();
    const alVolver = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < 30_000) return;
      ultima = Date.now();
      recargarCatalogo();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [copia, recargarCatalogo]);

  // Lo que se pide: el día y el mes, de la sucursal activa; la semana, de todas las suyas
  const sucursalesVista = useMemo(() => (vista === "semana" ? misSucursales.map((s) => s.id) : [sucursal.id]), [vista, misSucursales, sucursal.id]);
  const { desde: primerDia, dias } = diasDeLaVista(vista, fecha);
  const ventana = useMemo(() => {
    const v = ventanaDeDias(primerDia, dias, instanteLocal, zona);
    // la semana junta sucursales que podrían estar en otra zona: unas horas de más por si acaso
    return { desde: v.desde, hasta: new Date(v.hasta.getTime() + (vista === "semana" ? 12 * 3600_000 : 0)) };
  }, [primerDia, dias, zona, vista]);
  const { citas, nombres, error, canal, recargar, poner, nombre } = useCitas(supabase, sucursalesVista, ventana, copia);

  // La agenda de hoy, guardada en el aparato para verla sin internet (sinRed/copia.ts): cada vez que llega o cambia
  useEffect(() => {
    if (copia || !enLinea || vista !== "dia" || fecha !== hoy || !catalogo || !citas) return;
    const t = window.setTimeout(() => {
      guardarCopia(almacenLocal(), {
        version: 1,
        usuario,
        guardada: Date.now(),
        dia: hoy,
        donde,
        catalogo,
        citas: citas.filter((c) => c.sucursal === sucursal.id),
        nombres: [...nombres],
      });
    }, 800);
    return () => window.clearTimeout(t);
  }, [copia, enLinea, vista, fecha, hoy, catalogo, citas, nombres, usuario, donde, sucursal.id]);

  // El filtro por doctor: el doctor que entra ve, de entrada, lo suyo
  const miDoctor = catalogo?.doctores.find((d) => d.usuario_id === usuario)?.id ?? null;
  const [filtro, setFiltro] = useState<string | null>(null);
  useEffect(() => {
    if (puesto === "doctor" && miDoctor) setFiltro(miDoctor);
  }, [puesto, miDoctor]);

  const [ficha, setFicha] = useState<string | null>(null);
  const [hueco, setHueco] = useState<{ desde: number; sillon: string | null; doctor: string | null } | null>(null);
  const [moviendo, setMoviendo] = useState<{ id: string; desde: number; carril: number } | null>(null);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [pendientes, setPendientes] = useState<Set<string>>(() => new Set());
  const cerrarAviso = useMemo(() => () => setAviso(null), []);

  // ── Los nombres ──
  const doctorDe = (id: string) => catalogo?.doctores.find((d) => d.id === id)?.nombre ?? "Doctor";
  const sillonDe = (id: string | null) => (id ? (catalogo?.sillones.find((s) => s.id === id)?.nombre ?? "Sillón") : "Sin sillón");
  const servicioDe = (id: string | null) => (id ? (catalogo?.servicios.find((s) => s.id === id)?.nombre ?? null) : null);
  const sucursalDe = (id: string) => misSucursales.find((s) => s.id === id)?.nombre ?? "Sucursal";
  const textos: Textos = {
    paciente: (c) => nombres.get(c.paciente) ?? "Paciente",
    pacienteCorto: (c) => {
      const n = nombres.get(c.paciente);
      return n ? corto(n) : "Paciente";
    },
    servicio: (c) => servicioDe(c.servicio),
  };

  // ── El día ──
  const delDia = useMemo(
    () =>
      (citas ?? [])
        .filter((c) => c.sucursal === sucursal.id)
        .map((c) => ({ c, m: minutosEnElDia(c, fecha, zona) }))
        .filter(({ m }) => m.desde >= 0 && m.desde < 1440),
    [citas, sucursal.id, fecha, zona],
  );
  const minutos = useMemo(() => new Map(delDia.map(({ c, m }) => [c.id, m])), [delDia]);
  const vivas = delDia.filter(({ c }) => esViva(c.estado)).map(({ c }) => c);
  const apartadas = delDia.filter(({ c }) => !esViva(c.estado)).map(({ c }) => c);
  const bloques = catalogo ? bloquesDeLaFecha(catalogo.horarios, catalogo.porFecha, sucursal.id, fecha) : [];
  // Lo cerrado de ese día (F2.1): toda la sucursal, o los doctores que atienden ese día de la semana y no vienen
  const cierre = catalogo ? cierreDe(catalogo.porFecha, sucursal.id, fecha) : null;
  const noVienen =
    catalogo && !cierre
      ? [...new Set(catalogo.horarios.filter((h) => h.sucursal === sucursal.id && h.dia === diaIsoDe(fecha)).map((h) => h.doctor))]
          .filter((d) => !bloques.some((b) => b.doctor === d))
          .map((d) => ({ doctor: d, motivo: cierreDe(catalogo.porFecha, sucursal.id, fecha, d)?.motivo ?? null }))
      : [];
  const carriles = catalogo ? carrilesDe(catalogo.sillones, sucursal.id, vivas) : [];
  const tramo = tramoDelDia(bloques, vivas.map((c) => minutos.get(c.id)!));
  const choques = choquesDe(vivas.map(paraReglas));
  const cuando = cuandoEs(fecha, hoy);
  const minutoAhora = cuando === "hoy" ? minutoLocal(ahora, zona) : null;

  /** El instante de un minuto del día que se ve, en la hora de la sucursal */
  const instanteDe = (dia: string, min: number) =>
    instanteLocal(`${dia}T${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00`, zona);

  const marcar = (id: string, si: boolean) =>
    setPendientes((p) => {
      const n = new Set(p);
      if (si) n.add(id);
      else n.delete(id);
      return n;
    });

  /** El texto de un choque, con la otra cita si se ve (si no estaba en pantalla, se pide) */
  async function textoDeChoque(por: Lado, con: string | null, propia: Cita): Promise<string> {
    let otra = con ? (citas?.find((c) => c.id === con) ?? null) : null;
    let pacienteOtra = otra ? (nombres.get(otra.paciente) ?? null) : null;
    if (con && !otra) {
      const r = await citaPorId(supabase, con);
      otra = r?.cita ?? null;
      pacienteOtra = r?.paciente ?? null;
    }
    return textoDelChoque(
      por,
      otra && { hora: hh(minutoLocal(otra.inicio, zona)), paciente: pacienteOtra, doctor: doctorCorto(doctorDe(otra.doctor)), sillon: otra.sillon ? sillonDe(otra.sillon) : null },
      { doctor: doctorCorto(doctorDe(propia.doctor)), sillon: propia.sillon ? sillonDe(propia.sillon) : null, paciente: nombres.get(propia.paciente) ?? null },
    );
  }

  /**
   * Lo que contestó la base a un cambio de esta pantalla. «listo»: se queda, con su versión nueva, y el aviso ofrece
   * deshacerlo. «cambio»: otra pantalla la cambió un instante antes; se vuelve a leer. «choque» o «fuera de horario»:
   * regresa a donde estaba y el aviso dice por qué (el choque, en ámbar, se queda hasta que se cierre).
   */
  async function trasCambio(r: Respuesta, antes: Cita, despues: Cita, texto: string, deshacer: ((actual: Cita) => void) | null) {
    if (r.resultado === "listo") {
      const actual = { ...despues, version: r.version };
      poner(actual);
      setAviso({ texto, ...(deshacer && { deshacer: () => deshacer(actual) }) });
      return;
    }
    poner(antes);
    if (r.resultado === "cambio") {
      await recargar();
      setAviso({ texto: "Otra pantalla cambió esta cita un instante antes: ya ves cómo quedó. No se cambió nada más." });
    } else if (r.resultado === "fuera_de_horario") {
      recargarCatalogo(); // quizá el dueño acaba de cerrar ese día: la agenda lo dirá
      setAviso({ texto: `A esa hora ${doctorCorto(doctorDe(despues.doctor))} no atiende aquí. No se guardó.` });
    } else {
      setAviso({ texto: `${await textoDeChoque(r.por, r.con, despues)} No se guardó.`, choque: true });
    }
  }

  async function moverCita(c: Cita, desde: number, sillon: string | null, dia = fecha) {
    if (!catalogo) return;
    const inicio = instanteDe(dia, desde);
    const fin = new Date(inicio.getTime() + (c.fin.getTime() - c.inicio.getTime()));
    const estabaFuera = !enHorario(catalogo.horarios, c.doctor, c.sucursal, c.inicio, c.fin, zona, catalogo.porFecha);
    const quedaFuera = !enHorario(catalogo.horarios, c.doctor, c.sucursal, inicio, fin, zona, catalogo.porFecha);
    // arrastrar nunca saca una cita del horario; la que ya estaba fuera (agendada así) sí se mueve
    if (quedaFuera && (!estabaFuera || !puedeFuera)) {
      setAviso({ texto: `A las ${hh(desde)} ${doctorCorto(doctorDe(c.doctor))} no atiende aquí. La cita se quedó donde estaba.` });
      return;
    }
    const movida = { ...c, inicio, fin, sillon };
    poner(movida);
    marcar(c.id, true);
    try {
      const r = await mover(supabase, { id: c.id, version: c.version, doctor: c.doctor, sillon, inicio, fin, fueraDeHorario: quedaFuera });
      const original = minutosEnElDia(c, dia, zona).desde;
      await trasCambio(r, c, movida, `${textos.pacienteCorto(c)}: ${hh(desde)}, ${sillonDe(sillon)}.`, (actual) => void moverCita(actual, original, c.sillon, dia));
    } catch (e) {
      poner(c);
      setAviso({ texto: (e as Error).message });
    } finally {
      marcar(c.id, false);
    }
  }

  const DICHO: Record<EstadoCita, string> = {
    en_sillon: "pasó al sillón",
    atendida: "atendida",
    no_llego: "no llegó",
    cancelada: "cita cancelada",
    agendada: "de vuelta en la agenda",
  };

  /** Cambia el estado; al cancelar, con su motivo (F2.1). «Deshacer» la regresa a como estaba, con el motivo que tenía */
  async function cambiarA(c: Cita, estado: EstadoCita, motivo: string | null = null) {
    setFicha(null);
    const despues = { ...c, estado, motivo: estado === "cancelada" ? motivo : null };
    marcar(c.id, true);
    try {
      const r = await cambiarEstado(supabase, c, estado, motivo);
      const dicho = estado === "cancelada" && motivo ? `${DICHO.cancelada}: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}` : DICHO[estado];
      await trasCambio(r, c, despues, `${textos.pacienteCorto(c)}, ${hh(minutoLocal(c.inicio, zona))}: ${dicho}.`, (actual) => void cambiarA(actual, c.estado, c.motivo ?? null));
    } catch (e) {
      setAviso({ texto: (e as Error).message });
    } finally {
      marcar(c.id, false);
    }
  }

  /**
   * Lo que dijo el paciente por teléfono (F2.3): que va o que no puede. La base pone cuándo y por dónde (recepción o el
   * doctor) y no sube la versión, así que no le estorba a otra pantalla; llega en vivo a las demás. No tiene «Deshacer»:
   * se cambia con el otro botón.
   */
  async function anotarConfirmacion(c: Cita, respuesta: "confirmada" | "no_puede") {
    setFicha(null);
    marcar(c.id, true);
    try {
      const r = await confirmar(supabase, c, respuesta);
      if (r === "listo") {
        poner({ ...c, confirmacion: { respuesta, origen: puesto === "doctor" ? "doctor" : "recepcion", en: new Date() } });
        setAviso({ texto: `${textos.pacienteCorto(c)}, ${hh(minutoLocal(c.inicio, zona))}: ${respuesta === "confirmada" ? "confirmó por teléfono" : "avisó que no puede venir"}.` });
      } else if (r === "cambio") {
        await recargar();
        setAviso({ texto: "Otra pantalla cambió esta cita un instante antes: ya ves cómo quedó. No se anotó nada." });
      } else {
        setAviso({ texto: "Esa cita ya no se puede confirmar: ya empezó o se canceló. No se anotó nada." });
      }
    } catch (e) {
      setAviso({ texto: (e as Error).message });
    } finally {
      marcar(c.id, false);
    }
  }

  /**
   * Cambiarle el lugar a una cita desde su ficha (la holgura, CRM-H1): otra sucursal, otro doctor, otro sillón u otra
   * hora del mismo día. Si quedó, la ficha se cierra y el aviso ofrece deshacerlo; si no, devuelve por qué y el
   * formulario sigue abierto. A otra sucursal que no se ve aquí, la cita sale de esta agenda (aplicar).
   */
  async function cambiarLugar(c: Cita, l: Lugar): Promise<string | null> {
    const zonaDe = (s: string) => misSucursales.find((x) => x.id === s)?.zona_horaria ?? zona;
    marcar(c.id, true);
    try {
      const r = await mover(supabase, { id: c.id, version: c.version, doctor: l.doctor, sillon: l.sillon, inicio: l.inicio, fin: l.fin, fueraDeHorario: l.fuera, sucursal: l.sucursal });
      if (r.resultado === "listo") {
        const actual: Cita = { ...c, sucursal: l.sucursal, doctor: l.doctor, sillon: l.sillon, inicio: l.inicio, fin: l.fin, version: r.version };
        poner(actual);
        setFicha(null);
        const partes = [
          ...(l.sucursal !== c.sucursal ? [`a ${sucursalDe(l.sucursal)}`] : []),
          hh(minutoLocal(l.inicio, zonaDe(l.sucursal))),
          doctorCorto(doctorDe(l.doctor)),
          sillonDe(l.sillon),
        ];
        const original: Lugar = { sucursal: c.sucursal, doctor: c.doctor, sillon: c.sillon, inicio: c.inicio, fin: c.fin, fuera: true };
        setAviso({
          texto: `${textos.pacienteCorto(c)}: ${partes.join(", ")}.`,
          deshacer: () => void cambiarLugar(actual, original).then((problema) => problema && setAviso({ texto: problema })),
        });
        return null;
      }
      if (r.resultado === "cambio") {
        await recargar();
        return "Otra pantalla cambió esta cita un instante antes: ciérrala y vuelve a abrirla para ver cómo quedó. No se cambió nada.";
      }
      if (r.resultado === "fuera_de_horario") return `A esa hora ${doctorCorto(doctorDe(l.doctor))} no atiende en ${sucursalDe(l.sucursal)}. Si así lo acordaron, márcalo «Fuera de horario».`;
      return `${await textoDeChoque(r.por, r.con, { ...c, doctor: l.doctor, sillon: l.sillon })} No se guardó.`;
    } catch (e) {
      return (e as Error).message;
    } finally {
      marcar(c.id, false);
    }
  }

  // ── Un hueco: la cita nueva ──
  function abrirHueco(carril: number, desde: number) {
    if (soloLectura) return;
    const k = carriles[carril];
    const abiertos = abiertosEn(bloques, desde, desde + 15);
    if (abiertos.length === 0 && !puedeFuera) {
      setAviso({ texto: `A las ${hh(desde)} no atiende nadie en ${sucursal.nombre}.` });
      return;
    }
    setHueco({ desde, sillon: k?.id ?? null, doctor: filtro && abiertos.includes(filtro) ? filtro : (abiertos[0] ?? null) });
  }

  /** En el teléfono no hay carriles: la cita nueva empieza en el siguiente cuarto de hora (o al abrir) */
  function nuevaEnElTelefono() {
    const primero = bloques[0]?.abre ?? tramo.desde;
    const desde = minutoAhora !== null ? Math.max(primero, Math.ceil(minutoAhora / 15) * 15) : primero;
    abrirHueco(0, limitar(desde, tramo.desde, tramo.hasta - 15));
  }

  // ── La sombra al arrastrar (y la del teclado): dónde caería y con qué chocaría ──
  function prever(c: Cita, desde: number, carril: number): Previa {
    const sillon = carriles[carril]?.id ?? null;
    const inicio = instanteDe(fecha, desde);
    const fin = new Date(inicio.getTime() + (c.fin.getTime() - c.inicio.getTime()));
    const otra = conQueChoca({ ...paraReglas(c), inicio, fin, sillon }, vivas.map(paraReglas));
    const lugar = `${hh(desde)} · ${sillonDe(sillon)}`;
    if (otra) {
      const quien = nombres.get(otra.cita.paciente);
      return { texto: `${lugar} · choca con ${quien ? corto(quien) : "otra cita"}, ${hh(minutoLocal(otra.cita.inicio, zona))}`, choca: true, fuera: false };
    }
    const fuera =
      !!catalogo &&
      enHorario(catalogo.horarios, c.doctor, c.sucursal, c.inicio, c.fin, zona, catalogo.porFecha) &&
      !enHorario(catalogo.horarios, c.doctor, c.sucursal, inicio, fin, zona, catalogo.porFecha);
    return { texto: fuera ? `${lugar} · fuera del horario de ${doctorCorto(doctorDe(c.doctor))}` : lugar, choca: false, fuera };
  }

  // ── Teclado: D, S y M cambian de vista; Esc cierra lo de más arriba; mover con las flechas ──
  const estado = useRef({ moviendo, ficha, hueco, agendarA, tapada });
  estado.current = { moviendo, ficha, hueco, agendarA, tapada };
  const acciones = useRef({ moverCita, vivas, carriles, tramo, minutos, alTerminarDeAgendar });
  acciones.current = { moverCita, vivas, carriles, tramo, minutos, alTerminarDeAgendar };
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const s = estado.current;
      if (s.tapada) return;
      const en = e.target as HTMLElement | null;
      const escribiendo = !!en?.closest("input, textarea, select, [contenteditable]");
      if (s.moviendo) {
        const a = acciones.current;
        const c = a.vivas.find((x) => x.id === s.moviendo!.id);
        const m = c && a.minutos.get(c.id);
        const pasos: Record<string, [number, number]> = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (c && m && pasos[e.key]) {
          e.preventDefault();
          const [dm, dc] = pasos[e.key]!;
          setMoviendo({ ...s.moviendo, desde: limitar(s.moviendo.desde + dm, a.tramo.desde, a.tramo.hasta - (m.hasta - m.desde)), carril: limitar(s.moviendo.carril + dc, 0, a.carriles.length - 1) });
          return;
        }
        if (e.key === "Enter" && c) {
          e.preventDefault();
          const mv = s.moviendo;
          setMoviendo(null);
          if (mv.desde !== m?.desde || a.carriles[mv.carril]?.id !== c.sillon) void a.moverCita(c, mv.desde, a.carriles[mv.carril]?.id ?? null);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setMoviendo(null);
          return;
        }
      }
      if (e.key === "Escape") {
        if (s.hueco) setHueco(null);
        else if (s.ficha) setFicha(null);
        else if (s.agendarA) acciones.current.alTerminarDeAgendar();
        return;
      }
      if (escribiendo || e.metaKey || e.ctrlKey || e.altKey || s.ficha || s.hueco) return;
      const atajo = ({ d: "dia", s: "semana", m: "mes" } as const)[e.key.toLowerCase() as "d" | "s" | "m"];
      if (atajo) {
        e.preventDefault();
        setVista(atajo);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  // En el modo «agendando a», el Día de hoy
  useEffect(() => {
    if (agendarA) setVista("dia");
  }, [agendarA]);

  const abierta = ficha ? (citas?.find((c) => c.id === ficha) ?? null) : null;
  const resumen = resumenDe(delDia.map(({ c }) => c));
  const esHoy = fecha === hoy;
  const varias = misSucursales.length > 1;
  const dondeMoviendo = moviendo && vivas.find((c) => c.id === moviendo.id);

  return (
    <section className="agenda-pagina" aria-label="Agenda" data-vista={vista} data-telefono={telefono || undefined}>
      <div className="agenda-cabeza">
        <div>
          <h1 className="agenda-titulo">Agenda</h1>
          {varias && vista !== "semana" && !copia ? (
            <div className="agenda-unidades" role="tablist" aria-label="Sucursal">
              {misSucursales.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={s.id === sucursal.id}
                  className="agenda-unidad"
                  onClick={() => s.id !== sucursal.id && alElegirSucursal(s)}
                >
                  {s.nombre}
                </button>
              ))}
            </div>
          ) : (
            <p className="agenda-que">{vista === "semana" ? "Tus doctores y dónde está cada uno" : sucursal.nombre}</p>
          )}
        </div>
        {copia ? (
          <p className="agenda-fecha">{tituloDe("dia", fecha, hoy)}</p>
        ) : (
        <div className="agenda-controles">
          <div className="agenda-vistas" role="tablist" aria-label="Vista de la agenda">
            {VISTAS.map(([id, nombreVista]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={vista === id}
                className="agenda-vista"
                aria-keyshortcuts={id[0]!.toUpperCase()}
                title={`${nombreVista} (tecla ${id[0]!.toUpperCase()})`}
                onClick={() => setVista(id)}
              >
                {nombreVista}
              </button>
            ))}
          </div>
          <div className="agenda-navega">
            <button type="button" className="agenda-flecha" aria-label="Anterior" onClick={() => setFecha((f) => paso(vista, f, -1))}>
              ‹
            </button>
            <p className="agenda-fecha" aria-live="polite">
              {tituloDe(vista, fecha, hoy)}
            </p>
            <button type="button" className="agenda-flecha" aria-label="Siguiente" onClick={() => setFecha((f) => paso(vista, f, 1))}>
              ›
            </button>
            <button type="button" className="agenda-hoy" data-hoy-activo={esHoy || undefined} onClick={() => setFecha(hoy)}>
              Hoy
            </button>
          </div>
        </div>
        )}
      </div>

      {soloLectura && (
        <p className="agenda-sin-red" role="status">
          <strong>Sin internet.</strong>{" "}
          {copia
            ? `Ves la agenda de hoy guardada en este aparato a las ${hh(minutoLocal(new Date(copia.guardada), zona))}.`
            : `Ves la agenda como estaba a las ${hh(minutoLocal(new Date(ultimaEnLinea.current), zona))}.`}{" "}
          No se puede cambiar nada hasta que vuelva la conexión.
        </p>
      )}

      {agendarA && (
        <p className="agenda-agendando" role="status">
          <span>
            Agendando a <strong>{agendarA.nombre}</strong>: toca un hueco del día. Esc para salir.
          </span>
          <button type="button" className="agenda-accion" data-secundaria onClick={alTerminarDeAgendar}>
            Ya no
          </button>
        </p>
      )}

      {(error || errorCatalogo) && (
        <p className="campo-error" role="alert">
          {error ?? errorCatalogo}
        </p>
      )}

      {!catalogo || citas === null ? (
        <div className="agenda-vacia" aria-busy="true">
          Cargando la agenda…
        </div>
      ) : vista === "dia" ? (
        <div className="agenda-dia" aria-busy={false}>
          <div className="agenda-resumen">
            <p className="agenda-cifra">
              <span className="agenda-cifra-valor">{resumen.citas}</span>
              <span className="agenda-cifra-etiqueta">{esHoy ? (resumen.citas === 1 ? "cita hoy" : "citas hoy") : resumen.citas === 1 ? "cita" : "citas"}</span>
            </p>
            <p className="agenda-cifra">
              <span className="agenda-cifra-valor">{resumen.atendidas}</span>
              <span className="agenda-cifra-etiqueta">{resumen.atendidas === 1 ? "atendida" : "atendidas"}</span>
            </p>
            <p className="agenda-cifra">
              <span className="agenda-cifra-valor">{resumen.porAtender}</span>
              <span className="agenda-cifra-etiqueta">por atender</span>
            </p>
            <EnVivo canal={canal} />
            {cierre && (bloques.length > 0 || vivas.length > 0) && (
              <p className="agenda-dia-cerrado" role="status">
                <strong>{sucursal.nombre} cierra este día</strong>
                {cierre.motivo ? `: ${cierre.motivo}` : ""}.{bloques.length > 0 ? " Solo se atiende en las horas que se abrieron para ese día." : ""}
              </p>
            )}
            {noVienen.length > 0 && (
              <p className="agenda-no-vienen">
                {noVienen.length > 1 ? "No vienen" : "No viene"}:{" "}
                {noVienen.map((n) => `${doctorCorto(doctorDe(n.doctor))}${n.motivo ? ` (${n.motivo})` : ""}`).join(", ")}
              </p>
            )}
            {bloques.length > 0 && (
              <div className="agenda-doctores" role="group" aria-label="Resaltar a un doctor">
                {[...new Set(bloques.map((b) => b.doctor))].map((d) => {
                  const suyos = bloques.filter((b) => b.doctor === d);
                  return (
                    <button
                      key={d}
                      type="button"
                      className="agenda-doctor"
                      aria-pressed={filtro === d}
                      onClick={() => setFiltro(filtro === d ? null : d)}
                      title={`Resaltar a ${doctorDe(d)}`}
                    >
                      {doctorCorto(doctorDe(d))} · {suyos.map((b) => `${hh(b.abre)}–${hh(b.cierra)}`).join(", ")}
                    </button>
                  );
                })}
              </div>
            )}
            {telefono && !soloLectura && (
              <button type="button" className="agenda-accion agenda-nueva-boton" onClick={nuevaEnElTelefono}>
                Nueva cita
              </button>
            )}
          </div>
          {bloques.length === 0 && vivas.length === 0 ? (
            <div className="agenda-vacia">
              {cierre ? `${sucursal.nombre} está cerrada este día${cierre.motivo ? `: ${cierre.motivo}` : ""}.` : `Este día no atiende nadie en ${sucursal.nombre}.`}
            </div>
          ) : telefono ? (
            <ListaDia
              grupos={porHora(delDia.map(({ c }) => c), fecha, zona)}
              minutos={minutos}
              horaAhora={minutoAhora !== null ? Math.floor(minutoAhora / 60) : null}
              textos={textos}
              doctor={(c) => doctorCorto(doctorDe(c.doctor))}
              sillon={(c) => sillonDe(c.sillon)}
              choques={choques}
              alAbrir={(c) => setFicha(c.id)}
            />
          ) : (
            <Dia
              carriles={carriles}
              citas={vivas}
              minutos={minutos}
              bloques={bloques}
              tramo={tramo}
              ahora={minutoAhora}
              pasado={cuando === "pasado"}
              filtro={filtro}
              textos={textos}
              choques={choques}
              abierta={ficha}
              pendientes={pendientes}
              moviendo={moviendo}
              prever={prever}
              alAbrir={(c) => setFicha(c.id)}
              alMover={(c, desde, carril) => void moverCita(c, desde, carriles[carril]?.id ?? null)}
              alHueco={abrirHueco}
              soloLectura={soloLectura}
            />
          )}
          {!telefono && apartadas.length > 0 && (
            <details className="agenda-apartadas">
              <summary>
                {apartadas.length} {apartadas.length === 1 ? "cita ya no ocupa su hueco" : "citas ya no ocupan su hueco"} (canceladas o que no llegaron)
              </summary>
              <ul>
                {apartadas.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="boton-texto" data-cita={c.id} onClick={() => setFicha(c.id)}>
                      {hh(minutos.get(c.id)!.desde)} · {textos.paciente(c)} · {ESTADO[c.estado]}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ) : vista === "semana" ? (
        <Semana
          dias={diasDeLaSemana(fecha)}
          hoy={hoy}
          zona={zona}
          doctores={catalogo.doctores}
          horarios={catalogo.horarios}
          porFecha={catalogo.porFecha}
          sucursales={misSucursales}
          citas={citas}
          telefono={telefono}
          todas={puesto === "dueno"}
          alElegir={(dia, s) => {
            setFecha(dia);
            setVista("dia");
            const otra = misSucursales.find((x) => x.id === s);
            if (otra && otra.id !== sucursal.id) alElegirSucursal(otra);
          }}
        />
      ) : (
        <Mes
          fecha={fecha}
          hoy={hoy}
          zona={zona}
          sucursal={sucursal.id}
          sillones={catalogo.sillones.filter((s) => s.sucursal_id === sucursal.id && s.activo)}
          horarios={catalogo.horarios}
          porFecha={catalogo.porFecha}
          citas={citas}
          alElegir={(dia) => {
            setFecha(dia);
            setVista("dia");
          }}
        />
      )}

      {dondeMoviendo && moviendo && (
        <p className="agenda-instruccion" role="status">
          {prever(dondeMoviendo, moviendo.desde, moviendo.carril).texto} — ← → cada 15 min · ↑ ↓ de sillón · Enter para dejarla · Esc para cancelar
        </p>
      )}

      <AnimatePresence>
        {abierta && catalogo && (
          <FichaCita
            key={abierta.id}
            c={abierta}
            hora={hh(minutoLocal(abierta.inicio, zona))}
            dura={Math.round((abierta.fin.getTime() - abierta.inicio.getTime()) / 60_000)}
            textos={{
              paciente: textos.paciente(abierta),
              servicio: servicioDe(abierta.servicio),
              doctor: doctorDe(abierta.doctor),
              sillon: sillonDe(abierta.sillon),
              sucursal: sucursalDe(abierta.sucursal),
            }}
            cuando={cuandoEs(enLaSucursal(abierta.inicio, zona).fecha, hoy)}
            choque={choques.has(abierta.id)}
            ocupada={pendientes.has(abierta.id)}
            puedeMover={!telefono && vista === "dia"}
            puedeVerPaciente={puesto !== "asistente"}
            soloLectura={soloLectura}
            alCerrar={() => setFicha(null)}
            alEstado={(e, motivo) => void cambiarA(abierta, e, motivo ?? null)}
            zona={zona}
            {...(puesto !== "asistente" && !soloLectura && { alConfirmar: (r: "confirmada" | "no_puede") => void anotarConfirmacion(abierta, r) })}
            alMover={() => {
              const k = carriles.findIndex((x) => x.id === abierta.sillon);
              setMoviendo({ id: abierta.id, desde: minutos.get(abierta.id)?.desde ?? 0, carril: Math.max(0, k) });
              setFicha(null);
              requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-cita="${abierta.id}"]`)?.focus());
            }}
            alAbrirPaciente={() => {
              setFicha(null);
              alAbrirPaciente(abierta.paciente);
            }}
            {...(puesto !== "asistente" && !soloLectura && { cambiar: { sucursales: misSucursales, catalogo, puedeFuera, alGuardar: (l: Lugar) => cambiarLugar(abierta, l) } })}
          />
        )}
        {hueco && catalogo && (
          <FichaNueva
            key="nueva"
            supabase={supabase}
            empresa={donde.opcion.empresa_id}
            aviso={donde.opcion.aviso}
            zona={zona}
            fecha={fecha}
            hoy={hoy}
            sucursal={sucursal}
            catalogo={catalogo}
            bloques={bloques}
            cierre={cierre}
            citas={vivas}
            tramo={tramo}
            inicial={hueco}
            alFueraDeHorario={recargarCatalogo}
            paciente={agendarA}
            puedeFuera={puedeFuera}
            nombreDe={(id) => nombres.get(id) ?? null}
            alCerrar={() => setHueco(null)}
            alListo={({ cita, version, paciente, datos }) => {
              setHueco(null);
              nombre(paciente.id, paciente.nombre);
              const nueva: Cita = { id: cita, version, origen: puesto === "doctor" ? "doctor" : "recepcion", ...datos };
              poner(nueva);
              if (agendarA) alTerminarDeAgendar();
              setAviso({
                texto: `Cita nueva: ${corto(paciente.nombre)}, ${hh(minutoLocal(datos.inicio, zona))} · ${sillonDe(datos.sillon)}.`,
                deshacer: () => void cambiarA(nueva, "cancelada"),
              });
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{aviso && <Aviso key={aviso.texto} aviso={aviso} alCerrar={cerrarAviso} />}</AnimatePresence>
    </section>
  );
}

/** «En vivo»: el punto lima mientras llegan los cambios de las otras pantallas; si se cae, lo dice */
function EnVivo({ canal }: { canal: "conectando" | "en_vivo" | "sin_conexion" }) {
  return (
    <p className="agenda-en-vivo" data-canal={canal} role="status">
      <span className="inicio-punto" aria-hidden="true" />
      {canal === "en_vivo" ? "En vivo" : canal === "conectando" ? "Conectando…" : "Sin conexión: reintentando"}
    </p>
  );
}

