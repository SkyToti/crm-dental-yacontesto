/**
 * Las pantallas del CRM que revisan los scripts de 1.7 (el recorrido, el contraste y Lighthouse): quién la ve y cómo se
 * llega a ella desde la página recién abierta, con su sesión ya puesta (sesiones.ts). Cada `ir` termina con la pantalla
 * quieta: lo que pidió a la base ya llegó y lo que crece desde su origen (0.55 s) ya creció.
 */
import type { Page } from "playwright";
import { esperarAgenda } from "../e2e/comun.ts";
import type { Quien } from "./sesiones.ts";

export interface Pantalla {
  id: string;
  nombre: string;
  /** null: sin sesión (la de entrar) */
  quien: Quien | null;
  ir: (p: Page, telefono: boolean) => Promise<void>;
}

export const PACIENTE_DEL_EXPEDIENTE = "Paciente del expediente (ficticio)";
/** El paciente de e2e:cobros (F2.4): sus presupuestos y sus cobros se quedan de corrida en corrida */
export const PACIENTE_DE_COBROS = "Paciente de cobros (ficticio)";

/** Lo que pidió a la base ya llegó, la letra ya cargó y lo que se mueve ya se detuvo */
export async function quieta(p: Page) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() => !document.querySelector("[aria-busy='true']"), null, { timeout: 20_000, polling: 100 });
  await p.waitForTimeout(800);
}

async function abrirPacientes(p: Page) {
  await esperarAgenda(p);
  await p.getByRole("button", { name: /^Pacientes/ }).first().click();
  await p.getByRole("dialog", { name: "Pacientes" }).waitFor();
  await p.locator("#pac-lista[aria-busy='false']").waitFor();
}

async function abrirExpediente(p: Page, pestana: string) {
  await abrirPacientes(p);
  await p.getByRole("combobox", { name: /Buscar paciente/ }).fill("Paciente del expediente");
  await p.locator(".pac-fila", { hasText: PACIENTE_DEL_EXPEDIENTE }).first().click();
  await p.locator(".pac-ficha", { hasText: PACIENTE_DEL_EXPEDIENTE }).waitFor();
  await p.getByRole("button", { name: "Expediente", exact: true }).click();
  await p.getByRole("heading", { name: PACIENTE_DEL_EXPEDIENTE, level: 1 }).waitFor();
  if (pestana !== "Notas") await p.getByRole("tab", { name: pestana }).click();
  await p.locator(".exp-cuenta").first().filter({ hasNotText: "Abriendo" }).waitFor().catch(() => undefined);
}

/** La cuenta del paciente de cobros (F2.4), ya leída */
async function abrirCuenta(p: Page) {
  await abrirPacientes(p);
  await p.getByRole("combobox", { name: /Buscar paciente/ }).fill("Paciente de cobros");
  await p.locator(".pac-fila", { hasText: PACIENTE_DE_COBROS }).first().click();
  await p.locator(".pac-ficha", { hasText: PACIENTE_DE_COBROS }).waitFor();
  await p.getByRole("button", { name: "Cuenta", exact: true }).click();
  const cuenta = p.getByRole("dialog", { name: PACIENTE_DE_COBROS });
  await cuenta.waitFor();
  await cuenta.locator(".cuenta-cuerpo[aria-busy='false']").waitFor();
  return cuenta;
}

/** La caja de la sucursal (F2.4: recepción y el dueño), ya leída */
async function abrirCaja(p: Page) {
  await esperarAgenda(p);
  await p.getByRole("button", { name: "Caja", exact: true }).click();
  const caja = p.locator(".pantalla.caja");
  await caja.waitFor();
  await caja.locator(".cuenta-cuerpo[aria-busy='false']").waitFor();
  return caja;
}

/** «Clínica» (F2.1, solo el dueño), en una de sus pestañas, ya leída */
async function abrirClinica(p: Page, pestana: string) {
  await esperarAgenda(p);
  await p.getByRole("button", { name: "Clínica", exact: true }).click();
  const dialogo = p.getByRole("dialog", { name: "Clínica", exact: true });
  await dialogo.waitFor();
  await dialogo.locator(".conf-cuerpo[aria-busy='false']").waitFor();
  await dialogo.getByRole("tab", { name: pestana, exact: true }).click();
  await dialogo.locator(".conf-panel").waitFor();
}

/** Un hueco del primer sillón donde no hay cita ni horario cerrado; si hoy no hay, el día siguiente */
async function clicEnHueco(p: Page) {
  for (let dia = 0; dia < 7; dia++) {
    const punto = await p.evaluate(() => {
      const carril = document.querySelector(".agenda-carril");
      if (!carril) return null;
      const r = carril.getBoundingClientRect();
      const y = r.top + r.height * 0.7;
      for (let f = 0.35; f <= 0.95; f += 0.05) {
        const x = r.left + r.width * f;
        const en = document.elementFromPoint(x, y);
        if (en && carril.contains(en) && !en.closest(".agenda-cita, .agenda-cerrado")) return { x, y };
      }
      return null;
    });
    if (punto) {
      await p.mouse.click(punto.x, punto.y);
      const nueva = p.getByRole("dialog", { name: "Nueva cita" });
      if (await nueva.waitFor({ timeout: 3000 }).then(() => true, () => false)) return;
    }
    await p.getByRole("button", { name: "Siguiente" }).click();
    await quieta(p);
  }
  throw new Error("En una semana no encontré un hueco libre en el primer sillón");
}

/** Abre una cita del día; si hoy no hay, la del día siguiente que tenga */
async function abrirUnaCita(p: Page) {
  for (let dia = 0; dia < 7; dia++) {
    const cita = p.locator("[data-cita]").first();
    if (await cita.isVisible()) {
      await cita.click();
      await p.locator(".agenda-ficha").first().waitFor();
      return;
    }
    await p.getByRole("button", { name: "Siguiente" }).click();
    await quieta(p);
  }
  throw new Error("En una semana no encontré una cita");
}

/** Abre una cita agendada (la que se puede cambiar) del día; si hoy no hay, la del día siguiente que tenga (la holgura) */
async function abrirUnaCitaAgendada(p: Page) {
  for (let dia = 0; dia < 7; dia++) {
    const cita = p.locator("[data-cita][data-estado='agendada']").first();
    if (await cita.isVisible()) {
      await cita.click();
      await p.locator(".agenda-ficha").first().waitFor();
      return;
    }
    await p.getByRole("button", { name: "Siguiente" }).click();
    await quieta(p);
  }
  throw new Error("En una semana no encontré una cita agendada");
}

export const PANTALLAS: Pantalla[] = [
  {
    id: "entrar",
    nombre: "Entrar",
    quien: null,
    ir: async (p) => void (await p.getByRole("heading", { name: /¿Quién eres\?|Entrar/ }).waitFor()),
  },
  { id: "agenda-dia", nombre: "Agenda · Día", quien: "norte", ir: (p) => esperarAgenda(p) },
  {
    id: "agenda-semana",
    nombre: "Agenda · Semana",
    quien: "norte",
    ir: async (p) => {
      await esperarAgenda(p);
      await p.getByRole("tab", { name: "Semana" }).click();
      await p.locator(".agenda-pagina[data-vista='semana']").waitFor();
    },
  },
  {
    id: "agenda-mes",
    nombre: "Agenda · Mes",
    quien: "norte",
    ir: async (p) => {
      await esperarAgenda(p);
      await p.getByRole("tab", { name: "Mes" }).click();
      await p.locator(".agenda-mes").waitFor();
    },
  },
  {
    id: "cita",
    nombre: "La ficha de una cita",
    quien: "norte",
    ir: async (p) => {
      await esperarAgenda(p);
      await abrirUnaCita(p);
    },
  },
  {
    // la holgura (CRM-H1): cambiarle el doctor o la sucursal desde su ficha (la dueña agenda en todas)
    id: "cita-cambiar",
    nombre: "Cambiar doctor o sucursal",
    quien: "duena",
    ir: async (p) => {
      await esperarAgenda(p);
      await abrirUnaCitaAgendada(p);
      await p.getByRole("button", { name: "Cambiar doctor o sucursal" }).click();
      await p.locator("form.agenda-cambiar").waitFor();
    },
  },
  {
    // F2.1: cancelar pregunta el motivo en la misma ficha (solo se abre la pregunta: no se cancela nada)
    id: "cita-cancelar",
    nombre: "Cancelar la cita (el motivo)",
    quien: "norte",
    ir: async (p) => {
      await esperarAgenda(p);
      await abrirUnaCitaAgendada(p);
      await p.locator("[data-accion-cita='cancelada']").first().click();
      await p.locator(".agenda-cancelar").waitFor();
    },
  },
  {
    id: "cita-nueva",
    nombre: "La cita nueva",
    quien: "norte",
    ir: async (p, telefono) => {
      await esperarAgenda(p);
      if (telefono) {
        await p.getByRole("button", { name: "Nueva cita" }).click();
        await p.getByRole("dialog", { name: "Nueva cita" }).waitFor();
      } else await clicEnHueco(p);
    },
  },
  { id: "pacientes", nombre: "Pacientes", quien: "norte", ir: abrirPacientes },
  {
    id: "paciente-ficha",
    nombre: "La ficha de un paciente",
    quien: "norte",
    ir: async (p) => {
      await abrirPacientes(p);
      await p.locator("#pac-lista .pac-fila").first().click();
      await p.locator(".pac-ficha[aria-busy='false']").waitFor();
    },
  },
  {
    id: "paciente-alta",
    nombre: "El alta de un paciente",
    quien: "norte",
    ir: async (p) => {
      await abrirPacientes(p);
      await p.getByRole("button", { name: "Nuevo paciente" }).click();
      await p.getByRole("form", { name: "Nuevo paciente" }).waitFor();
    },
  },
  {
    id: "importar",
    nombre: "Importar pacientes",
    quien: "duena",
    ir: async (p) => {
      await abrirPacientes(p);
      await p.getByRole("button", { name: "Importar" }).click();
      await p.getByRole("dialog", { name: "Importar pacientes" }).waitFor();
    },
  },
  {
    id: "personal",
    nombre: "Personal",
    quien: "duena",
    ir: async (p) => {
      await esperarAgenda(p);
      await p.getByRole("button", { name: /^Personal/ }).first().click();
      await p.getByRole("dialog", { name: "Personal" }).waitFor();
    },
  },
  {
    // la holgura (CRM-H1): el acceso de alguien del equipo, desplegado
    id: "personal-acceso",
    nombre: "Personal · Acceso",
    quien: "duena",
    ir: async (p) => {
      await esperarAgenda(p);
      await p.getByRole("button", { name: /^Personal/ }).first().click();
      await p.getByRole("dialog", { name: "Personal" }).waitFor();
      await p.locator(".equipo[aria-busy='false']").waitFor();
      await p.getByRole("button", { name: "Acceso de Recepción Norte (ficticia)", exact: true }).click();
      await p.locator(".persona-acceso").waitFor();
    },
  },
  {
    id: "bitacora",
    nombre: "Bitácora",
    quien: "duena",
    ir: async (p) => {
      await esperarAgenda(p);
      await p.getByRole("button", { name: /^Bitácora/ }).first().click();
      await p.getByRole("dialog", { name: "Bitácora" }).waitFor();
      await p.locator(".bit-lista[aria-busy='false']").waitFor();
    },
  },
  {
    // F2.5: el tablero de la semana, solo del dueño
    id: "tablero",
    nombre: "Tablero",
    quien: "duena",
    ir: async (p) => {
      await esperarAgenda(p);
      await p.getByRole("button", { name: /^Tablero/ }).first().click();
      await p.getByRole("dialog", { name: "Tablero" }).waitFor();
      await p.locator(".tablero[aria-busy='false'] .tab-mosaico").waitFor();
    },
  },
  {
    id: "elegir-sucursal",
    nombre: "¿Dónde trabajas hoy?",
    quien: "duena",
    ir: async (p) => {
      await esperarAgenda(p);
      await p.locator(".inicio-clinica").click();
      await p.getByRole("dialog", { name: "¿Dónde trabajas hoy?" }).waitFor();
    },
  },
  // F2.1: «Clínica», la dueña en cada pestaña
  { id: "clinica-sucursales", nombre: "Clínica · Sucursales", quien: "duena", ir: (p) => abrirClinica(p, "Sucursales") },
  { id: "clinica-horarios", nombre: "Clínica · Horarios", quien: "duena", ir: (p) => abrirClinica(p, "Horarios") },
  { id: "clinica-por-fecha", nombre: "Clínica · Días cerrados y abiertos", quien: "duena", ir: (p) => abrirClinica(p, "Días cerrados y abiertos") },
  { id: "clinica-servicios", nombre: "Clínica · Servicios", quien: "duena", ir: (p) => abrirClinica(p, "Servicios") },
  { id: "clinica-sillones", nombre: "Clínica · Sillones", quien: "duena", ir: (p) => abrirClinica(p, "Sillones") },
  { id: "clinica-aviso", nombre: "Clínica · Aviso de privacidad", quien: "duena", ir: (p) => abrirClinica(p, "Aviso de privacidad") },
  { id: "expediente-notas", nombre: "Expediente · Notas", quien: "ruiz", ir: (p) => abrirExpediente(p, "Notas") },
  { id: "expediente-historia", nombre: "Expediente · Historia clínica", quien: "ruiz", ir: (p) => abrirExpediente(p, "Historia clínica") },
  { id: "expediente-odontograma", nombre: "Expediente · Odontograma", quien: "ruiz", ir: (p) => abrirExpediente(p, "Odontograma") },
  { id: "expediente-consentimientos", nombre: "Expediente · Consentimientos", quien: "ruiz", ir: (p) => abrirExpediente(p, "Consentimientos") },
  { id: "quien-lo-abrio", nombre: "Expediente · Quién lo abrió", quien: "duena", ir: (p) => abrirExpediente(p, "Quién lo abrió") },
  // F2.4: la cuenta de un paciente (sus presupuestos y sus cobros) y la caja de la sucursal
  { id: "cuenta", nombre: "Cuenta del paciente", quien: "norte", ir: async (p) => void (await abrirCuenta(p)) },
  {
    id: "cuenta-presupuesto",
    nombre: "Cuenta · Un presupuesto aceptado",
    quien: "norte",
    ir: async (p) => {
      const cuenta = await abrirCuenta(p);
      await cuenta.locator(".exp-fila", { hasText: "Aceptado" }).first().click();
      await cuenta.locator(".presupuesto-firma img").waitFor();
    },
  },
  {
    id: "cuenta-armar",
    nombre: "Cuenta · Armar un presupuesto",
    quien: "ferrer",
    ir: async (p) => {
      const cuenta = await abrirCuenta(p);
      await cuenta.getByRole("button", { name: "Nuevo presupuesto", exact: true }).click();
      await cuenta.getByRole("form", { name: "Nuevo presupuesto" }).waitFor();
    },
  },
  {
    id: "cuenta-cobrar",
    nombre: "Cuenta · Cobrar",
    quien: "norte",
    ir: async (p) => {
      const cuenta = await abrirCuenta(p);
      await cuenta.getByRole("button", { name: "Cobrar", exact: true }).click();
      await cuenta.getByRole("form", { name: "Cobrar" }).waitFor();
    },
  },
  {
    id: "cuenta-recibo",
    nombre: "Cuenta · Un recibo",
    quien: "norte",
    ir: async (p) => {
      const cuenta = await abrirCuenta(p);
      await cuenta.locator(".exp-fila", { hasText: "$500.00 en efectivo" }).first().click();
      await cuenta.locator(".recibo").waitFor();
    },
  },
  { id: "caja", nombre: "Caja", quien: "norte", ir: async (p) => void (await abrirCaja(p)) },
  {
    id: "caja-corte",
    nombre: "Caja · Un corte cerrado",
    quien: "norte",
    ir: async (p) => {
      const caja = await abrirCaja(p);
      await caja.getByRole("list", { name: "Cortes anteriores" }).locator(".exp-fila").first().click();
      await caja.locator(".corte-resultado").waitFor();
    },
  },
];

/** `--solo agenda,expediente`: solo las pantallas cuyo id empieza con alguno de esos textos */
export function pantallasPedidas(argv = process.argv): Pantalla[] {
  const i = argv.indexOf("--solo");
  if (i < 0) return PANTALLAS;
  const textos = (argv[i + 1] ?? "").split(",");
  return PANTALLAS.filter((s) => textos.some((t) => s.id.startsWith(t)));
}
