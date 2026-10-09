/**
 * La semilla «Clínica Dental Ejemplo» (subfase 1.1): ficticia y marcada (CLAUDE.md, invariante 8).
 *
 * No es una migración: es un script que escribe SQL, y ese SQL lo corre postgres. En las pruebas, PGlite
 * (pruebas/semilla.test.ts); en la nube, el MCP de Supabase, desde la subfase 1.2.
 *
 *   node packages/db/semilla/semilla.ts                      → la semana actual y la siguiente
 *   node packages/db/semilla/semilla.ts --lunes 2026-10-12   → dos semanas desde ese lunes
 *   … --ahora 2026-10-19T12:00:00-06:00                      → qué citas ya pasaron (por omisión, now())
 *
 * Trae 2 sucursales, 4 doctores (una doctora rota entre las dos), 5 sillones, 10 servicios con precios de
 * ejemplo, 200 pacientes y dos semanas de citas, de lunes a sábado. Siempre sale igual (un generador con
 * semilla) y se puede volver a correr: primero borra la empresa de ejemplo con todo lo suyo.
 * Las horas son locales: la base las convierte con la zona de cada sucursal y decide con «ahora» cuáles ya
 * pasaron. Aquí no se calcula ninguna zona horaria.
 * Las marcas: el nombre de la empresa, los teléfonos de lada 000 (no existe: nadie recibe un mensaje por
 * error), los correos @ejemplo.test (dominio reservado, RFC 2606) y las cédulas 000000N.
 */
import { pathToFileURL } from "node:url";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";

export const EMPRESA_EJEMPLO = "e1e00000-0000-4000-8000-000000000001";
const NOMBRE_EMPRESA = "Clínica Dental Ejemplo (ficticia)";
const ZONA = "America/Mexico_City";

interface Horario {
  sucursal: string;
  dias: number[]; // 1 = lunes … 6 = sábado (ISO)
  abre: string;
  cierra: string;
}

const SUCURSALES = [
  { clave: "centro", nombre: "Centro", sillones: ["Sillón 1", "Sillón 2", "Sillón 3"] },
  { clave: "norte", nombre: "Norte", sillones: ["Sillón 1", "Sillón 2"] },
];

const DOCTORES: { clave: string; nombre: string; cedula: string; especialidad: string; horarios: Horario[] }[] = [
  {
    clave: "ruiz", nombre: "Dra. Elena Ruiz Campos", cedula: "0000001", especialidad: "Odontología general",
    horarios: [{ sucursal: "centro", dias: [1, 2, 3, 4, 5], abre: "09:00", cierra: "15:00" }],
  },
  {
    clave: "ibarra", nombre: "Dr. Tomás Ibarra Lugo", cedula: "0000002", especialidad: "Endodoncia",
    horarios: [{ sucursal: "centro", dias: [1, 3, 5], abre: "11:00", cierra: "19:00" }],
  },
  {
    // la que rota: martes y jueves en Centro; lunes, miércoles, viernes y sábado en Norte
    clave: "ferrer", nombre: "Dra. Paula Ferrer Vidal", cedula: "0000003", especialidad: "Ortodoncia",
    horarios: [
      { sucursal: "centro", dias: [2, 4], abre: "10:00", cierra: "18:00" },
      { sucursal: "norte", dias: [1, 3, 5], abre: "09:00", cierra: "15:00" },
      { sucursal: "norte", dias: [6], abre: "09:00", cierra: "13:00" },
    ],
  },
  {
    clave: "solis", nombre: "Dr. Andrés Solís Mora", cedula: "0000004", especialidad: "Odontología general",
    horarios: [
      { sucursal: "norte", dias: [1, 2, 3, 4, 5], abre: "10:00", cierra: "18:00" },
      { sucursal: "norte", dias: [6], abre: "09:00", cierra: "14:00" },
    ],
  },
];

// Precios de ejemplo, no de mercado
const SERVICIOS = [
  { clave: "valoracion", nombre: "Valoración", min: 30, precio: 300 },
  { clave: "limpieza", nombre: "Limpieza", min: 45, precio: 600 },
  { clave: "resina", nombre: "Resina", min: 45, precio: 850 },
  { clave: "extraccion", nombre: "Extracción", min: 60, precio: 900 },
  { clave: "urgencia", nombre: "Urgencia", min: 30, precio: 500 },
  { clave: "endodoncia", nombre: "Endodoncia", min: 90, precio: 3500 },
  { clave: "retratamiento", nombre: "Retratamiento de conductos", min: 90, precio: 4200 },
  { clave: "ajuste", nombre: "Ajuste de brackets", min: 30, precio: 600 },
  { clave: "control_orto", nombre: "Control de ortodoncia", min: 30, precio: 500 },
  { clave: "brackets", nombre: "Colocación de brackets", min: 90, precio: 9000 },
];

// Lo que atiende cada especialidad; lo repetido sale más seguido
const DE_ESPECIALIDAD: Record<string, string[]> = {
  "Odontología general": ["valoracion", "limpieza", "limpieza", "resina", "resina", "extraccion", "urgencia"],
  Endodoncia: ["valoracion", "endodoncia", "endodoncia", "retratamiento"],
  Ortodoncia: ["ajuste", "ajuste", "control_orto", "control_orto", "valoracion", "brackets"],
};

// Combinaciones al azar de nombres y apellidos comunes: ninguna es de una persona en particular. También las usa el
// archivo de ejemplo de la importación (importacion.ts).
export const NOMBRES = [
  "Ana", "Luis", "María", "José", "Fernanda", "Jorge", "Sofía", "Daniel", "Valeria", "Arturo", "Camila", "Rubén",
  "Gabriela", "Óscar", "Natalia", "Pablo", "Isabel", "Mateo", "Alicia", "Sergio", "Adriana", "Raúl", "Mónica",
  "Ernesto", "Patricia", "Alejandro", "Beatriz", "Hugo", "Silvia", "Martín", "Elena", "Fabián", "Rocío",
  "Gerardo", "Teresa", "Samuel", "Karla", "Víctor", "Paulina", "Ximena",
];
export const APELLIDOS = [
  "García", "Hernández", "Martínez", "López", "González", "Pérez", "Rodríguez", "Sánchez", "Ramírez", "Cruz",
  "Flores", "Gómez", "Morales", "Vázquez", "Reyes", "Jiménez", "Torres", "Díaz", "Gutiérrez", "Ruiz", "Mendoza",
  "Aguilar", "Ortiz", "Moreno", "Castillo", "Romero", "Álvarez", "Méndez", "Chávez", "Rivera",
];
const PACIENTES = 200;

/** Un generador con semilla (el del prototipo): la misma clínica en cada corrida */
function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const elegir = <T>(r: () => number, lista: readonly T[]): T => lista[Math.floor(r() * lista.length)]!;

/** Con los pesos que se le den: [[valor, peso], …] */
function sortear<T>(r: () => number, opciones: [T, number][]): T {
  let x = r() * opciones.reduce((s, [, p]) => s + p, 0);
  for (const [valor, peso] of opciones) {
    x -= peso;
    if (x < 0) return valor;
  }
  return opciones[opciones.length - 1]![0];
}

function uuid(r: () => number): string {
  const h = Array.from({ length: 32 }, () => Math.floor(r() * 16).toString(16));
  h[12] = "4";
  h[16] = elegir(r, ["8", "9", "a", "b"]);
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

const texto = (s: string | null) => (s === null ? "null" : `'${s.replaceAll("'", "''")}'`);
const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hora = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const sinAcentos = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "");

export interface Conteos {
  sucursales: number;
  doctores: number;
  sillones: number;
  servicios: number;
  horarios: number;
  pacientes: number;
  citas: number;
}

/** Lo que sale del generador, en horas locales y sin zona: el SQL y la carga a la nube parten de aquí */
function generar() {
  const r = azar(20261007);
  const sucursales = SUCURSALES.map((s) => ({ ...s, id: uuid(r), sillonIds: s.sillones.map(() => uuid(r)) }));
  const doctores = DOCTORES.map((d) => ({ ...d, id: uuid(r) }));
  const servicios = SERVICIOS.map((s) => ({ ...s, id: uuid(r) }));
  const sucursal = (clave: string) => sucursales.find((s) => s.clave === clave)!;
  const servicio = (clave: string) => servicios.find((s) => s.clave === clave)!;

  const horarios = doctores.flatMap((d) =>
    d.horarios.flatMap((h) => h.dias.map((dia) => ({ id: uuid(r), doctor: d, sucursal: sucursal(h.sucursal), dia, h }))),
  );

  const vistos = new Set<string>();
  const pacientes: { id: string; nombre: string; telefono: string; correo: string | null; nacimiento: string }[] = [];
  while (pacientes.length < PACIENTES) {
    const [nombre, paterno, materno] = [elegir(r, NOMBRES), elegir(r, APELLIDOS), elegir(r, APELLIDOS)];
    const completo = `${nombre} ${paterno} ${materno}`;
    if (vistos.has(completo)) continue;
    vistos.add(completo);
    const n = pacientes.length + 1;
    const correo = r() < 0.6 ? `${sinAcentos(nombre)}.${sinAcentos(paterno)}${n}@ejemplo.test`.toLowerCase() : null;
    const nacimiento = `${1950 + Math.floor(r() * 69)}-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`;
    pacientes.push({ id: uuid(r), nombre: completo, telefono: `+52000${String(n).padStart(7, "0")}`, correo, nacimiento });
  }

  // Las citas: cada doctor llena su horario, con huecos; luego cada cita toma un sillón libre de su sucursal.
  // El orden de las llamadas al azar no se toca: con él, la clínica sale igual en cada corrida.
  const citas: {
    id: string;
    sucursal: string;
    doctor: string;
    sillon: string;
    paciente: string;
    servicio: string;
    dia: number;
    desde: string;
    hasta: string;
    siPaso: string;
    siViene: string;
    origen: string;
  }[] = [];
  for (let dia = 0; dia < 14; dia++) {
    const isodow = (dia % 7) + 1;
    if (isodow === 7) continue; // domingo, cerrado
    for (const s of sucursales) {
      const delDia: { doctor: (typeof doctores)[number]; inicio: number; fin: number; servicio: (typeof servicios)[number] }[] = [];
      for (const h of horarios.filter((x) => x.sucursal === s && x.dia === isodow)) {
        let t = minutos(h.h.abre);
        const cierra = minutos(h.h.cierra);
        while (t < cierra) {
          if (r() < 0.18) {
            t += 30; // un hueco en la agenda
            continue;
          }
          const sv = servicio(elegir(r, DE_ESPECIALIDAD[h.doctor.especialidad]!));
          if (t + sv.min > cierra) break;
          delDia.push({ doctor: h.doctor, inicio: t, fin: t + sv.min, servicio: sv });
          t += sv.min;
        }
      }
      delDia.sort((a, b) => a.inicio - b.inicio || a.doctor.clave.localeCompare(b.doctor.clave));
      const libreDesde = s.sillonIds.map(() => 0);
      for (const c of delDia) {
        const libres = libreDesde.flatMap((t, i) => (t <= c.inicio ? [i] : []));
        if (libres.length === 0) throw new Error(`sin sillón libre en ${s.nombre} el día ${dia} a las ${hora(c.inicio)}`);
        const sillon = elegir(r, libres);
        libreDesde[sillon] = c.fin;
        const siPaso = sortear(r, [["atendida", 86], ["no_llego", 7], ["cancelada", 7]]);
        const siViene = sortear(r, [["agendada", 94], ["cancelada", 6]]);
        const origen = sortear(r, [["recepcion", 60], ["whatsapp", 25], ["doctor", 15]]);
        const id = uuid(r);
        // El paciente, al azar; si ya tiene cita a esa hora ese día (en cualquier sucursal), el siguiente de la lista.
        // Una sola llamada al azar, como antes: solo cambia la cita que se empalmaba (1.4: un paciente no está en dos
        // citas a la vez, y la base no deja guardarlo).
        let p = Math.floor(r() * pacientes.length);
        const ocupado = (paciente: string) =>
          citas.some((x) => x.dia === dia && x.paciente === paciente && minutos(x.desde) < c.fin && c.inicio < minutos(x.hasta));
        while (ocupado(pacientes[p]!.id)) p = (p + 1) % pacientes.length;
        citas.push({
          id,
          sucursal: s.id,
          doctor: c.doctor.id,
          sillon: s.sillonIds[sillon]!,
          paciente: pacientes[p]!.id,
          servicio: c.servicio.id,
          dia,
          desde: hora(c.inicio),
          hasta: hora(c.fin),
          siPaso,
          siViene,
          origen,
        });
      }
    }
  }
  return { sucursales, doctores, servicios, horarios, pacientes, citas };
}

function conteosDe(g: ReturnType<typeof generar>): Conteos {
  return {
    sucursales: g.sucursales.length,
    doctores: g.doctores.length,
    sillones: g.sucursales.reduce((n, s) => n + s.sillones.length, 0),
    servicios: g.servicios.length,
    horarios: g.horarios.length,
    pacientes: g.pacientes.length,
    citas: g.citas.length,
  };
}

function validarLunes(lunes: string | undefined) {
  if (lunes !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(lunes) || new Date(`${lunes}T00:00:00Z`).getUTCDay() !== 1)) {
    throw new Error(`--lunes debe ser un lunes con forma AAAA-MM-DD (llegó «${lunes}»)`);
  }
}

/**
 * El SQL de la semilla y cuántas filas pone de cada cosa (para cuadrar contra la base).
 * lunes: «2026-10-12»; por omisión, el lunes de la semana actual en la Ciudad de México.
 * ahora: «2026-10-19T12:00:00-06:00», con su zona; por omisión, now().
 */
export function semilla(opciones: { lunes?: string; ahora?: string } = {}): { sql: string; conteos: Conteos } {
  const { lunes, ahora } = opciones;
  validarLunes(lunes);
  if (ahora !== undefined && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(ahora)) {
    throw new Error(`--ahora debe traer su zona, como 2026-10-19T12:00:00-06:00 (llegó «${ahora}»)`);
  }
  const lunesSql = lunes ? `date '${lunes}'` : `date_trunc('week', now() at time zone '${ZONA}')::date`;
  const ahoraSql = ahora ? `timestamptz '${ahora}'` : "now()";

  const g = generar();
  const { sucursales, doctores, servicios, horarios, pacientes } = g;
  const citas = g.citas.map(
    (c) =>
      `(${[c.id, c.sucursal, c.doctor, c.sillon, c.paciente, c.servicio].map((x) => `'${x}'`).join(", ")}, ${c.dia}, '${c.desde}', '${c.hasta}', '${c.siPaso}', '${c.siViene}', '${c.origen}')`,
  );

  const valores = (filas: string[]) => filas.join(",\n  ");
  const e = `'${EMPRESA_EJEMPLO}'`;
  const sql = `-- Semilla «${NOMBRE_EMPRESA}». La escribió packages/db/semilla/semilla.ts: no se edita a mano.
begin;

-- La de antes, fuera, con todo lo suyo (la bitácora lo anota). Solo sin expediente, como en una base nueva de las
-- pruebas: en la nube, con expediente, la reinicia semilla/reiniciar.ts por su puerta (1.7)
delete from public.empresas where id = ${e};

-- la empresa de demostración: la única que se reinicia entera, con su expediente (1.7)
insert into public.empresas (id, nombre, demostracion) values (${e}, ${texto(NOMBRE_EMPRESA)}, true);

insert into public.sucursales (id, empresa_id, nombre, zona_horaria) values
  ${valores(sucursales.map((s) => `('${s.id}', ${e}, ${texto(s.nombre)}, '${ZONA}')`))};

insert into public.doctores (id, empresa_id, nombre, cedula, especialidad) values
  ${valores(doctores.map((d) => `('${d.id}', ${e}, ${texto(d.nombre)}, '${d.cedula}', ${texto(d.especialidad)})`))};

insert into public.sillones (id, empresa_id, sucursal_id, nombre) values
  ${valores(sucursales.flatMap((s) => s.sillones.map((nombre, i) => `('${s.sillonIds[i]}', ${e}, '${s.id}', ${texto(nombre)})`)))};

insert into public.horarios_doctor (id, empresa_id, doctor_id, sucursal_id, dia, abre, cierra) values
  ${valores(horarios.map((h) => `('${h.id}', ${e}, '${h.doctor.id}', '${h.sucursal.id}', ${h.dia}, '${h.h.abre}', '${h.h.cierra}')`))};

insert into public.servicios (id, empresa_id, nombre, duracion_min, precio) values
  ${valores(servicios.map((s) => `('${s.id}', ${e}, ${texto(s.nombre)}, ${s.min}, ${s.precio})`))};

insert into public.pacientes (id, empresa_id, nombre, telefono, correo, fecha_nacimiento) values
  ${valores(pacientes.map((p) => `('${p.id}', ${e}, ${texto(p.nombre)}, '${p.telefono}', ${texto(p.correo)}, '${p.nacimiento}')`))};

-- Las citas, en horas locales: la base las convierte con la zona de su sucursal, y con «ahora» decide si ya
-- pasaron (atendida, no llegó o cancelada) o vienen (agendada o cancelada)
insert into public.citas (id, empresa_id, sucursal_id, doctor_id, sillon_id, paciente_id, servicio_id, rango, estado, origen)
select c.id::uuid, ${e}, c.sucursal_id::uuid, c.doctor_id::uuid, c.sillon_id::uuid, c.paciente_id::uuid, c.servicio_id::uuid,
  tstzrange(((l.lunes + c.dia) + c.desde::time) at time zone s.zona_horaria,
            ((l.lunes + c.dia) + c.hasta::time) at time zone s.zona_horaria),
  (case when ((l.lunes + c.dia) + c.hasta::time) at time zone s.zona_horaria <= ${ahoraSql}
        then c.si_paso else c.si_viene end)::public.estado_cita,
  c.origen::public.origen_cita
from (values
  ${valores(citas)}
) as c (id, sucursal_id, doctor_id, sillon_id, paciente_id, servicio_id, dia, desde, hasta, si_paso, si_viene, origen)
cross join (select ${lunesSql} as lunes) l
join public.sucursales s on s.id = c.sucursal_id::uuid;

commit;
`;

  return { sql, conteos: conteosDe(g) };
}

/** El lunes de la semana de «ahora», en la Ciudad de México (lo mismo que date_trunc('week', …) del SQL) */
export function lunesDe(ahora: Date): string {
  const hoy = new Date(`${fechaLocalYMD(ahora, ZONA)}T00:00:00Z`);
  hoy.setUTCDate(hoy.getUTCDate() - ((hoy.getUTCDay() + 6) % 7));
  return hoy.toISOString().slice(0, 10);
}

const masDias = (ymd: string, dias: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

/**
 * Las mismas filas que el SQL, listas para la API de datos: así la carga a la nube (cargar.ts) no tiene que
 * pasar 130 KB de SQL por el MCP. Aquí la zona la convierte @crm/dominio/tiempo, como en la app;
 * pruebas/semilla.test.ts comprueba que sale exactamente lo mismo que con el SQL.
 */
export function filasDeSemilla(opciones: { lunes?: string; ahora?: Date } = {}) {
  const ahora = opciones.ahora ?? new Date();
  validarLunes(opciones.lunes);
  const lunes = opciones.lunes ?? lunesDe(ahora);
  const g = generar();
  const empresa_id = EMPRESA_EJEMPLO;
  return {
    conteos: conteosDe(g),
    empresas: [{ id: empresa_id, nombre: NOMBRE_EMPRESA, demostracion: true }],
    sucursales: g.sucursales.map((s) => ({ id: s.id, empresa_id, nombre: s.nombre, zona_horaria: ZONA })),
    doctores: g.doctores.map((d) => ({ id: d.id, empresa_id, nombre: d.nombre, cedula: d.cedula, especialidad: d.especialidad })),
    sillones: g.sucursales.flatMap((s) => s.sillones.map((nombre, i) => ({ id: s.sillonIds[i]!, empresa_id, sucursal_id: s.id, nombre }))),
    horarios_doctor: g.horarios.map((h) => ({
      id: h.id,
      empresa_id,
      doctor_id: h.doctor.id,
      sucursal_id: h.sucursal.id,
      dia: h.dia,
      abre: h.h.abre,
      cierra: h.h.cierra,
    })),
    servicios: g.servicios.map((s) => ({ id: s.id, empresa_id, nombre: s.nombre, duracion_min: s.min, precio: s.precio })),
    pacientes: g.pacientes.map((p) => ({
      id: p.id,
      empresa_id,
      nombre: p.nombre,
      telefono: p.telefono,
      correo: p.correo,
      fecha_nacimiento: p.nacimiento,
    })),
    citas: g.citas.map((c) => {
      const fecha = masDias(lunes, c.dia);
      const inicio = instanteLocal(`${fecha}T${c.desde}:00`, ZONA);
      const fin = instanteLocal(`${fecha}T${c.hasta}:00`, ZONA);
      return {
        id: c.id,
        empresa_id,
        sucursal_id: c.sucursal,
        doctor_id: c.doctor,
        sillon_id: c.sillon,
        paciente_id: c.paciente,
        servicio_id: c.servicio,
        rango: `[${inicio.toISOString()},${fin.toISOString()})`,
        estado: fin.getTime() <= ahora.getTime() ? c.siPaso : c.siViene,
        origen: c.origen,
      };
    }),
  };
}

// Desde la terminal: escribe el SQL a la salida estándar
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argumento = (nombre: string) => {
    const i = process.argv.indexOf(`--${nombre}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  process.stdout.write(semilla({ lunes: argumento("lunes"), ahora: argumento("ahora") }).sql);
}
