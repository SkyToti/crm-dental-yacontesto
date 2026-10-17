/**
 * Lo que la cuenta de un paciente y la caja le piden a la base (F2.4; docs/decisiones/0017). Leer es con el token de quien
 * entró y sus reglas por fila (D6: dueño, doctor y recepción ven el dinero de su empresa; la caja, el dueño y recepción de
 * sus sucursales). Escribir es solo por las funciones (guardar, aceptar y cancelar un presupuesto; cobrar, cancelar un
 * cobro y cerrar el corte), que revisan el puesto. Los montos viajan a la base como texto («1234.50») y vuelven en
 * centavos: aquí no se suma dinero con números de JavaScript, salvo lo que se muestra mientras se arma un presupuesto.
 */
import type { Database } from "@crm/db/tipos";
import { centavosDeLaBase, type Metodo } from "@crm/dominio/dinero";
import type { Cliente } from "../supabase";

type Funciones = Database["public"]["Functions"];
export type EstadoPresupuesto = Database["public"]["Enums"]["estado_presupuesto"];

/** Un error de la base dicho para la pantalla, con su código (40001 = alguien más lo cambió) */
export class ErrorDelDinero extends Error {
  constructor(
    mensaje: string,
    readonly codigo: string | null,
  ) {
    super(mensaje);
  }
}

function errorDe(e: { code?: string; message: string } | null, que: string): ErrorDelDinero {
  switch (e?.code) {
    case "42501":
      return new ErrorDelDinero("Tu puesto no puede hacer eso con el dinero.", e.code);
    case "40001":
      return new ErrorDelDinero("Alguien más cambió este presupuesto mientras lo veías. Se volvió a cargar: revísalo.", e.code);
    case "22023":
    case "55000":
    case "P0001":
      // los mensajes de la base del dinero están escritos para leerse («ese cobro ya está cancelado»)
      return new ErrorDelDinero(`${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`, e.code);
    case "23514":
      return new ErrorDelDinero("Algo no cabe o no es válido. Revisa los campos e intenta de nuevo.", e.code);
    default:
      return new ErrorDelDinero(`No pude ${que}. Revisa tu conexión e intenta de nuevo.`, e?.code ?? null);
  }
}

// ── La cuenta de un paciente ─────────────────────────────────────────────────────────────────────────

export interface Partida {
  id: string;
  orden: number;
  servicio_id: string;
  servicio: string;
  pieza: number | null;
  /** en centavos */
  precio: number;
  descuento: number;
}

export interface FirmaDePresupuesto {
  quien: "paciente" | "representante";
  nombre: string;
  parentesco: string | null;
  huella: string;
  firmada_en: string;
}

export interface Presupuesto {
  id: string;
  sucursal_id: string;
  doctor_id: string | null;
  estado: EstadoPresupuesto;
  version: number;
  nota: string | null;
  creado_en: string;
  aceptado_en: string | null;
  cancelado_en: string | null;
  motivo_cancelacion: string | null;
  partidas: Partida[];
  firma: FirmaDePresupuesto | null;
  /** lo que suma la base, en centavos: subtotal, descuento, total y lo abonado a él (vigente) */
  subtotal: number;
  descuento: number;
  total: number;
  pagado: number;
}

export interface Cobro {
  id: string;
  sucursal_id: string;
  corte_id: string;
  folio: number;
  paciente_id: string;
  /** el nombre del paciente, cuando se pidió (la caja) */
  paciente: string | null;
  presupuesto_id: string | null;
  /** en centavos */
  monto: number;
  metodo: Metodo;
  referencia: string | null;
  recibio: string;
  recibido_en: string;
  cancelado_en: string | null;
  cancelo: string | null;
  motivo_cancelacion: string | null;
}

/** Lo aceptado, lo pagado y el saldo, en centavos; el saldo negativo es saldo a favor */
export interface Saldo {
  aceptado: number;
  pagado: number;
  saldo: number;
}

export interface Cuenta {
  presupuestos: Presupuesto[];
  cobros: Cobro[];
  saldo: Saldo;
}

const COLUMNAS_COBRO =
  "id, sucursal_id, corte_id, folio, paciente_id, presupuesto_id, monto, metodo, referencia, recibio, recibido_en, cancelado_en, cancelo, motivo_cancelacion";

type FilaCobro = {
  id: string;
  sucursal_id: string;
  corte_id: string;
  folio: number;
  paciente_id: string;
  presupuesto_id: string | null;
  monto: number;
  metodo: Metodo;
  referencia: string | null;
  recibio: string;
  recibido_en: string;
  cancelado_en: string | null;
  cancelo: string | null;
  motivo_cancelacion: string | null;
  pacientes?: { nombre: string } | null;
};
const cobroDe = (f: FilaCobro): Cobro => ({ ...f, monto: centavosDeLaBase(f.monto), paciente: f.pacientes?.nombre ?? null });

export async function saldoDe(supabase: Cliente, paciente: string): Promise<Saldo> {
  const { data, error } = await supabase.rpc("saldo_del_paciente", { p_paciente: paciente });
  if (error || !data?.[0]) throw errorDe(error, "leer el saldo");
  const s = data[0];
  return { aceptado: centavosDeLaBase(s.aceptado), pagado: centavosDeLaBase(s.pagado), saldo: centavosDeLaBase(s.saldo) };
}

/** Todo lo de dinero de un paciente: sus presupuestos (con sus partidas, su firma y sus totales), sus cobros y su saldo */
export async function leerCuenta(supabase: Cliente, paciente: string): Promise<Cuenta> {
  const [presupuestos, totales, firmas, cobros, saldo] = await Promise.all([
    supabase
      .from("presupuestos")
      .select("id, sucursal_id, doctor_id, estado, version, nota, creado_en, aceptado_en, cancelado_en, motivo_cancelacion, partidas(id, orden, servicio_id, servicio, pieza, precio, descuento)")
      .eq("paciente_id", paciente)
      .order("creado_en", { ascending: false }),
    supabase.rpc("totales_de_presupuestos", { p_paciente: paciente }),
    // la firma, sin su imagen (la imagen baja al abrir el presupuesto)
    supabase.from("presupuesto_firmas").select("presupuesto_id, quien, nombre, parentesco, huella, firmada_en").eq("paciente_id", paciente),
    supabase.from("pagos").select(COLUMNAS_COBRO).eq("paciente_id", paciente).order("recibido_en", { ascending: false }),
    saldoDe(supabase, paciente),
  ]);
  const error = presupuestos.error ?? totales.error ?? firmas.error ?? cobros.error;
  if (error) throw errorDe(error, "leer la cuenta");
  const totalDe = new Map((totales.data ?? []).map((t) => [t.presupuesto_id, t]));
  const firmaDe = new Map((firmas.data ?? []).map((f) => [f.presupuesto_id, f]));
  return {
    presupuestos: (presupuestos.data ?? []).map((p) => {
      const t = totalDe.get(p.id);
      const f = firmaDe.get(p.id);
      return {
        ...p,
        partidas: [...p.partidas]
          .sort((a, b) => a.orden - b.orden)
          .map((x) => ({ ...x, precio: centavosDeLaBase(x.precio), descuento: centavosDeLaBase(x.descuento) })),
        firma: f ? { quien: f.quien as FirmaDePresupuesto["quien"], nombre: f.nombre, parentesco: f.parentesco, huella: f.huella ?? "", firmada_en: f.firmada_en } : null,
        subtotal: centavosDeLaBase(t?.subtotal),
        descuento: centavosDeLaBase(t?.descuento),
        total: centavosDeLaBase(t?.total),
        pagado: centavosDeLaBase(t?.pagado),
      };
    }),
    cobros: ((cobros.data ?? []) as FilaCobro[]).map(cobroDe),
    saldo,
  };
}

/** La imagen de la firma de un presupuesto, como data: URL (PostgREST manda el bytea en hexadecimal) */
export async function imagenDeLaFirma(supabase: Cliente, presupuesto: string): Promise<string | null> {
  const { data, error } = await supabase.from("presupuesto_firmas").select("png").eq("presupuesto_id", presupuesto).maybeSingle();
  if (error) throw errorDe(error, "abrir la firma");
  const hex = typeof data?.png === "string" ? data.png.replace(/^\\x/, "") : "";
  if (!hex) return null;
  let binario = "";
  for (let i = 0; i < hex.length; i += 2) binario += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return `data:image/png;base64,${btoa(binario)}`;
}

/** El catálogo de la clínica (los activos), con su precio en centavos: de él salen las partidas */
export async function catalogoDe(supabase: Cliente, empresa: string): Promise<{ id: string; nombre: string; precio: number }[]> {
  const { data, error } = await supabase.from("servicios").select("id, nombre, precio").eq("empresa_id", empresa).eq("activo", true).order("nombre");
  if (error) throw errorDe(error, "leer los servicios");
  return (data ?? []).map((s) => ({ ...s, precio: centavosDeLaBase(s.precio) }));
}

/** Los nombres de los doctores de la empresa (los ve cualquiera de ella) */
export async function doctoresDe(supabase: Cliente, empresa: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.from("doctores").select("id, nombre").eq("empresa_id", empresa);
  if (error) throw errorDe(error, "leer los doctores");
  return new Map((data ?? []).map((d) => [d.id, d.nombre]));
}

// ── Escribir: solo por las funciones ─────────────────────────────────────────────────────────────────

export interface PartidaParaGuardar {
  servicio: string;
  pieza: number | null;
  /** como texto de la base: «150.00» */
  descuento: string;
}

/** Arma un presupuesto nuevo (sin id) o vuelve a armar uno propuesto con la versión que se vio */
export async function guardarPresupuesto(
  supabase: Cliente,
  p: { id: string | null; paciente: string; sucursal: string; partidas: PartidaParaGuardar[]; nota: string | null; version: number | null },
): Promise<{ id: string; version: number }> {
  const args: Funciones["guardar_presupuesto"]["Args"] = {
    p_presupuesto: p.id as string,
    p_paciente: p.paciente,
    p_sucursal: p.sucursal,
    p_partidas: p.partidas.map((x) => ({ servicio: x.servicio, pieza: x.pieza, descuento: x.descuento })),
    ...(p.nota && { p_nota: p.nota }),
    ...(p.version !== null && { p_version: p.version }),
  };
  const { data, error } = await supabase.rpc("guardar_presupuesto", args);
  if (error || !data?.[0]) throw errorDe(error, "guardar el presupuesto");
  return { id: data[0].presupuesto_id, version: data[0].version };
}

/** El paciente (o su representante) lo acepta, con la versión que vio y su firma (el PNG, en base64) */
export async function aceptarPresupuesto(
  supabase: Cliente,
  id: string,
  version: number,
  firma: { quien: "paciente" | "representante"; nombre: string; parentesco: string | null; png: string },
): Promise<void> {
  const { error } = await supabase.rpc("aceptar_presupuesto", { p_presupuesto: id, p_version: version, p_firma: firma });
  if (error) throw errorDe(error, "guardar la aceptación");
}

export async function cancelarPresupuesto(supabase: Cliente, id: string, motivo: string | null): Promise<void> {
  const { error } = await supabase.rpc("cancelar_presupuesto", { p_presupuesto: id, ...(motivo && { p_motivo: motivo }) });
  if (error) throw errorDe(error, "cancelar el presupuesto");
}

export async function registrarPago(
  supabase: Cliente,
  c: { paciente: string; sucursal: string; monto: string; metodo: Metodo; referencia: string | null; presupuesto: string | null },
): Promise<{ id: string; folio: number }> {
  const { data, error } = await supabase.rpc("registrar_pago", {
    p_paciente: c.paciente,
    p_sucursal: c.sucursal,
    p_monto: c.monto,
    p_metodo: c.metodo,
    ...(c.referencia && { p_referencia: c.referencia }),
    ...(c.presupuesto && { p_presupuesto: c.presupuesto }),
  });
  if (error || !data?.[0]) throw errorDe(error, "registrar el cobro");
  return { id: data[0].pago_id, folio: data[0].folio };
}

export async function cancelarPago(supabase: Cliente, id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc("cancelar_pago", { p_pago: id, p_motivo: motivo });
  if (error) throw errorDe(error, "cancelar el cobro");
}

// ── La caja de una sucursal ──────────────────────────────────────────────────────────────────────────

export interface Totales {
  efectivo: number;
  tarjeta: number;
  transferencia: number;
  cobros: number;
  cancelados: number;
}

export interface CorteCerrado extends Totales {
  id: string;
  abierto_en: string;
  cerrado_en: string;
  cerro: string | null;
  efectivo_contado: number;
  diferencia: number;
  nota: string | null;
}

export interface Caja {
  /** el corte abierto, con sus cobros y sus totales en vivo; null si todavía no hay cobros desde el último cierre */
  abierto: { id: string; abierto_en: string; totales: Totales; cobros: Cobro[] } | null;
  /** los últimos cerrados, el más reciente primero */
  anteriores: CorteCerrado[];
}

const totalesDe = (t: { efectivo: number; tarjeta: number; transferencia: number; cobros: number; cancelados: number }): Totales => ({
  efectivo: centavosDeLaBase(t.efectivo),
  tarjeta: centavosDeLaBase(t.tarjeta),
  transferencia: centavosDeLaBase(t.transferencia),
  cobros: t.cobros,
  cancelados: t.cancelados,
});

export async function leerCaja(supabase: Cliente, sucursal: string, cuantos = 10): Promise<Caja> {
  const { data: cortes, error } = await supabase
    .from("cortes")
    .select("id, abierto_en, cerrado_en, cerro, efectivo, tarjeta, transferencia, cobros, cancelados, efectivo_contado, diferencia, nota")
    .eq("sucursal_id", sucursal)
    .order("abierto_en", { ascending: false })
    .limit(cuantos + 1);
  if (error) throw errorDe(error, "abrir la caja");
  const abierto = (cortes ?? []).find((c) => !c.cerrado_en) ?? null;
  let deAbierto: Caja["abierto"] = null;
  if (abierto) {
    const [cobros, totales] = await Promise.all([
      supabase.from("pagos").select(`${COLUMNAS_COBRO}, pacientes(nombre)`).eq("corte_id", abierto.id).order("folio"),
      supabase.rpc("totales_del_corte", { p_corte: abierto.id }),
    ]);
    const e = cobros.error ?? totales.error;
    if (e || !totales.data?.[0]) throw errorDe(e, "leer los cobros del corte");
    deAbierto = { id: abierto.id, abierto_en: abierto.abierto_en, totales: totalesDe(totales.data[0]), cobros: ((cobros.data ?? []) as FilaCobro[]).map(cobroDe) };
  }
  return {
    abierto: deAbierto,
    anteriores: (cortes ?? [])
      .filter((c) => c.cerrado_en)
      .slice(0, cuantos)
      .map((c) => ({
        id: c.id,
        abierto_en: c.abierto_en,
        cerrado_en: c.cerrado_en!,
        cerro: c.cerro,
        nota: c.nota,
        ...totalesDe({ efectivo: c.efectivo ?? 0, tarjeta: c.tarjeta ?? 0, transferencia: c.transferencia ?? 0, cobros: c.cobros ?? 0, cancelados: c.cancelados ?? 0 }),
        efectivo_contado: centavosDeLaBase(c.efectivo_contado),
        diferencia: centavosDeLaBase(c.diferencia),
      })),
  };
}

/** Cierra el corte abierto de la sucursal con lo contado en efectivo (texto de la base) y una nota */
export async function cerrarCorte(supabase: Cliente, sucursal: string, contado: string, nota: string | null): Promise<CorteCerrado> {
  const { data, error } = await supabase.rpc("cerrar_corte", { p_sucursal: sucursal, p_efectivo_contado: contado, ...(nota && { p_nota: nota }) });
  if (error || !data?.[0]) throw errorDe(error, "cerrar el corte");
  const c = data[0];
  return {
    id: c.corte_id,
    abierto_en: "",
    cerrado_en: c.cerrado_en,
    cerro: null,
    nota,
    ...totalesDe(c),
    efectivo_contado: centavosDeLaBase(c.efectivo_contado),
    diferencia: centavosDeLaBase(c.diferencia),
  };
}
