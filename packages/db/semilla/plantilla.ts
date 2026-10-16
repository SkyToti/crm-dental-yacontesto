/**
 * La plantilla de una clínica nueva, en Excel (F2.0; docs/decisiones/0013): la que YaContesto le manda a la clínica para que
 * la llene, y la «Clínica Piloto Ficticia», con la que se ensaya el alta en el proyecto de desarrollo.
 *
 *   node packages/db/semilla/plantilla.ts --vacia <ruta.xlsx>    → la plantilla en blanco, con sus instrucciones
 *   node packages/db/semilla/plantilla.ts --piloto <ruta.xlsx>   → la clínica ficticia, llena
 *
 * Las hojas y sus títulos son los de @crm/dominio/plantilla, con los que se lee. La piloto va marcada como ficticia: su
 * nombre, los correos @piloto.ejemplo.test (dominio reservado, RFC 2606), las cédulas 00001NN y el aviso en un dominio
 * .example. Sus precios son de ejemplo, no de mercado. Las horas van como las guarda Excel: la fracción del día.
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { escribirLibro, type Celda } from "@crm/dominio/hojas";
import { ENCABEZADOS, HOJAS, type Hoja } from "@crm/dominio/plantilla";

export type DatosDePlantilla = Record<Hoja, Celda[][]>;

/** Una hora como la guarda Excel: la fracción del día */
const hora = (h: number, m = 0) => (h * 60 + m) / 1440;

export const PILOTO_FICTICIO: DatosDePlantilla = {
  Clínica: [["Clínica Piloto Ficticia", "https://clinica-piloto-ficticia.example/aviso-de-privacidad"]],
  Sucursales: [
    ["Matriz", "Centro"],
    ["Cancún", "Sureste"],
  ],
  Sillones: [
    ["Matriz", "Sillón 1"],
    ["Matriz", "Sillón 2"],
    ["Cancún", "Sillón 1"],
  ],
  Servicios: [
    ["Valoración", 30, 350],
    ["Limpieza", 45, 650],
    ["Resina", 45, 900],
    ["Extracción", 60, 1100],
    ["Endodoncia", 90, 3800],
    ["Ajuste de brackets", 30, 650],
  ],
  Doctores: [
    ["Dra. Lucía Piloto Ficticia", "0000101", "Odontología general", "dra.lucia@piloto.ejemplo.test"],
    // también es dueño: entra con su cuenta de dueño, ligada a esta ficha
    ["Dr. Ramón Piloto Ficticio", "0000102", "Endodoncia", "ramon@piloto.ejemplo.test"],
    // viene los sábados y no entra al CRM: su agenda existe, sin cuenta
    ["Dra. Inés Invitada Ficticia", "0000103", "Ortodoncia", null],
  ],
  Horarios: [
    ["Dra. Lucía Piloto Ficticia", "Matriz", "lunes a viernes", hora(9), hora(14)],
    ["Dra. Lucía Piloto Ficticia", "Matriz", "lunes a viernes", hora(16), hora(19)],
    ["Dr. Ramón Piloto Ficticio", "Cancún", "martes y jueves", hora(10), hora(18)],
    ["Dr. Ramón Piloto Ficticio", "Matriz", "lunes, miércoles y viernes", hora(15), hora(20)],
    ["Dra. Inés Invitada Ficticia", "Matriz", "sábado", hora(9), hora(13)],
  ],
  Personal: [
    ["Ramón Piloto (ficticio)", "ramon@piloto.ejemplo.test", "Dueño", null],
    ["Marta Administradora (ficticia)", "marta@piloto.ejemplo.test", "Dueña", null],
    ["Recepción Matriz (ficticia)", "recepcion.matriz@piloto.ejemplo.test", "Recepción", "Matriz"],
  ],
};

const INSTRUCCIONES = [
  "Plantilla de alta de una clínica · CRM de YaContesto",
  "",
  "Cómo se llena",
  "• Una hoja por tema y un renglón por cosa. Los títulos de la primera fila no se cambian.",
  "• Clínica: un solo renglón, con el nombre y el enlace (https) al aviso de privacidad integral de la clínica. Sin aviso no se instala: la ley lo pide para recabar datos personales.",
  "• Sucursales: una por renglón. Zona horaria: Centro (casi todo el país; si va vacía, es esta), Sureste (Quintana Roo), Pacífico (Sinaloa, Nayarit y Baja California Sur), Sonora o Noroeste (Baja California).",
  "• Sillones: uno por renglón, con su sucursal escrita como en la hoja Sucursales.",
  "• Servicios: el nombre, la duración en minutos y el precio en pesos (por ejemplo, 30 y 600).",
  "• Doctores: el nombre como se le dice al paciente, la cédula profesional, la especialidad y el correo si va a entrar al CRM. Sin correo, su agenda existe pero no entra.",
  "• Si la cédula empieza con cero, se escribe con un apóstrofo antes ('0123456): si no, Excel le quita los ceros.",
  "• Horarios: un renglón por doctor, sucursal y turno. Días: «lunes a viernes», «martes y jueves» o «sábado». Horas: 9:00, 14:30 o 2 pm. Un turno partido son dos renglones.",
  "• Personal: al menos dos dueños (si uno pierde su acceso, el otro se lo restablece) y recepción con su sucursal: una, varias separadas por coma, o «todas». Un doctor que también es dueño va aquí como dueño y en Doctores con el mismo correo.",
  "• Las contraseñas no van en esta hoja: cada persona recibe una temporal el día de la instalación y la cambia al entrar.",
  "• Los pacientes tampoco: se importan después desde el CRM, con su propio archivo.",
];

const ANCHOS: Record<Hoja, number[]> = {
  Clínica: [36, 64],
  Sucursales: [24, 22],
  Sillones: [24, 18],
  Servicios: [32, 20, 16],
  Doctores: [34, 20, 26, 36],
  Horarios: [34, 20, 30, 10, 10],
  Personal: [34, 38, 28, 30],
};

/** El libro de la plantilla: las instrucciones y una hoja por tema; en blanco (null) o con estos datos */
export function libroDePlantilla(datos: DatosDePlantilla | null): Promise<Uint8Array> {
  return escribirLibro([
    { nombre: "Instrucciones", filas: INSTRUCCIONES.map((t) => [t || null]), encabezado: false, anchos: [150] },
    ...HOJAS.map((hoja) => ({
      nombre: hoja,
      filas: [ENCABEZADOS[hoja], ...(datos?.[hoja] ?? [])],
      anchos: ANCHOS[hoja],
      ...(hoja === "Horarios" && { horas: [3, 4] }),
    })),
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.findIndex((a) => a === "--vacia" || a === "--piloto");
  const ruta = i >= 0 ? process.argv[i + 1] : undefined;
  if (!ruta) {
    console.error("Uso: node packages/db/semilla/plantilla.ts --vacia <ruta.xlsx>   |   --piloto <ruta.xlsx>");
    process.exitCode = 1;
  } else {
    const piloto = process.argv[i] === "--piloto";
    writeFileSync(ruta, await libroDePlantilla(piloto ? PILOTO_FICTICIO : null));
    console.log(piloto ? `La Clínica Piloto Ficticia, en ${ruta}.` : `La plantilla en blanco, en ${ruta}.`);
  }
}
