/**
 * El bot de verdad (../recepcionista-ia-whatsapp), en local, para las pruebas que agendan por WhatsApp:
 * whatsapp.e2e.ts (1.5) y dia.e2e.ts (1.7, el guion del día). Usa el modelo de verdad (centavos de Anthropic): por eso
 * esas dos no van en `e2e`. Necesita al lado el repo del bot con su npm install y una llave de Anthropic que funcione en
 * su .env.
 *
 * Del .env del bot solo se toma la llave de Anthropic: arranca sin WhatsApp (sus respuestas salen en su registro y no se
 * manda nada), sin Supabase (la conversación vive en memoria) y sin Google, con CRM_URL apuntando al CRM que se prueba
 * (el de la PC o la vista previa) y su CRM_LLAVE. Su config sale del catálogo del CRM; desde F2.2 el bot ya no se fía de
 * él: en cada mensaje vuelve a pedir al CRM los servicios, los precios y el horario (e2e:whatsapp le pone a propósito
 * otro precio para verlo). Los mensajes del paciente se mandan con `scripts/simulate.ts` del bot, como los mandaría
 * WhatsApp, y con `--de` desde otro número.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lunesDe, masDias } from "@crm/dominio/agenda";
import { DOMINIO_DEL_ASISTENTE } from "@crm/dominio/llave";
import type { Nube } from "@crm/db/semilla/nube";
import { EMPRESA_EJEMPLO } from "@crm/db/semilla/semilla";

const BOT = fileURLToPath(new URL("../../../../recepcionista-ia-whatsapp/", import.meta.url));
const EMPRESA = `empresa_id=eq.${EMPRESA_EJEMPLO}`;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** El jueves de dentro de 3 semanas, donde agenda el bot: en Norte solo atiende Solís (de 10 a 18) */
export function juevesDelBot(hoy: string): { dia: string; dicho: string } {
  const dia = masDias(lunesDe(masDias(hoy, 21)), 3);
  return { dia, dicho: `jueves ${Number(dia.slice(8))} de ${MESES[Number(dia.slice(5, 7)) - 1]}` };
}

/** La llave de Anthropic del .env del bot, sin imprimirla nunca. Antes de empezar se prueba que sirva */
export async function llaveDeAnthropic(): Promise<string> {
  const renglon = readFileSync(`${BOT}.env`, "utf8")
    .split(/\r?\n/)
    .find((r) => r.startsWith("ANTHROPIC_API_KEY="));
  const llave = renglon?.slice("ANTHROPIC_API_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
  if (!llave) throw new Error("El .env del bot no trae ANTHROPIC_API_KEY");
  const sondeo = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": llave, "anthropic-version": "2023-06-01" } });
  if (sondeo.status !== 200) throw new Error(`La llave de Anthropic del .env del bot no sirve (${sondeo.status}): pega una que funcione`);
  return llave;
}

/** Las cuentas de asistente de las corridas anteriores se van, con sus citas y sus pre-registros */
export async function quitarAsistentesViejos(n: Nube) {
  const viejas = (await n.auth.usuarios()).filter((u) => u.email?.endsWith(`@${DOMINIO_DEL_ASISTENTE}`)).map((u) => u.id);
  if (viejas.length === 0) return;
  const lista = viejas.join(",");
  const pre = await n.leer<{ id: string }>("pacientes", `select=id&${EMPRESA}&creado_por=in.(${lista})`);
  await n.borrar("citas", `${EMPRESA}&creada_por=in.(${lista})`);
  if (pre.length > 0) {
    await n.borrar("citas", `${EMPRESA}&paciente_id=in.(${pre.map((p) => p.id).join(",")})`);
    await n.borrar("pacientes", `${EMPRESA}&id=in.(${pre.map((p) => p.id).join(",")})`);
  }
  for (const id of viejas) await n.auth.borrar(id);
}

/** El config del bot, con el catálogo del CRM: si los nombres no cuadran, la cita entra sin servicio */
export async function configDelBot(n: Nube, zona: string) {
  const servicios = await n.leer<{ nombre: string; duracion_min: number; precio: number }>("servicios", `select=nombre,duracion_min,precio&${EMPRESA}&activo=eq.true&order=nombre`);
  return {
    clinicName: "Clínica Dental Ejemplo (ficticia)",
    tone: "cálido, cercano y profesional; tutea al paciente",
    location: "Sucursal Norte (ficticia)",
    timezone: zona,
    hours: { lunes_a_viernes: "9:00 - 18:00", sabado: "9:00 - 14:00", domingo: "cerrado" },
    minAdvanceHours: 2,
    services: servicios.map((s) => ({ name: s.nombre, price: `$${s.precio} MXN`, durationMin: s.duracion_min })),
    faqs: [],
    bookingPolicy: "Para agendar se necesita el nombre del paciente, el servicio y el día y la hora.",
    fallbackToHuman: "Te comunico con el equipo de la clínica.",
  };
}

/** El entorno del bot: lo de la máquina, sin nada de WhatsApp, Twilio, Supabase, Google ni del CRM; más lo nuestro */
function entornoDelBot(extra: Record<string, string>): NodeJS.ProcessEnv {
  const limpio = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(WHATSAPP_|TWILIO_|SUPABASE_|VITE_|GOOGLE_|CRM_|ANTHROPIC_|CLINIC_|RAILWAY_)/.test(k)));
  return { ...limpio, ...extra };
}

export interface Bot {
  /** todo lo que el bot escribió en su registro */
  registro: string[];
  /** ¿arrancó escuchando y sin errores? */
  arranco: boolean;
  sinErrores: boolean;
  /**
   * Manda los mensajes del paciente uno por uno, imprime cada respuesta y para en cuanto `listo` dice que sí. Devuelve
   * lo que contestó el bot a cada uno. Con `de`, desde otro número (otra conversación; F2.2): el de siempre es el de
   * `npm run simulate`
   */
  conversar(textos: string[], listo: () => Promise<boolean>, de?: string): Promise<string[]>;
  /** cuántas veces contestó el modelo (cada vuelta deja «📊 Tokens» en el registro) */
  vueltas(): number;
  detener(): void;
}

/** La respuesta del bot que empieza después del renglón `desde` de su registro: el texto entre comillas, completo */
function respuestaDesde(registro: string[], desde: number): string | null {
  const i = registro.findIndex((r, k) => k >= desde && r.includes("[SIMULACIÓN] Respuesta"));
  if (i < 0) return null;
  const renglones: string[] = [];
  for (let k = i + 1; k < registro.length; k++) {
    renglones.push(registro[k]!);
    if (/"\s*$/.test(registro[k]!)) break;
  }
  return renglones.join(" ").trim().replace(/^"|"$/g, "");
}

export async function arrancarBot(o: { crm: string; llave: string; anthropic: string; puerto: number; config: object }): Promise<Bot> {
  const vacio = fileURLToPath(new URL("../../../.pruebas/bot-sin-env", import.meta.url));
  writeFileSync(vacio, "# vacío: el bot de la prueba no lee el .env de verdad (ahí están el token de WhatsApp y el Supabase del demo)\n");
  const registro: string[] = [];
  const proceso: ChildProcess = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: BOT,
    env: entornoDelBot({
      DOTENV_CONFIG_PATH: vacio,
      PORT: String(o.puerto),
      ANTHROPIC_API_KEY: o.anthropic,
      CLINIC_CONFIG_JSON: JSON.stringify(o.config),
      CRM_URL: o.crm,
      CRM_LLAVE: o.llave,
    }),
  });
  proceso.stdout?.on("data", (d: Buffer) => registro.push(...d.toString().split(/\r?\n/)));
  proceso.stderr?.on("data", (d: Buffer) => registro.push(...d.toString().split(/\r?\n/)));
  for (let i = 0; i < 60 && !registro.some((r) => r.includes("Recepcionista IA escuchando")); i++) await espera(500);

  return {
    registro,
    arranco: registro.some((r) => r.includes("Recepcionista IA escuchando")),
    sinErrores: !registro.some((r) => /\[CRM\]|🔴/.test(r)),
    async conversar(textos, listo, de) {
      const respuestas: string[] = [];
      for (const texto of textos) {
        const antes = registro.length;
        const argumentos = ["--import", "tsx", "scripts/simulate.ts", ...(de ? ["--de", de] : []), texto];
        const simulate = spawn(process.execPath, argumentos, { cwd: BOT, env: entornoDelBot({ PORT: String(o.puerto) }) });
        await new Promise((fin) => simulate.on("close", fin));
        console.log(`   👤 ${texto}`);
        // La respuesta del bot sale en su registro (modo simulación: no se manda nada)
        for (let i = 0; i < 120 && !registro.slice(antes).some((r) => r.includes("[SIMULACIÓN] Respuesta")); i++) await espera(500);
        await espera(200); // el texto puede llegar un instante después que su encabezado
        const respuesta = respuestaDesde(registro, antes);
        respuestas.push(respuesta ?? "");
        console.log(`   🤖 ${respuesta ?? "(sin respuesta)"}`);
        if (await listo()) break;
      }
      return respuestas;
    },
    vueltas: () => registro.filter((r) => /📊 Tokens/.test(r)).length,
    detener: () => proceso.kill(),
  };
}
