/**
 * La bitácora en palabras (subfase 1.7): cada renglón de public.bitacora (lo escribe un disparador en cada tabla, con
 * quién lo hizo; 1.1) se dice como lo diría alguien de la clínica: «Pasó al sillón a Ana López (cita de las 10:00)».
 * Lo del expediente se anota sin su contenido (solo qué fila y qué campos), y aquí tampoco se enseña: quién y cuándo.
 * Lo que el sistema dio de alta de golpe (la semilla, una importación) va en un renglón.
 *
 * Todo es sin React y sin la base: lo prueba bitacora.test.ts.
 */
import type { Database, Json } from "@crm/db/tipos";
import { centavosDeLaBase, pesos as pesosExactos } from "@crm/dominio/dinero";
import { instanteLocal } from "@crm/dominio/tiempo";
import { doctorCorto, pesos } from "../agenda/logica";
import { NOMBRE_DEL_PUESTO, type Puesto } from "../clinica/datos";

export type FilaBitacora = Database["public"]["Tables"]["bitacora"]["Row"];

/** Lo que la pantalla sabe para nombrar las cosas, en vez de enseñar ids */
export interface Nombres {
  zona: string;
  personas: Map<string, { nombre: string | null; puesto: Puesto }>;
  pacientes: Map<string, string>;
  doctores: Map<string, string>;
  sillones: Map<string, string>;
  sucursales: Map<string, string>;
  servicios: Map<string, string>;
  /** de quién es cada fila del expediente (id de la fila → paciente), si la base lo dice; si no, no se nombra */
  pacienteDeLoClinico?: Map<string, string>;
}

export type Tema = "agenda" | "pacientes" | "expediente" | "dinero" | "equipo";
export const TEMAS: { tema: Tema; nombre: string; tablas: string[] }[] = [
  { tema: "agenda", nombre: "Agenda", tablas: ["public.citas"] },
  { tema: "pacientes", nombre: "Pacientes", tablas: ["public.pacientes"] },
  { tema: "expediente", nombre: "Expediente", tablas: ["clinico.notas", "clinico.historia_clinica", "clinico.odontograma", "clinico.consentimientos", "clinico.firmas"] },
  // F2.4: los presupuestos, sus partidas y su firma, los cobros y los cortes de la caja
  { tema: "dinero", nombre: "Dinero", tablas: ["public.presupuestos", "public.partidas", "public.presupuesto_firmas", "public.pagos", "public.cortes"] },
  {
    tema: "equipo",
    nombre: "Equipo y clínica",
    tablas: [
      "public.empresas",
      "public.sucursales",
      "public.miembros",
      "public.miembro_sucursales",
      "public.doctores",
      "public.servicios",
      "public.sillones",
      "public.horarios_doctor",
      "public.dias_cerrados",
      "public.dias_abiertos",
      "public.llaves_asistente",
      "public.restablecimientos",
    ],
  },
];

// ── Leer lo que trae cada renglón ────────────────────────────────────────────────────────────────────

type Datos = Record<string, Json | undefined>;
const datos = (j: Json | null): Datos => (j && typeof j === "object" && !Array.isArray(j) ? j : {});
const texto = (v: Json | undefined): string | null => (typeof v === "string" ? v : null);

/** Un instante como lo escribe PostgreSQL dentro de un JSON («2026-10-15 16:00:00+00»), en Date */
function instanteDePg(s: string): Date {
  return new Date(s.trim().replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
}

/** El rango de una cita («["2026-10-15 16:00:00+00","2026-10-15 16:45:00+00")») */
function rangoDe(v: Json | undefined): { inicio: Date; fin: Date } | null {
  const m = texto(v)?.match(/^[[(]"?([^",]+)"?,"?([^",)\]]+)"?[)\]]$/);
  if (!m) return null;
  const inicio = instanteDePg(m[1]!);
  const fin = instanteDePg(m[2]!);
  return Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime()) ? null : { inicio, fin };
}

const hora = (d: Date, zona: string) => d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zona });
/** «jueves 15 de octubre» (sin la coma que pone es-MX después del día de la semana) */
function dia(d: Date, zona: string): string {
  const partes = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: zona }).formatToParts(d);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${parte("weekday")} ${parte("day")} de ${parte("month")}`;
}

/** «jueves 15 de octubre» de una fecha AAAA-MM-DD (lo de por fecha, F2.1): a mediodía en UTC, para que ninguna zona la mueva */
const diaDeLaFecha = (ymd: string) => dia(new Date(`${ymd}T12:00:00Z`), "UTC");
/** «el viernes 20 de noviembre», «del lunes 21 al jueves 24 de diciembre» (el mes una vez) o «del lunes 28 de diciembre al viernes 1 de enero» */
function lasFechas(desde: string, hasta: string): string {
  if (desde === hasta) return `el ${diaDeLaFecha(desde)}`;
  const primero = desde.slice(0, 7) === hasta.slice(0, 7) ? diaDeLaFecha(desde).replace(/ de \S+$/, "") : diaDeLaFecha(desde);
  return `del ${primero} al ${diaDeLaFecha(hasta)}`;
}
/** «la Dra. Ruiz», «el Dr. Solís» */
function conArticulo(nombre: string): string {
  const corto = doctorCorto(nombre);
  return `${corto.startsWith("Dra.") ? "la " : corto.startsWith("Dr.") ? "el " : ""}${corto}`;
}
const precioDe = (v: Json | undefined) => (typeof v === "number" ? pesos(v) : typeof v === "string" && v !== "" ? pesos(Number(v)) : "—");

/** «con la Dra. Ruiz», «con el Dr. Solís» */
function conDoctor(nombre: string | undefined): string {
  if (!nombre) return "";
  const corto = doctorCorto(nombre);
  return `, con ${corto.startsWith("Dra.") ? "la " : corto.startsWith("Dr.") ? "el " : ""}${corto}`;
}

// Lo que pone la base sola y no dice nada de lo que hizo la persona
const TECNICOS = new Set(["version", "inicio", "nombre_busqueda", "actualizado_en", "creado_en", "creada_en", "creado_por", "creada_por", "orden"]);
const camposDeVerdad = (f: FilaBitacora) => (f.campos ?? []).filter((c) => !TECNICOS.has(c));

const CAMPO: Record<string, string> = {
  nombre: "nombre",
  telefono: "teléfono",
  correo: "correo",
  fecha_nacimiento: "fecha de nacimiento",
  curp: "CURP",
  activo: "activo",
  pre_registro: "pre-registro",
  estado: "estado",
  rango: "horario",
  sillon_id: "sillón",
  doctor_id: "doctor",
  servicio_id: "servicio",
  paciente_id: "paciente",
  sucursal_id: "sucursal",
  puesto: "puesto",
  revocada_en: "revocada",
  revocada_por: "quién la revocó",
  usuario_id: "usuario",
  especialidad: "especialidad",
  cedula: "cédula",
  duracion_min: "duración",
  precio: "precio",
  abre: "abre",
  cierra: "cierra",
  dia: "día",
  zona_horaria: "zona horaria",
  domicilio: "domicilio",
  aviso_de_privacidad: "aviso de privacidad",
  motivo_cancelacion: "motivo",
  motivo: "motivo",
  desde: "desde",
  hasta: "hasta",
  fecha: "fecha",
  // F2.4: el dinero
  nota: "condiciones",
  aceptado_en: "aceptado",
  aceptado_por: "quién recogió la firma",
  cancelado_en: "cancelado",
  cancelado_por: "quién lo canceló",
  cancelo: "lo canceló",
  cerrado_en: "cerrado",
  cerrado_por: "quién lo cerró",
  cerro: "lo cerró",
  efectivo: "efectivo",
  tarjeta: "tarjeta",
  transferencia: "transferencia",
  efectivo_contado: "efectivo contado",
  diferencia: "diferencia",
  cobros: "cobros",
  cancelados: "cancelados",
};

const ESTADO: Record<string, string> = {
  agendada: "Agendada",
  en_sillon: "En el sillón",
  atendida: "Atendida",
  no_llego: "No llegó",
  cancelada: "Cancelada",
};

// ── Quién ─────────────────────────────────────────────────────────────────────────────────────────

export function quienEs(usuario: string | null, n: Nombres): string {
  if (!usuario) return "YaContesto (el sistema)";
  const p = n.personas.get(usuario);
  if (!p) return "Alguien que ya no está en el equipo";
  return `${p.nombre ?? "Sin nombre"} · ${NOMBRE_DEL_PUESTO[p.puesto]}`;
}

// ── Qué ───────────────────────────────────────────────────────────────────────────────────────────

/** «del expediente de Ana López», si se sabe de quién es; si no, «del expediente» */
function delExpediente(f: FilaBitacora, n: Nombres): string {
  const paciente = f.fila_id ? n.pacienteDeLoClinico?.get(f.fila_id) : undefined;
  const nombre = paciente ? n.pacientes.get(paciente) : undefined;
  return nombre ? `del expediente de ${nombre}` : "del expediente";
}

function fraseDeCita(f: FilaBitacora, n: Nombres): string {
  const antes = datos(f.antes);
  const despues = datos(f.despues);
  const ahora = f.operacion === "baja" ? antes : despues;
  const paciente = n.pacientes.get(texto(ahora.paciente_id) ?? "") ?? "un paciente";
  const r = rangoDe(ahora.rango);
  if (f.operacion === "alta") {
    const cuando = r ? ` el ${dia(r.inicio, n.zona)} a las ${hora(r.inicio, n.zona)}` : "";
    const whatsapp = texto(ahora.origen) === "whatsapp" ? ", por WhatsApp" : "";
    return `Agendó a ${paciente}${cuando}${conDoctor(n.doctores.get(texto(ahora.doctor_id) ?? ""))}${whatsapp}`;
  }
  if (f.operacion === "baja") return `Borró la cita de ${paciente}`;
  const campos = camposDeVerdad(f);
  const deLas = r ? ` (cita de las ${hora(r.inicio, n.zona)})` : "";
  if (campos.includes("estado")) {
    const verbo: Record<string, string> = {
      en_sillon: `Pasó al sillón a ${paciente}`,
      atendida: `Marcó como atendida la cita de ${paciente}`,
      no_llego: `Marcó que ${paciente} no llegó`,
      cancelada: `Canceló la cita de ${paciente}`,
      agendada: `Reactivó la cita de ${paciente}`,
    };
    // con su motivo, si lo dijo quien canceló (F2.1)
    const motivo = texto(despues.estado) === "cancelada" ? texto(despues.motivo_cancelacion) : null;
    const porque = motivo ? `: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}` : "";
    return `${verbo[texto(despues.estado) ?? ""] ?? `Cambió el estado de la cita de ${paciente}`}${deLas}${porque}`;
  }
  if (campos.includes("sucursal_id")) {
    // la holgura (CRM-H1): la misma cita, en otra sucursal; con su día, su hora y su doctor de ahora
    const sucursal = n.sucursales.get(texto(despues.sucursal_id) ?? "") ?? "otra sucursal";
    const cuando = r ? `, el ${dia(r.inicio, n.zona)} a las ${hora(r.inicio, n.zona)}` : "";
    return `Pasó la cita de ${paciente} a ${sucursal}${cuando}${conDoctor(n.doctores.get(texto(despues.doctor_id) ?? ""))}`;
  }
  if (campos.includes("rango")) {
    const a = rangoDe(antes.rango);
    if (a && r) {
      const mismoDia = dia(a.inicio, n.zona) === dia(r.inicio, n.zona);
      return mismoDia
        ? `Movió la cita de ${paciente} de las ${hora(a.inicio, n.zona)} a las ${hora(r.inicio, n.zona)} del ${dia(r.inicio, n.zona)}`
        : `Movió la cita de ${paciente} del ${dia(a.inicio, n.zona)} a las ${hora(a.inicio, n.zona)} al ${dia(r.inicio, n.zona)} a las ${hora(r.inicio, n.zona)}`;
    }
    return `Movió la cita de ${paciente}`;
  }
  if (campos.includes("sillon_id")) return `Cambió de sillón la cita de ${paciente}: ${n.sillones.get(texto(despues.sillon_id) ?? "") ?? "sin sillón"}${deLas}`;
  if (campos.includes("doctor_id")) return `Cambió el doctor de la cita de ${paciente}${conDoctor(n.doctores.get(texto(despues.doctor_id) ?? ""))}${deLas}`;
  if (campos.includes("servicio_id")) return `Cambió el servicio de la cita de ${paciente}: ${n.servicios.get(texto(despues.servicio_id) ?? "") ?? "sin servicio"}${deLas}`;
  return `Cambió la cita de ${paciente}${deLas}`;
}

/** Un monto de la base (un numeric dentro del JSON), en pesos: «$850.00» */
const monto = (v: Json | undefined) => pesosExactos(centavosDeLaBase(typeof v === "number" || typeof v === "string" ? v : 0));
const EN: Record<string, string> = { efectivo: "en efectivo", tarjeta: "con tarjeta", transferencia: "por transferencia" };
/** «: se cobró dos veces», con su primera letra en minúscula, si se dijo por qué */
const porque = (v: Json | undefined) => (texto(v) ? `: ${texto(v)!.charAt(0).toLowerCase()}${texto(v)!.slice(1)}` : "");

/** El dinero (F2.4): el presupuesto, sus partidas y su firma, los cobros con su folio y el corte de la caja */
function fraseDelDinero(f: FilaBitacora, n: Nombres): string {
  const antes = datos(f.antes);
  const despues = datos(f.despues);
  const ahora = f.operacion === "baja" ? antes : despues;
  const paciente = n.pacientes.get(texto(ahora.paciente_id) ?? "") ?? "un paciente";
  const sucursal = n.sucursales.get(texto(ahora.sucursal_id) ?? "") ?? "una sucursal";
  switch (f.tabla) {
    case "public.presupuestos": {
      if (f.operacion === "alta") return `Armó un presupuesto para ${paciente}`;
      if (f.operacion === "baja") return `Borró el presupuesto de ${paciente}`;
      const estado = texto(despues.estado);
      if (estado !== texto(antes.estado)) {
        if (estado === "aceptado") return `Registró que ${paciente} aceptó su presupuesto, con su firma`;
        if (estado === "cancelado")
          return texto(antes.estado) === "aceptado"
            ? `Canceló el presupuesto aceptado de ${paciente}${porque(despues.motivo_cancelacion)}`
            : `Descartó el presupuesto propuesto de ${paciente}${porque(despues.motivo_cancelacion)}`;
      }
      return `Volvió a armar el presupuesto de ${paciente}`;
    }
    case "public.partidas": {
      const que = `${texto(ahora.servicio) ?? "un servicio"}${typeof ahora.pieza === "number" ? ` en la pieza ${ahora.pieza}` : ""}`;
      if (f.operacion === "baja") return `Quitó de un presupuesto: ${que}`;
      const descuento = centavosDeLaBase(typeof ahora.descuento === "number" || typeof ahora.descuento === "string" ? ahora.descuento : 0);
      return `Puso en un presupuesto: ${que}, ${monto(ahora.precio)}${descuento > 0 ? ` con ${pesosExactos(descuento)} de descuento` : ""}`;
    }
    case "public.presupuesto_firmas":
      return "Guardó la firma con que se aceptó un presupuesto";
    case "public.pagos": {
      const cual = `${paciente} (folio ${String(ahora.folio ?? "?")} de ${sucursal})`;
      if (f.operacion === "alta") return `Cobró ${monto(ahora.monto)} ${EN[texto(ahora.metodo) ?? ""] ?? ""} a ${cual}`.replace("  ", " ");
      if (f.operacion === "baja") return `Borró el cobro de ${monto(ahora.monto)} de ${cual}`;
      if (despues.cancelado_en) return `Canceló el cobro de ${monto(ahora.monto)} de ${cual}${porque(despues.motivo_cancelacion)}`;
      return `Cambió el cobro de ${monto(ahora.monto)} de ${cual}`;
    }
    case "public.cortes": {
      if (f.operacion === "alta") return `Abrió el corte de caja de ${sucursal} con el primer cobro`;
      if (f.operacion === "baja") return `Borró un corte de caja de ${sucursal}`;
      const diferencia = centavosDeLaBase(typeof despues.diferencia === "number" || typeof despues.diferencia === "string" ? despues.diferencia : 0);
      const resultado = diferencia === 0 ? "cuadró" : diferencia < 0 ? `faltaron ${pesosExactos(-diferencia)}` : `sobraron ${pesosExactos(diferencia)}`;
      return `Cerró el corte de caja de ${sucursal}: ${resultado}`;
    }
    default:
      return `Cambio en ${f.tabla}`;
  }
}

/** La frase de un renglón, sin quién (eso va aparte) */
export function frase(f: FilaBitacora, n: Nombres): string {
  const antes = datos(f.antes);
  const despues = datos(f.despues);
  const ahora = f.operacion === "baja" ? antes : despues;
  const nombre = texto(ahora.nombre) ?? "";
  const campos = camposDeVerdad(f);
  switch (f.tabla) {
    case "public.citas":
      return fraseDeCita(f, n);
    case "public.pacientes":
      if (f.operacion === "alta")
        return ahora.pre_registro === true ? `Dio de alta a ${nombre} como pre-registro (por WhatsApp; recepción lo completa)` : `Dio de alta a ${nombre}`;
      if (f.operacion === "baja") return `Borró a ${nombre}`;
      if (antes.pre_registro === true && despues.pre_registro === false) return `Completó el pre-registro de ${nombre}`;
      return `Corrigió los datos de ${nombre}: ${campos.map((c) => CAMPO[c] ?? c).join(", ")}`;
    case "clinico.notas":
      if (f.operacion === "alta") return `Escribió el borrador de una nota ${delExpediente(f, n)}`;
      if (f.operacion === "baja") return `Descartó el borrador de una nota ${delExpediente(f, n)}`;
      return campos.includes("cerrada_en") || campos.includes("estado") ? `Cerró una nota ${delExpediente(f, n)}` : `Corrigió el borrador de una nota ${delExpediente(f, n)}`;
    case "clinico.historia_clinica":
      return `Guardó una sección de la historia clínica${delExpediente(f, n).replace("del expediente", "")}`;
    case "clinico.odontograma":
      return `Anotó en el odontograma${delExpediente(f, n).replace("del expediente", "")}`;
    case "clinico.consentimientos":
      return `Guardó un consentimiento firmado${delExpediente(f, n).replace("del expediente", "")}`;
    case "clinico.firmas":
      return `Guardó una firma${delExpediente(f, n).replace("del expediente", "")}`;
    case "public.miembros": {
      const persona = nombre || "alguien";
      if (f.operacion === "alta") return `Dio de alta a ${persona} como ${NOMBRE_DEL_PUESTO[texto(ahora.puesto) as Puesto]?.toLowerCase() ?? "parte del equipo"}`;
      if (f.operacion === "baja") return `Quitó a ${persona} del equipo`;
      if (campos.includes("activo")) return despues.activo === false ? `Dio de baja a ${persona}` : `Reactivó a ${persona}`;
      return `Cambió los datos de ${persona}: ${campos.map((c) => CAMPO[c] ?? c).join(", ")}`;
    }
    case "public.miembro_sucursales": {
      const persona = n.personas.get(texto(ahora.usuario_id) ?? "")?.nombre ?? "alguien";
      const sucursal = n.sucursales.get(texto(ahora.sucursal_id) ?? "") ?? "una sucursal";
      return f.operacion === "baja" ? `Quitó a ${persona} de ${sucursal}` : `Asignó a ${persona} a ${sucursal}`;
    }
    case "public.restablecimientos": {
      // la holgura (CRM-H1): lo que el dueño le restableció a alguien de su equipo; quién lo hizo va aparte
      const persona = n.personas.get(texto(ahora.usuario_id) ?? "")?.nombre ?? "alguien que ya no está en el equipo";
      return texto(ahora.que) === "contrasena" ? `Le dio una contraseña temporal a ${persona}` : `Restableció el código de la app de ${persona}`;
    }
    case "public.llaves_asistente": {
      const llave = `${texto(ahora.prefijo) ?? "una"}…`;
      if (f.operacion === "alta") return `Emitió la llave ${llave} de la recepcionista de WhatsApp`;
      if (campos.includes("revocada_en")) return `Revocó la llave ${llave} de la recepcionista de WhatsApp`;
      return `Cambió la llave ${llave} de la recepcionista de WhatsApp`;
    }
    case "public.doctores":
      if (f.operacion === "alta") return `Dio de alta la ficha de ${nombre}`;
      if (campos.includes("usuario_id")) return `Ligó la ficha de ${nombre} a su usuario`;
      return `${f.operacion === "baja" ? "Borró" : "Cambió"} la ficha de ${nombre}`;
    case "public.servicios":
      if (f.operacion === "cambio" && campos.includes("precio")) return `Cambió el precio de ${nombre}: de ${precioDe(antes.precio)} a ${precioDe(despues.precio)}`;
      return f.operacion === "alta" ? `Agregó el servicio ${nombre}` : `${f.operacion === "baja" ? "Quitó" : "Cambió"} el servicio ${nombre}`;
    case "public.sillones":
      return f.operacion === "alta" ? `Agregó el ${nombre}` : `${f.operacion === "baja" ? "Quitó" : "Cambió"} el ${nombre}`;
    case "public.horarios_doctor": {
      const doctor = n.doctores.get(texto(ahora.doctor_id) ?? "") ?? "un doctor";
      return f.operacion === "alta" ? `Agregó un horario de ${doctor}` : `${f.operacion === "baja" ? "Quitó" : "Cambió"} un horario de ${doctor}`;
    }
    case "public.sucursales":
      return f.operacion === "alta" ? `Dio de alta la sucursal ${nombre}` : `${f.operacion === "baja" ? "Borró" : "Cambió"} la sucursal ${nombre}`;
    case "public.empresas":
      if (f.operacion === "alta") return `Dio de alta la clínica ${nombre}`;
      return campos.includes("aviso_de_privacidad") ? "Cambió el enlace del aviso de privacidad" : "Cambió los datos de la clínica";
    case "public.dias_cerrados": {
      // lo de por fecha (F2.1): toda la sucursal, o un doctor en ella
      const sucursal = n.sucursales.get(texto(ahora.sucursal_id) ?? "") ?? "una sucursal";
      const doctor = n.doctores.get(texto(ahora.doctor_id) ?? "");
      const para = doctor ? ` para ${conArticulo(doctor)}` : "";
      const cuando = lasFechas(texto(ahora.desde) ?? "", texto(ahora.hasta) ?? texto(ahora.desde) ?? "");
      const motivo = texto(ahora.motivo) ? `: ${texto(ahora.motivo)}` : "";
      if (f.operacion === "baja") return `Quitó el cierre de ${sucursal}${para} ${cuando.replace(/^el /, "del ")}`;
      return `${f.operacion === "alta" ? "Cerró" : "Cambió el cierre de"} ${sucursal}${para} ${cuando}${motivo}`;
    }
    case "public.dias_abiertos": {
      const sucursal = n.sucursales.get(texto(ahora.sucursal_id) ?? "") ?? "una sucursal";
      const doctor = conArticulo(n.doctores.get(texto(ahora.doctor_id) ?? "") ?? "un doctor");
      const fecha = diaDeLaFecha(texto(ahora.fecha) ?? "");
      const horas = `de ${(texto(ahora.abre) ?? "").slice(0, 5)} a ${(texto(ahora.cierra) ?? "").slice(0, 5)}`;
      const motivo = texto(ahora.motivo) ? `: ${texto(ahora.motivo)}` : "";
      if (f.operacion === "baja") return `Quitó la apertura de ${doctor} en ${sucursal} del ${fecha}`;
      return `${f.operacion === "alta" ? "Abrió" : "Cambió la apertura de"} ${sucursal} para ${doctor} el ${fecha}, ${horas}${motivo}`;
    }
    case "public.presupuestos":
    case "public.partidas":
    case "public.presupuesto_firmas":
    case "public.pagos":
    case "public.cortes":
      return fraseDelDinero(f, n);
    default:
      return `${f.operacion === "alta" ? "Alta" : f.operacion === "baja" ? "Baja" : "Cambio"} en ${f.tabla}`;
  }
}

/** Qué cambió, campo por campo, con nombres y horas en vez de ids. Lo del expediente no trae valores: nada */
export function cambiosDe(f: FilaBitacora, n: Nombres): { campo: string; antes: string; despues: string }[] {
  if (f.operacion !== "cambio" || f.tabla.startsWith("clinico.")) return [];
  const antes = datos(f.antes);
  const despues = datos(f.despues);
  const valor = (campo: string, v: Json | undefined): string => {
    if (v === null || v === undefined) {
      return campo === "sillon_id" ? "Sin sillón" : campo === "servicio_id" ? "Sin servicio" : "—";
    }
    if (campo === "estado") return ESTADO[String(v)] ?? String(v);
    if (campo === "rango") {
      const r = rangoDe(v);
      return r ? `${dia(r.inicio, n.zona)}, ${hora(r.inicio, n.zona)}–${hora(r.fin, n.zona)}` : String(v);
    }
    const mapa = { sillon_id: n.sillones, doctor_id: n.doctores, servicio_id: n.servicios, paciente_id: n.pacientes, sucursal_id: n.sucursales }[campo];
    if (mapa) return mapa.get(String(v)) ?? "otro";
    if (["usuario_id", "revocada_por", "aceptado_por", "cancelado_por", "cerrado_por"].includes(campo)) return n.personas.get(String(v))?.nombre ?? "alguien";
    if (["efectivo", "tarjeta", "transferencia", "efectivo_contado", "diferencia"].includes(campo) && (typeof v === "number" || typeof v === "string"))
      return pesosExactos(centavosDeLaBase(v));
    if (typeof v === "boolean") return v ? "Sí" : "No";
    if (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v)) return `${dia(new Date(v), n.zona)}, ${hora(new Date(v), n.zona)}`;
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  };
  return camposDeVerdad(f).map((c) => {
    const nombre = CAMPO[c] ?? c;
    return { campo: nombre[0]!.toUpperCase() + nombre.slice(1), antes: valor(c, antes[c]), despues: valor(c, despues[c]) };
  });
}

// ── Juntar ────────────────────────────────────────────────────────────────────────────────────────

const COSAS: Record<string, [string, string]> = {
  "public.pacientes": ["Dio de alta a", "pacientes"],
  "public.citas": ["Agendó", "citas"],
  "public.sillones": ["Agregó", "sillones"],
  "public.servicios": ["Agregó", "servicios"],
  "public.horarios_doctor": ["Agregó", "horarios"],
  "public.dias_cerrados": ["Agregó", "días cerrados"],
  "public.dias_abiertos": ["Agregó", "días abiertos"],
  "public.doctores": ["Dio de alta", "fichas de doctor"],
  "public.sucursales": ["Dio de alta", "sucursales"],
  "public.miembros": ["Dio de alta a", "personas del equipo"],
  "public.miembro_sucursales": ["Hizo", "asignaciones de sucursal"],
  "clinico.odontograma": ["Anotó", "marcas en el odontograma"],
  "clinico.firmas": ["Guardó", "firmas"],
  "public.partidas": ["Puso", "servicios en un presupuesto"],
};

export interface Renglon {
  /** la más nueva primero */
  filas: FilaBitacora[];
  /** si son varias: lo que dicen juntas */
  resumen: string | null;
}

/**
 * Junta en un renglón lo que se hizo de golpe: lo que dio de alta o borró el sistema (la semilla, una importación) y las
 * marcas del odontograma o las firmas de una misma vez. Lo de las personas va uno por uno. Las filas llegan de la más
 * nueva a la más vieja; se juntan las seguidas de la misma persona, tabla y operación, a menos de 2 minutos entre sí.
 */
export function agrupar(filas: FilaBitacora[]): Renglon[] {
  const renglones: Renglon[] = [];
  const juntable = (f: FilaBitacora) =>
    (f.usuario_id === null && f.operacion !== "cambio") ||
    (f.operacion === "alta" && (f.tabla === "clinico.odontograma" || f.tabla === "clinico.firmas")) ||
    // F2.4: las partidas de un presupuesto, que se arman de una vez (y al volver a armarlo, se quitan de una vez)
    (f.operacion !== "cambio" && f.tabla === "public.partidas");
  for (const f of filas) {
    const ultimo = renglones.at(-1);
    const previa = ultimo?.filas.at(-1);
    if (
      ultimo &&
      previa &&
      juntable(f) &&
      juntable(previa) &&
      previa.usuario_id === f.usuario_id &&
      previa.tabla === f.tabla &&
      previa.operacion === f.operacion &&
      Math.abs(new Date(previa.en).getTime() - new Date(f.en).getTime()) < 120_000
    ) {
      ultimo.filas.push(f);
      continue;
    }
    renglones.push({ filas: [f], resumen: null });
  }
  for (const r of renglones) {
    if (r.filas.length < 2) continue;
    const f = r.filas[0]!;
    const [verbo, cosas] = COSAS[f.tabla] ?? ["Hizo", `cambios en ${f.tabla}`];
    r.resumen = f.operacion === "baja" ? `Borró ${r.filas.length} ${cosas}` : `${verbo} ${r.filas.length} ${cosas}`;
  }
  return renglones;
}

/**
 * Cuándo pasó lo que se juntó en un renglón: «de las 13:18 a las 13:20». Si fue en el mismo minuto, nada: la hora de la
 * izquierda ya lo dice (antes decía «de las 13:20 a las 13:20»; la holgura, CRM-H1). Las filas van de la más nueva a la
 * más vieja.
 */
export function lapsoDe(r: Renglon, zona: string): string | null {
  if (r.filas.length < 2) return null;
  const desde = hora(new Date(r.filas.at(-1)!.en), zona);
  const hasta = hora(new Date(r.filas[0]!.en), zona);
  return desde === hasta ? null : `de las ${desde} a las ${hasta}`;
}

/** De la medianoche del día a la siguiente, en la hora de la sucursal (el día que se ve) */
export function rangoDelDia(ymd: string, zona: string): { desde: Date; hasta: Date } {
  const desde = instanteLocal(`${ymd}T00:00:00`, zona);
  const siguiente = new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)) + 1)).toISOString().slice(0, 10);
  return { desde, hasta: instanteLocal(`${siguiente}T00:00:00`, zona) };
}

/** Los ids de pacientes que nombran estos renglones (los de las citas y, desde F2.4, los del dinero): se piden juntos */
const NOMBRAN = new Set(["public.citas", "public.presupuestos", "public.pagos"]);
export function pacientesQueNombran(filas: FilaBitacora[]): string[] {
  const ids = new Set<string>();
  for (const f of filas) {
    if (!NOMBRAN.has(f.tabla)) continue;
    for (const d of [datos(f.antes), datos(f.despues)]) {
      const p = texto(d.paciente_id);
      if (p) ids.add(p);
    }
  }
  return [...ids];
}
