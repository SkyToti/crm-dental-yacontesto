import { describe, expect, it } from "vitest";
import { escribirLibro, type Celda } from "./hojas";
import {
  avisoDePrivacidadValido,
  cuentasDe,
  diasDe,
  duracionDe,
  ENCABEZADOS,
  horaDe,
  leerPlantilla,
  precioDe,
  zonaDe,
  type Hoja,
} from "./plantilla";

type Datos = Partial<Record<Hoja, Celda[][]>>;

/** Un libro como la plantilla: las instrucciones (que no se leen) y cada hoja con su encabezado y estos renglones */
const libro = (datos: Datos, encabezados: Partial<Record<Hoja, string[]>> = {}) =>
  escribirLibro([
    { nombre: "Instrucciones", filas: [["Esto no se lee."]], encabezado: false },
    ...(Object.entries(datos) as [Hoja, Celda[][]][]).map(([nombre, filas]) => ({
      nombre,
      filas: [encabezados[nombre] ?? ENCABEZADOS[nombre], ...filas],
    })),
  ]);

// Una clínica chica, bien llenada como la llenaría una persona (ficticia): horas de Excel y escritas, mayúsculas
// distintas, el precio con signo y comas, un doctor que también es dueño y otro sin cuenta
const BIEN: Datos = {
  Clínica: [["Clínica Prueba (ficticia)", "https://clinica-prueba.example/aviso-de-privacidad"]],
  Sucursales: [["Centro", "Centro"], ["Playa", "America/Cancun"]],
  Sillones: [["Centro", "Sillón 1"], ["Centro", "Sillón 2"], ["Playa", "Sillón 1"]],
  Servicios: [["Valoración", 30, 300], ["Limpieza", "45 min", "$1,200.50"]],
  Doctores: [
    ["Dra. Ana Prueba (ficticia)", "0000201", "Odontología general", "ana@prueba.ejemplo.test"],
    ["Dr. Beto Prueba (ficticio)", 7654321, "Endodoncia", "DUENO@prueba.ejemplo.test"],
    ["Dr. Ciro Invitado (ficticio)", null, null, null],
  ],
  Horarios: [
    ["Dra. Ana Prueba (ficticia)", "Centro", "lunes a viernes", 0.375, 0.5833333333333334], // 9:00 a 14:00, como lo guarda Excel
    ["Dra. Ana Prueba (ficticia)", "Centro", "lunes a viernes", "16:00", "19:00"], // el turno partido, otro renglón
    ["dr. beto prueba (ficticio)", "playa", "Martes y Jueves", 9, "2 pm"],
    ["Dr. Ciro Invitado (ficticio)", "Centro", "sáb", "09:00", "13:00"],
  ],
  Personal: [
    ["Beto Prueba (ficticio)", "dueno@prueba.ejemplo.test", "Dueño", null],
    ["Carmen Prueba (ficticia)", "carmen@prueba.ejemplo.test", "dueña", null],
    ["Recepción Centro (ficticia)", "recepcion@prueba.ejemplo.test", "Recepción", "Centro"],
  ],
};

describe("la plantilla de una clínica nueva (F2.0)", () => {
  it("bien llenada: sale todo normalizado, con las cuentas que se crearán y sin errores", async () => {
    const r = await leerPlantilla(await libro(BIEN));
    if (!r.ok) throw new Error(r.errores.join("\n"));
    const p = r.plantilla;
    expect(p.clinica).toEqual({ nombre: "Clínica Prueba (ficticia)", aviso: "https://clinica-prueba.example/aviso-de-privacidad" });
    expect(p.sucursales).toEqual([
      { nombre: "Centro", zona: "America/Mexico_City" },
      { nombre: "Playa", zona: "America/Cancun" },
    ]);
    expect(p.sillones).toEqual([
      { sucursal: "Centro", nombre: "Sillón 1" },
      { sucursal: "Centro", nombre: "Sillón 2" },
      { sucursal: "Playa", nombre: "Sillón 1" },
    ]);
    expect(p.servicios).toEqual([
      { nombre: "Valoración", duracion: 30, precio: 300 },
      { nombre: "Limpieza", duracion: 45, precio: 1200.5 },
    ]);
    expect(p.doctores).toEqual([
      { nombre: "Dra. Ana Prueba (ficticia)", cedula: "0000201", especialidad: "Odontología general", correo: "ana@prueba.ejemplo.test" },
      { nombre: "Dr. Beto Prueba (ficticio)", cedula: "7654321", especialidad: "Endodoncia", correo: "dueno@prueba.ejemplo.test" },
      { nombre: "Dr. Ciro Invitado (ficticio)", cedula: null, especialidad: null, correo: null },
    ]);
    // un renglón por doctor, sucursal, día y turno, con los nombres como en sus hojas
    expect(p.horarios).toHaveLength(13);
    expect(p.horarios.slice(0, 2)).toEqual([
      { doctor: "Dra. Ana Prueba (ficticia)", sucursal: "Centro", dia: 1, abre: "09:00", cierra: "14:00" },
      { doctor: "Dra. Ana Prueba (ficticia)", sucursal: "Centro", dia: 2, abre: "09:00", cierra: "14:00" },
    ]);
    expect(p.horarios).toContainEqual({ doctor: "Dra. Ana Prueba (ficticia)", sucursal: "Centro", dia: 5, abre: "16:00", cierra: "19:00" });
    expect(p.horarios.slice(10)).toEqual([
      { doctor: "Dr. Beto Prueba (ficticio)", sucursal: "Playa", dia: 2, abre: "09:00", cierra: "14:00" },
      { doctor: "Dr. Beto Prueba (ficticio)", sucursal: "Playa", dia: 4, abre: "09:00", cierra: "14:00" },
      { doctor: "Dr. Ciro Invitado (ficticio)", sucursal: "Centro", dia: 6, abre: "09:00", cierra: "13:00" },
    ]);
    expect(p.personal).toEqual([
      { nombre: "Beto Prueba (ficticio)", correo: "dueno@prueba.ejemplo.test", puesto: "dueno", sucursales: [] },
      { nombre: "Carmen Prueba (ficticia)", correo: "carmen@prueba.ejemplo.test", puesto: "dueno", sucursales: [] },
      { nombre: "Recepción Centro (ficticia)", correo: "recepcion@prueba.ejemplo.test", puesto: "recepcion", sucursales: ["Centro"] },
    ]);

    // Las cuentas: los dueños y recepción, y los doctores con correo propio, con las sucursales de sus horarios. El doctor
    // que también es dueño entra con su cuenta de dueño, ligada a su ficha (la matriz 0005: así escribe en el expediente)
    expect(cuentasDe(p)).toEqual([
      { correo: "dueno@prueba.ejemplo.test", nombre: "Beto Prueba (ficticio)", puesto: "dueno", sucursales: [], doctor: "Dr. Beto Prueba (ficticio)" },
      { correo: "carmen@prueba.ejemplo.test", nombre: "Carmen Prueba (ficticia)", puesto: "dueno", sucursales: [], doctor: null },
      { correo: "recepcion@prueba.ejemplo.test", nombre: "Recepción Centro (ficticia)", puesto: "recepcion", sucursales: ["Centro"], doctor: null },
      { correo: "ana@prueba.ejemplo.test", nombre: "Dra. Ana Prueba (ficticia)", puesto: "doctor", sucursales: ["Centro"], doctor: "Dra. Ana Prueba (ficticia)" },
    ]);
    expect(r.avisos).toEqual([
      "Doctores, renglón 4: Dr. Ciro Invitado (ficticio) no tiene correo: su ficha se crea, pero no entra al CRM.",
      "Doctores, renglón 3: Dr. Beto Prueba (ficticio) entra con la cuenta de dueño de Beto Prueba (ficticio), ligada a su ficha.",
    ]);
  });

  it("dice todos los errores de un jalón, cada uno con su hoja, su renglón y su columna", async () => {
    const r = await leerPlantilla(
      await libro({
        Clínica: [["", "http://clinica.example/aviso"]],
        Sucursales: [["Centro", "Centro"], ["centro", null], ["Norte", "Marte/Olimpo"]],
        Sillones: [["Sur", "Sillón 1"], ["Centro", "Sillón 1"], ["Centro", "sillón 1"]],
        Servicios: [["Limpieza", 3, 600], ["Resina", 45, -5], ["Corona", 60, "1.200,50"], ["limpieza", 30, 500]],
        Doctores: [
          ["", "123", null, null],
          ["Dra. Uno (ficticia)", "12-34", null, "no-es-correo"],
          ["Dra. Dos (ficticia)", null, null, "uno@x.ejemplo.test"],
        ],
        Horarios: [
          ["Dr. Fantasma (ficticio)", "Centro", "lunes", "09:00", "14:00"],
          ["Dra. Dos (ficticia)", "Centro", "lunes a viernes", "14:00", "09:00"],
          ["Dra. Dos (ficticia)", "Centro", "lunes", "08:00", "10:00"],
          ["Dra. Dos (ficticia)", "Norte", "lunes", "09:30", "11:00"],
          ["Dra. Dos (ficticia)", "Centro", "lunes a festivo", "16:00", "18:00"],
          ["Dra. Dos (ficticia)", "Centro", "martes", "25:00", "26:00"],
        ],
        Personal: [
          ["Dueña Única (ficticia)", "duena@x.ejemplo.test", "Dueña", null],
          ["Recepción (ficticia)", "UNO@x.ejemplo.test", "Recepción", "Centro, Luna"],
          ["Otra Recepción (ficticia)", "otra@x.ejemplo.test", "recepción", null],
          ["Dr. Colado (ficticio)", "colado@x.ejemplo.test", "doctor", "Centro"],
        ],
      }),
    );
    expect(r.ok).toBe(false);
    expect(r.errores).toEqual([
      "Clínica, renglón 2 (Nombre de la clínica): falta el nombre de la clínica.",
      "Clínica, renglón 2 (Aviso de privacidad): el enlace debe empezar con https:// y estar completo, sin espacios (dice «http://clinica.example/aviso»).",
      "Sucursales, renglón 3 (Sucursal): «centro» ya está en el renglón 2.",
      "Sucursales, renglón 4 (Zona horaria): no conozco la zona «Marte/Olimpo»: escribe Centro, Sureste, Pacífico, Sonora o Noroeste.",
      "Sillones, renglón 2 (Sucursal): no hay ninguna sucursal «Sur» en la hoja Sucursales.",
      "Sillones, renglón 4 (Sillón): «sillón 1» ya está en Centro (renglón 3).",
      "Sillones: la sucursal Norte no tiene ningún sillón.",
      "Servicios, renglón 2 (Duración): va de 5 a 720 minutos (dice 3).",
      "Servicios, renglón 3 (Precio): no puede ser negativo (dice -5).",
      "Servicios, renglón 4 (Precio): no entiendo «1.200,50» como precio: escríbelo como 1200.50.",
      "Servicios, renglón 5 (Servicio): «limpieza» ya está en el renglón 2.",
      "Doctores, renglón 2 (Nombre): falta el nombre del doctor.",
      "Doctores, renglón 3 (Cédula profesional): lleva solo números (dice «12-34»).",
      "Doctores, renglón 3 (Correo): «no-es-correo» no es un correo válido.",
      "Horarios, renglón 2 (Doctor): no hay ningún doctor «Dr. Fantasma (ficticio)» en la hoja Doctores.",
      "Horarios, renglón 3 (Cierra): la hora de cierre (09:00) debe ser después de la de apertura (14:00).",
      "Horarios, renglón 5: Dra. Dos (ficticia) ya atiende el lunes de 08:00 a 10:00 (renglón 4); un doctor no está en dos lugares a la vez.",
      "Horarios, renglón 6 (Días): no entiendo «festivo» como día: escribe, por ejemplo, «lunes a viernes» o «martes y jueves».",
      "Horarios, renglón 7 (Abre): no entiendo «25:00» como hora: escríbela como 09:00 o 16:30.",
      "Horarios, renglón 7 (Cierra): no entiendo «26:00» como hora: escríbela como 09:00 o 16:30.",
      "Personal, renglón 3 (Correo): uno@x.ejemplo.test ya es el correo de Dra. Dos (ficticia), en Doctores: solo un dueño puede ser también doctor.",
      "Personal, renglón 3 (Sucursales): no hay ninguna sucursal «Luna» en la hoja Sucursales.",
      "Personal, renglón 4 (Sucursales): falta su sucursal: escribe una, varias separadas por coma, o «todas».",
      "Personal, renglón 5 (Puesto): es «dueño» o «recepción»; los doctores van en la hoja Doctores.",
      "Personal: hacen falta al menos dos dueños (hay 1), para que nadie se quede fuera si uno pierde su acceso.",
    ]);
  });

  it("un doctor que entra al CRM sin horario no tendría sucursal: eso también es error", async () => {
    const r = await leerPlantilla(await libro({ ...BIEN, Horarios: BIEN.Horarios!.slice(2) }));
    expect(r.errores).toEqual([
      "Doctores, renglón 2: Dra. Ana Prueba (ficticia) entra al CRM pero no tiene horario: no tendría ninguna sucursal.",
    ]);
  });

  it("si falta una hoja o una columna, lo dice primero, sin revisar renglones", async () => {
    const { Horarios: _, ...sinHorarios } = BIEN;
    const r = await leerPlantilla(await libro(sinHorarios, { Servicios: ["Servicio", "Duración (minutos)", "Costo"] }));
    expect(r.errores).toEqual(["Servicios: falta la columna «Precio (pesos)».", "Falta la hoja «Horarios»."]);
  });

  it("reconoce los títulos aunque cambien las mayúsculas, los acentos o lo que va entre paréntesis", async () => {
    const r = await leerPlantilla(await libro(BIEN, { Servicios: ["servicio", "DURACION", "precio (con IVA)"] }));
    expect(r.ok).toBe(true);
  });

  it("un archivo que no es la hoja de Excel lo dice", async () => {
    const r = await leerPlantilla(new TextEncoder().encode("Nombre,Correo\n"));
    expect(r.errores).toEqual(["La plantilla no es un archivo de Excel (.xlsx). Ábrela en Excel o en Google Sheets y guárdala como .xlsx."]);
  });
});

describe("lo que escribe una persona en cada celda", () => {
  it("los días: nombres, abreviaturas, «a» y «y»", () => {
    expect(diasDe("lunes a viernes")).toEqual({ dias: [1, 2, 3, 4, 5] });
    expect(diasDe("Martes y Jueves")).toEqual({ dias: [2, 4] });
    expect(diasDe("sáb")).toEqual({ dias: [6] });
    expect(diasDe("lun-vie")).toEqual({ dias: [1, 2, 3, 4, 5] });
    expect(diasDe("de lunes a sábado")).toEqual({ dias: [1, 2, 3, 4, 5, 6] });
    expect(diasDe("mié., vie, domingo")).toEqual({ dias: [3, 5, 7] });
    expect(diasDe("lunes, lunes y martes")).toEqual({ dias: [1, 2] });
    expect(diasDe("viernes a lunes")).toEqual({ error: "«viernes a lunes» va al revés: escribe «lunes a viernes»" });
    expect(diasDe("")).toEqual({ error: "faltan los días" });
    expect(diasDe("festivo")).toEqual({ error: "no entiendo «festivo» como día" });
  });

  it("las horas: la fracción del día de Excel, o escritas", () => {
    expect(horaDe(0.375)).toBe("09:00");
    expect(horaDe(0.5833333333333334)).toBe("14:00");
    expect(horaDe(0.7708333333333334)).toBe("18:30");
    expect(horaDe(9)).toBe("09:00");
    expect(horaDe("9:30")).toBe("09:30");
    expect(horaDe("9.30")).toBe("09:30");
    expect(horaDe("2 pm")).toBe("14:00");
    expect(horaDe("2:30 p.m.")).toBe("14:30");
    expect(horaDe("12 pm")).toBe("12:00");
    expect(horaDe("12 am")).toBe("00:00");
    expect(horaDe("16:00 hrs")).toBe("16:00");
    for (const mal of ["25:00", "9:75", "mediodía", 1.5, 24, "13 pm", null]) expect(horaDe(mal), String(mal)).toBeNull();
  });

  it("el precio y la duración", () => {
    expect(precioDe(300)).toBe(300);
    expect(precioDe("$1,200.50")).toBe(1200.5);
    expect(precioDe("1200")).toBe(1200);
    expect(precioDe("$ 850")).toBe(850);
    for (const mal of ["1.200,50", "mil", "12.345", null]) expect(precioDe(mal), String(mal)).toBeNull();
    expect(duracionDe(30)).toBe(30);
    expect(duracionDe("45 min")).toBe(45);
    expect(duracionDe("90 minutos")).toBe(90);
    for (const mal of ["media hora", 30.5, null]) expect(duracionDe(mal), String(mal)).toBeNull();
  });

  it("la zona horaria: los nombres de México, o la de IANA", () => {
    expect(zonaDe("Centro")).toBe("America/Mexico_City");
    expect(zonaDe(null)).toBe("America/Mexico_City");
    expect(zonaDe("sureste")).toBe("America/Cancun");
    expect(zonaDe("Pacífico")).toBe("America/Mazatlan");
    expect(zonaDe("Sonora")).toBe("America/Hermosillo");
    expect(zonaDe("Noroeste")).toBe("America/Tijuana");
    expect(zonaDe("America/Cancun")).toBe("America/Cancun");
    expect(zonaDe("Marte/Olimpo")).toBeNull();
  });

  it("el aviso de privacidad: un enlace https completo, sin espacios (la misma regla que la base)", () => {
    for (const bueno of ["https://clinica-a.example/aviso-de-privacidad", "https://drive.example.com/file/d/0Ejemplo/view?usp=sharing", "https://clinica.example"])
      expect(avisoDePrivacidadValido(bueno), bueno).toBe(true);
    for (const malo of ["http://clinica-a.example/aviso", "javascript:alert(1)", "", "https://clinica-a.example/aviso de privacidad", "https://clinica-a", `https://clinica-a.example/${"a".repeat(500)}`])
      expect(avisoDePrivacidadValido(malo), malo).toBe(false);
  });
});
