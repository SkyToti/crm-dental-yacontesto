import { describe, expect, it } from "vitest";
import { enHorario, SIN_FECHAS, type Horario, type PorFecha } from "./agenda";
import {
  CITA_BUSCADA,
  CITA_DEL_ASISTENTE,
  ESQUEMAS_DEL_ASISTENTE,
  OPERACIONES_DEL_ASISTENTE,
  RESPUESTA_CLINICA,
  RESPUESTA_CONFIRMAR,
  RESPUESTA_POR_RECORDAR,
  RESPUESTA_RECORDATORIO,
  aInstante,
  candidatos,
  diaDelAsistente,
  fechasDistintas,
  horaDelContrato,
  juntar,
  restar,
  semanaDeLaSucursal,
  siguienteDiaConHorario,
  telefonoDeWhatsapp,
  tramoEnElDia,
  type CitaOcupada,
} from "./asistente";
import { instanteLocal } from "./tiempo";

const ZONA = "America/Mexico_City";
const NORTE = "norte";
const OTRA = "otra";
// El lunes 26 de octubre de 2026 (día ISO 1), en Cuernavaca
const LUNES = "2026-10-26";
const t = (hora: string, fecha = LUNES) => instanteLocal(`${fecha}T${hora}:00`, ZONA);
const min = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

// Ruiz, de 9 a 13 y de 15 a 19; Ibarra, de 11 a 18; Solís atiende en otra sucursal; Vidal no atiende los lunes
const HORARIOS: Horario[] = [
  { doctor: "ruiz", sucursal: NORTE, dia: 1, abre: "09:00:00", cierra: "13:00:00" },
  { doctor: "ruiz", sucursal: NORTE, dia: 1, abre: "15:00:00", cierra: "19:00:00" },
  { doctor: "ibarra", sucursal: NORTE, dia: 1, abre: "11:00:00", cierra: "18:00:00" },
  { doctor: "solis", sucursal: OTRA, dia: 1, abre: "08:00:00", cierra: "20:00:00" },
  { doctor: "vidal", sucursal: NORTE, dia: 2, abre: "09:00:00", cierra: "14:00:00" },
];
const DOCTORES = [
  { id: "ruiz", nombre: "Dra. Ruiz" },
  { id: "ibarra", nombre: "Dr. Ibarra" },
  { id: "solis", nombre: "Dr. Solís" },
  { id: "vidal", nombre: "Dra. Vidal" },
];
const cita = (id: string, doctor: string, desde: string, hasta: string, fecha = LUNES): CitaOcupada => ({
  id,
  doctor,
  inicio: t(desde, fecha),
  fin: t(hasta, fecha),
});

describe("los tramos del día", () => {
  it("juntar une lo encimado y lo pegado, y ordena", () => {
    expect(juntar([{ desde: 600, hasta: 660 }, { desde: 540, hasta: 600 }, { desde: 650, hasta: 700 }, { desde: 800, hasta: 800 }])).toEqual([
      { desde: 540, hasta: 700 },
    ]);
  });

  it("restar quita lo ocupado, también lo que se sale por las orillas", () => {
    expect(restar([{ desde: 540, hasta: 780 }], [{ desde: 500, hasta: 560 }, { desde: 600, hasta: 630 }, { desde: 770, hasta: 900 }])).toEqual([
      { desde: 560, hasta: 600 },
      { desde: 630, hasta: 770 },
    ]);
    expect(restar([{ desde: 540, hasta: 600 }], [{ desde: 540, hasta: 600 }])).toEqual([]);
  });

  it("una cita se mide en minutos del día de la sucursal; lo que cruza la medianoche se corta", () => {
    expect(tramoEnElDia(t("10:00"), t("10:45"), LUNES, ZONA)).toEqual({ desde: 600, hasta: 645 });
    expect(tramoEnElDia(t("23:30", "2026-10-25"), t("00:30"), LUNES, ZONA)).toEqual({ desde: 0, hasta: 30 });
    expect(tramoEnElDia(t("23:30"), t("00:30", "2026-10-27"), LUNES, ZONA)).toEqual({ desde: 1410, hasta: 1440 });
    expect(tramoEnElDia(t("10:00", "2026-10-27"), t("11:00", "2026-10-27"), LUNES, ZONA)).toBeNull();
  });

  it("un minuto del día regresa al instante de la sucursal, y 1440 es la medianoche siguiente", () => {
    expect(aInstante(LUNES, 600, ZONA).toISOString()).toBe("2026-10-26T16:00:00.000Z");
    expect(aInstante(LUNES, 1440, ZONA).toISOString()).toBe("2026-10-27T06:00:00.000Z");
  });
});

describe("el día que ve el asistente", () => {
  const dia = (citas: CitaOcupada[] = [], doctores = ["ruiz", "ibarra", "solis", "vidal"]) =>
    diaDelAsistente({ fecha: LUNES, zona: ZONA, sucursal: NORTE, horarios: HORARIOS, porFecha: SIN_FECHAS, doctores, citas });

  it("lo abierto es la unión de los horarios de los doctores activos de esa sucursal ese día", () => {
    expect(dia().abierto).toEqual([{ desde: min("09:00"), hasta: min("19:00") }]);
    expect(dia([], ["ruiz"]).abierto).toEqual([
      { desde: min("09:00"), hasta: min("13:00") },
      { desde: min("15:00"), hasta: min("19:00") },
    ]);
    expect(dia([], ["solis", "vidal"]).abierto).toEqual([]);
  });

  it("cada doctor con horario ese día trae lo suyo libre, sin sus citas, y cuántas citas tiene", () => {
    const d = dia([cita("a", "ruiz", "09:00", "10:00"), cita("b", "ibarra", "11:00", "12:00"), cita("c", "solis", "10:00", "11:00")]);
    expect(d.doctores).toEqual([
      {
        doctor: "ruiz",
        citas: 1,
        libres: [
          { desde: min("10:00"), hasta: min("13:00") },
          { desde: min("15:00"), hasta: min("19:00") },
        ],
      },
      { doctor: "ibarra", citas: 1, libres: [{ desde: min("12:00"), hasta: min("18:00") }] },
    ]);
  });

  it("juntar a todos daría horas que no le sirven a nadie: por eso va lo de cada doctor", () => {
    // Ruiz libre de 9 a 10 (luego ocupada); Ibarra ocupado hasta las 11:30. Juntos se ve libre de 9 a 10 y de 11:30
    // en adelante, pero una cita de 90 min a las 9:00 no cabe con ninguno.
    const d = dia([cita("a", "ruiz", "10:00", "13:00"), cita("b", "ibarra", "11:00", "11:30")]);
    const ruiz = d.doctores.find((x) => x.doctor === "ruiz")!.libres;
    const ibarra = d.doctores.find((x) => x.doctor === "ibarra")!.libres;
    expect(ruiz[0]).toEqual({ desde: min("09:00"), hasta: min("10:00") });
    expect(ibarra[0]).toEqual({ desde: min("11:30"), hasta: min("18:00") });
    expect([...ruiz, ...ibarra].some((l) => l.desde <= min("09:00") && l.hasta >= min("10:30"))).toBe(false);
  });

  it("las citas de otro día no cuentan", () => {
    const d = dia([cita("a", "ruiz", "09:00", "10:00", "2026-10-27")]);
    expect(d.doctores.find((x) => x.doctor === "ruiz")).toMatchObject({ citas: 0, libres: [{ desde: 540, hasta: 780 }, { desde: 900, hasta: 1140 }] });
  });

  it("en otra zona, las horas son las de esa sucursal (Tijuana, el día que cambia de horario)", () => {
    const zona = "America/Tijuana";
    // El domingo 1 de noviembre de 2026 Tijuana regresa a UTC−8 a las 2:00
    const domingo = "2026-11-01";
    const horarios: Horario[] = [{ doctor: "ruiz", sucursal: NORTE, dia: 7, abre: "09:00:00", cierra: "13:00:00" }];
    const c: CitaOcupada = { id: "a", doctor: "ruiz", inicio: instanteLocal(`${domingo}T10:00:00`, zona), fin: instanteLocal(`${domingo}T10:30:00`, zona) };
    const d = diaDelAsistente({ fecha: domingo, zona, sucursal: NORTE, horarios, porFecha: SIN_FECHAS, doctores: ["ruiz"], citas: [c] });
    expect(d.doctores[0]!.libres).toEqual([{ desde: 540, hasta: 600 }, { desde: 630, hasta: 780 }]);
    expect(aInstante(domingo, 600, zona).toISOString()).toBe("2026-11-01T18:00:00.000Z");
  });
});

describe("a quién le toca una cita nueva", () => {
  const elegir = (desde: string, hasta: string, citas: CitaOcupada[] = [], extra: { excepto?: string; preferido?: string } = {}) =>
    candidatos({ inicio: t(desde), fin: t(hasta), zona: ZONA, sucursal: NORTE, horarios: HORARIOS, porFecha: SIN_FECHAS, doctores: DOCTORES, citas, ...extra });

  it("solo a quien atiende ahí la cita completa; si nadie, no hay horario", () => {
    expect(elegir("09:00", "09:30")).toEqual({ conHorario: true, libres: ["ruiz"] });
    expect(elegir("12:30", "13:00")).toEqual({ conHorario: true, libres: ["ibarra", "ruiz"] });
    expect(elegir("12:30", "13:30")).toEqual({ conHorario: true, libres: ["ibarra"] });
    expect(elegir("13:30", "14:00")).toEqual({ conHorario: true, libres: ["ibarra"] });
    expect(elegir("08:00", "08:30")).toEqual({ conHorario: false, libres: [] });
    expect(elegir("18:30", "19:00")).toEqual({ conHorario: true, libres: ["ruiz"] });
    expect(elegir("18:45", "19:15")).toEqual({ conHorario: false, libres: [] });
  });

  it("es la misma regla que privado.en_horario (enHorario de la agenda)", () => {
    for (let m = 7 * 60; m <= 20 * 60; m += 15) {
      for (const largo of [30, 45, 90]) {
        const inicio = aInstante(LUNES, m, ZONA);
        const fin = aInstante(LUNES, m + largo, ZONA);
        const r = candidatos({ inicio, fin, zona: ZONA, sucursal: NORTE, horarios: HORARIOS, porFecha: SIN_FECHAS, doctores: DOCTORES, citas: [] });
        const esperado = DOCTORES.filter((d) => enHorario(HORARIOS, d.id, NORTE, inicio, fin, ZONA, SIN_FECHAS)).map((d) => d.id).sort();
        expect([...r.libres].sort(), `${m} + ${largo}`).toEqual(esperado);
      }
    }
  });

  it("con un doctor ocupado, le toca al otro; con los dos ocupados, hay horario pero nadie libre", () => {
    expect(elegir("12:00", "12:30", [cita("a", "ibarra", "12:00", "12:30")]).libres).toEqual(["ruiz"]);
    expect(elegir("12:00", "12:30", [cita("a", "ibarra", "11:45", "12:15"), cita("b", "ruiz", "12:15", "12:45")])).toEqual({
      conHorario: true,
      libres: [],
    });
    expect(elegir("12:00", "12:30", [cita("a", "ibarra", "11:00", "12:00"), cita("b", "ruiz", "12:30", "13:00")]).libres).toEqual([
      "ibarra",
      "ruiz",
    ]);
  });

  it("entre los libres, primero el que tiene menos citas ese día, luego por nombre", () => {
    expect(elegir("12:00", "12:30", [cita("a", "ibarra", "15:00", "16:00")]).libres).toEqual(["ruiz", "ibarra"]);
    expect(elegir("12:00", "12:30", [cita("a", "ruiz", "15:00", "16:00")]).libres).toEqual(["ibarra", "ruiz"]);
  });

  it("al mover, la cita que se mueve no cuenta, y su doctor va primero si está libre", () => {
    const actual = cita("mia", "ruiz", "12:00", "12:30");
    expect(elegir("12:15", "12:45", [actual], { excepto: "mia", preferido: "ruiz" }).libres).toEqual(["ruiz", "ibarra"]);
    expect(elegir("12:15", "12:45", [actual], { preferido: "ruiz" }).libres).toEqual(["ibarra"]);
    expect(elegir("16:00", "16:30", [actual], { excepto: "mia", preferido: "ruiz" }).libres).toEqual(["ruiz", "ibarra"]);
  });
});

describe("el siguiente día con horario", () => {
  it("salta los días en que nadie atiende ahí y dice cuáles", () => {
    // Norte: Ruiz e Ibarra los lunes; Vidal los martes. Del martes 27 al domingo 1 solo atiende Vidal el martes 3.
    const r = siguienteDiaConHorario({ despues: LUNES, dias: 30, sucursal: NORTE, horarios: HORARIOS, porFecha: SIN_FECHAS, doctores: ["ruiz", "ibarra", "vidal"] });
    expect(r).toEqual({ fecha: "2026-10-27", saltados: [] });
    const sinVidal = siguienteDiaConHorario({ despues: LUNES, dias: 30, sucursal: NORTE, horarios: HORARIOS, porFecha: SIN_FECHAS, doctores: ["ruiz", "ibarra"] });
    expect(sinVidal).toEqual({
      fecha: "2026-11-02",
      saltados: ["2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"],
    });
  });

  it("si en esos días nadie atiende, no inventa uno", () => {
    expect(siguienteDiaConHorario({ despues: LUNES, dias: 5, sucursal: NORTE, horarios: HORARIOS, porFecha: SIN_FECHAS, doctores: ["ruiz"] })).toBeNull();
    expect(siguienteDiaConHorario({ despues: LUNES, dias: 30, sucursal: NORTE, horarios: HORARIOS, porFecha: SIN_FECHAS, doctores: [] })).toBeNull();
  });
});

describe("lo de por fecha (F2.1): el asistente no ofrece un día cerrado", () => {
  // Norte cierra el martes 27 (un festivo, y ese día solo atendía Vidal); Ruiz se va de vacaciones el lunes 2 de
  // noviembre; Vidal abre el sábado 31 de 10 a 13 (una campaña)
  const POR_FECHA: PorFecha = {
    cerrados: [
      { sucursal: NORTE, doctor: null, desde: "2026-10-27", hasta: "2026-10-27" },
      { sucursal: NORTE, doctor: "ruiz", desde: "2026-11-02", hasta: "2026-11-02" },
    ],
    abiertos: [{ sucursal: NORTE, doctor: "vidal", fecha: "2026-10-31", abre: "10:00", cierra: "13:00" }],
  };
  const todos = ["ruiz", "ibarra", "vidal"];
  const dia = (fecha: string) => diaDelAsistente({ fecha, zona: ZONA, sucursal: NORTE, horarios: HORARIOS, porFecha: POR_FECHA, doctores: todos, citas: [] });

  it("el día cerrado no tiene nada abierto; la apertura, sí; las vacaciones de uno no cierran al otro", () => {
    expect(dia("2026-10-27")).toEqual({ abierto: [], doctores: [] });
    expect(dia("2026-10-31")).toEqual({ abierto: [{ desde: 600, hasta: 780 }], doctores: [{ doctor: "vidal", libres: [{ desde: 600, hasta: 780 }], citas: 0 }] });
    expect(dia("2026-11-02").doctores.map((d) => d.doctor)).toEqual(["ibarra"]);
  });

  it("el siguiente día con horario se salta el cerrado y llega a la apertura", () => {
    expect(siguienteDiaConHorario({ despues: LUNES, dias: 30, sucursal: NORTE, horarios: HORARIOS, porFecha: POR_FECHA, doctores: todos })).toEqual({
      fecha: "2026-10-31",
      saltados: ["2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30"],
    });
  });

  it("a quién le toca: a nadie el día cerrado (fuera de horario); en la apertura, a quien abrió", () => {
    const en = (fecha: string, desde: string, hasta: string) =>
      candidatos({ inicio: t(desde, fecha), fin: t(hasta, fecha), zona: ZONA, sucursal: NORTE, horarios: HORARIOS, porFecha: POR_FECHA, doctores: DOCTORES, citas: [] });
    expect(en("2026-10-27", "10:00", "10:30")).toEqual({ conHorario: false, libres: [] });
    expect(en("2026-10-31", "10:00", "10:30")).toEqual({ conHorario: true, libres: ["vidal"] });
    expect(en("2026-11-02", "10:00", "10:30")).toEqual({ conHorario: false, libres: [] });
    expect(en("2026-11-02", "11:00", "11:30")).toEqual({ conHorario: true, libres: ["ibarra"] });
  });
});

describe("lo que llega a la puerta", () => {
  it("el teléfono de WhatsApp queda en E.164: los de México sin el 1 de antes, los de otro país con su código", () => {
    expect(telefonoDeWhatsapp("5217771234567")).toBe("+527771234567");
    expect(telefonoDeWhatsapp("+5217771234567")).toBe("+527771234567");
    expect(telefonoDeWhatsapp("527771234567")).toBe("+527771234567");
    expect(telefonoDeWhatsapp("14155238886")).toBe("+14155238886");
    expect(telefonoDeWhatsapp("+34612345678")).toBe("+34612345678");
    for (const malo of ["whatsapp:+5217771234567", "", "123", "0052177712345678", "52 777 abc"]) {
      expect(telefonoDeWhatsapp(malo), malo).toBeNull();
    }
  });

  it("las horas llegan con su zona, las fechas existen y la duración es de minutos enteros", () => {
    const crear = ESQUEMAS_DEL_ASISTENTE.crear;
    const bien = { telefono: "5217771234567", nombre: " Ana ", servicio: "Limpieza", inicio: "2026-10-26T16:00:00.000Z", duracion_min: 45 };
    expect(crear.parse(bien)).toEqual({ ...bien, nombre: "Ana" });
    expect(crear.safeParse({ ...bien, inicio: "2026-10-26T10:00:00" }).success).toBe(false);
    expect(crear.safeParse({ ...bien, inicio: "2026-10-26T10:00:00-06:00" }).success).toBe(true);
    expect(crear.safeParse({ ...bien, duracion_min: 2 }).success).toBe(false);
    expect(crear.safeParse({ ...bien, duracion_min: 30.5 }).success).toBe(false);
    expect(crear.safeParse({ ...bien, nombre: "   " }).success).toBe(false);
    expect(ESQUEMAS_DEL_ASISTENTE.ocupados.safeParse({ fecha: "2026-02-30" }).success).toBe(false);
    expect(ESQUEMAS_DEL_ASISTENTE.ocupados.safeParse({ fecha: "2026-10-26" }).success).toBe(true);
    expect(ESQUEMAS_DEL_ASISTENTE["siguiente-dia"].parse({ despues: "2026-10-26" })).toEqual({ despues: "2026-10-26", dias: 30 });
    expect(ESQUEMAS_DEL_ASISTENTE.mover.safeParse({ telefono: "1", cita: "no-es-id", inicio: bien.inicio, duracion_min: 30 }).success).toBe(false);
    expect(OPERACIONES_DEL_ASISTENTE).toEqual(["ocupados", "siguiente-dia", "crear", "buscar", "mover", "cancelar", "clinica", "por-recordar", "recordatorio", "confirmar"]);
  });

  it("clinica (F2.2) pide desde qué fecha y cuántos días: 30 si no se dice, de 1 a 60", () => {
    const clinica = ESQUEMAS_DEL_ASISTENTE.clinica;
    expect(clinica.parse({ desde: "2026-10-26" })).toEqual({ desde: "2026-10-26", dias: 30 });
    expect(clinica.parse({ desde: "2026-10-26", dias: 60 })).toEqual({ desde: "2026-10-26", dias: 60 });
    for (const malo of [{}, { desde: "2026-02-30" }, { desde: "26/10/2026" }, { desde: "2026-10-26", dias: 0 }, { desde: "2026-10-26", dias: 61 }, { desde: "2026-10-26", dias: 1.5 }]) {
      expect(clinica.safeParse(malo).success, JSON.stringify(malo)).toBe(false);
    }
  });
});

describe("lo que la recepcionista dice de la clínica (F2.2): el horario de la sucursal", () => {
  const todos = ["ruiz", "ibarra", "vidal", "solis"];
  const semana = (doctores: string[], horarios: Horario[] = HORARIOS) => semanaDeLaSucursal({ sucursal: NORTE, horarios, doctores });

  it("la semana es la unión de los turnos de sus doctores activos, día por día (1 = lunes … 7 = domingo)", () => {
    // el lunes, Ruiz de 9 a 13 y de 15 a 19 e Ibarra de 11 a 18: de 9 a 19 sin hueco; el martes, Vidal de 9 a 14
    expect(semana(todos)).toEqual([
      { dia: 1, abierto: [{ desde: 540, hasta: 1140 }] },
      { dia: 2, abierto: [{ desde: 540, hasta: 840 }] },
      { dia: 3, abierto: [] },
      { dia: 4, abierto: [] },
      { dia: 5, abierto: [] },
      { dia: 6, abierto: [] },
      { dia: 7, abierto: [] },
    ]);
  });

  it("un turno partido son dos tramos; el doctor que ya no está activo y el de otra sucursal no abren nada", () => {
    expect(semana(["ruiz"])[0]).toEqual({ dia: 1, abierto: [{ desde: 540, hasta: 780 }, { desde: 900, hasta: 1140 }] });
    expect(semana(["ruiz", "ibarra"])[1]).toEqual({ dia: 2, abierto: [] }); // Vidal ya no está activa
    expect(semana(["solis"]).every((d) => d.abierto.length === 0)).toBe(true); // Solís atiende en otra sucursal
  });

  it("un turno que cierra a medianoche llega a las 24:00, y así sale en el contrato", () => {
    const tarde: Horario[] = [{ doctor: "ruiz", sucursal: NORTE, dia: 5, abre: "18:00:00", cierra: "24:00:00" }];
    expect(semana(["ruiz"], tarde)[4]).toEqual({ dia: 5, abierto: [{ desde: 1080, hasta: 1440 }] });
    expect([0, 540, 630, 1080, 1439, 1440].map(horaDelContrato)).toEqual(["00:00", "09:00", "10:30", "18:00", "23:59", "24:00"]);
  });

  describe("los días distintos de la ventana", () => {
    // los mismos de F2.1: Norte cierra el martes 27 (un festivo: ese día solo atendía Vidal), Ruiz se va de vacaciones el
    // lunes 2 de noviembre y Vidal abre el sábado 31 de 10 a 13 (una campaña)
    const POR_FECHA: PorFecha = {
      cerrados: [
        { sucursal: NORTE, doctor: null, desde: "2026-10-27", hasta: "2026-10-27", motivo: "Día festivo" },
        { sucursal: NORTE, doctor: "ruiz", desde: "2026-11-02", hasta: "2026-11-02", motivo: "Vacaciones de la Dra. Ruiz" },
      ],
      abiertos: [{ sucursal: NORTE, doctor: "vidal", fecha: "2026-10-31", abre: "10:00", cierra: "13:00", motivo: "Campaña" }],
    };
    const distintas = (desde: string, dias: number, porFecha = POR_FECHA, horarios = HORARIOS, doctores = todos) =>
      fechasDistintas({ sucursal: NORTE, horarios, porFecha, doctores, desde, dias });

    it("solo los días en que lo abierto no es el de la semana: el festivo, la apertura y las vacaciones que lo cambian", () => {
      expect(distintas(LUNES, 14)).toEqual([
        { fecha: "2026-10-27", abierto: [] },
        { fecha: "2026-10-31", abierto: [{ desde: 600, hasta: 780 }] },
        { fecha: "2026-11-02", abierto: [{ desde: 660, hasta: 1080 }] }, // sin Ruiz, solo Ibarra
      ]);
      expect(distintas(LUNES, 14, { cerrados: [], abiertos: [] })).toEqual([]);
    });

    it("las vacaciones de un doctor que otro cubre no cambian lo abierto, así que no salen", () => {
      const conCampos: Horario[] = [...HORARIOS, { doctor: "campos", sucursal: NORTE, dia: 1, abre: "09:00:00", cierra: "19:00:00" }];
      expect(distintas(LUNES, 14, POR_FECHA, conCampos, [...todos, "campos"]).map((d) => d.fecha)).toEqual(["2026-10-27", "2026-10-31"]);
    });

    it("la ventana empieza en `desde` y dura `dias`: lo de afuera no sale", () => {
      expect(distintas("2026-10-27", 1)).toEqual([{ fecha: "2026-10-27", abierto: [] }]);
      expect(distintas("2026-10-28", 3)).toEqual([]);
      expect(distintas("2026-11-03", 30)).toEqual([]);
    });

    it("no dice el motivo de ningún cierre ni el nombre de nadie: solo fechas y horas", () => {
      const texto = JSON.stringify(distintas(LUNES, 30));
      expect(texto).not.toMatch(/festivo|Vacaciones|Campaña|ruiz|ibarra|vidal/i);
    });
  });
});

describe("lo que contesta la puerta (F2.2): el contrato, sin nada de más", () => {
  const bien = {
    zona: "America/Mexico_City",
    servicios: [{ nombre: "Limpieza", duracion_min: 45, precio: "650.00" }],
    semana: [1, 2, 3, 4, 5, 6, 7].map((dia) => ({ dia, abierto: dia === 1 ? [{ abre: "09:00", cierra: "24:00" }] : [] })),
    fechas: [{ fecha: "2026-10-27", abierto: [] }],
  };

  it("clinica: el catálogo con el precio exacto, la semana completa y las fechas distintas", () => {
    expect(RESPUESTA_CLINICA.parse(bien)).toEqual(bien);
    const malos: [string, unknown][] = [
      ["el precio con coma", { ...bien, servicios: [{ ...bien.servicios[0], precio: "650,00" }] }],
      ["el precio como número", { ...bien, servicios: [{ ...bien.servicios[0], precio: 650 }] }],
      ["la semana incompleta", { ...bien, semana: bien.semana.slice(0, 6) }],
      ["una hora sin su cero", { ...bien, semana: [{ dia: 1, abierto: [{ abre: "9:00", cierra: "13:00" }] }, ...bien.semana.slice(1)] }],
      ["una hora que no existe", { ...bien, fechas: [{ fecha: "2026-10-27", abierto: [{ abre: "24:30", cierra: "25:00" }] }] }],
      ["el motivo de un cierre", { ...bien, fechas: [{ fecha: "2026-10-27", abierto: [], motivo: "Día festivo" }] }],
      ["la lista de doctores", { ...bien, doctores: [{ nombre: "Dra. Ruiz" }] }],
    ];
    for (const [que, malo] of malos) expect(RESPUESTA_CLINICA.safeParse(malo).success, que).toBe(false);
  });

  it("la cita: con el nombre del doctor (o null), y nada de pacientes", () => {
    const cita = { id: "c17a0000-0000-4000-8000-000000000001", version: 1, inicio: "2026-10-26T16:00:00.000Z", fin: "2026-10-26T16:45:00.000Z", servicio: "Limpieza", doctor: "Dra. Ruiz" };
    expect(CITA_DEL_ASISTENTE.parse(cita)).toEqual(cita);
    expect(CITA_DEL_ASISTENTE.parse({ ...cita, servicio: null, doctor: null })).toEqual({ ...cita, servicio: null, doctor: null });
    expect(CITA_DEL_ASISTENTE.safeParse({ ...cita, paciente: "Ana" }).success).toBe(false);
    const { doctor: _, ...sinDoctor } = cita;
    expect(CITA_DEL_ASISTENTE.safeParse(sinDoctor).success).toBe(false);
  });
});

describe("los recordatorios y la confirmación (F2.3; docs/decisiones/0016): lo que llega y lo que contesta", () => {
  const cita = "c17a0000-0000-4000-8000-000000000001";

  it("por-recordar no pide nada: cuál es mañana lo decide la base, en la hora de la sucursal", () => {
    expect(ESQUEMAS_DEL_ASISTENTE["por-recordar"].parse({})).toEqual({});
    // una fecha que mande el bot no se usa: no hay forma de pedir los teléfonos de otro día
    expect(ESQUEMAS_DEL_ASISTENTE["por-recordar"].parse({ fecha: "2026-12-24" })).toEqual({});
  });

  it("recordatorio: la cita, su versión y si se aparta o se suelta", () => {
    const recordatorio = ESQUEMAS_DEL_ASISTENTE.recordatorio;
    expect(recordatorio.parse({ cita, version: 2, accion: "apartar" })).toEqual({ cita, version: 2, accion: "apartar" });
    expect(recordatorio.parse({ cita, version: 2, accion: "soltar" })).toEqual({ cita, version: 2, accion: "soltar" });
    for (const malo of [{ cita, accion: "apartar" }, { cita, version: 2, accion: "mandar" }, { cita: "no-es-id", version: 2, accion: "apartar" }, { version: 2, accion: "apartar" }]) {
      expect(recordatorio.safeParse(malo).success, JSON.stringify(malo)).toBe(false);
    }
  });

  it("confirmar: el teléfono, la cita, su versión (opcional, como al cancelar) y confirmada o no_puede", () => {
    const confirmar = ESQUEMAS_DEL_ASISTENTE.confirmar;
    const bien = { telefono: "5217771234567", cita, version: 1, respuesta: "confirmada" };
    expect(confirmar.parse(bien)).toEqual(bien);
    expect(confirmar.parse({ ...bien, respuesta: "no_puede" }).respuesta).toBe("no_puede");
    const { version: _, ...sinVersion } = bien;
    expect(confirmar.safeParse(sinVersion).success).toBe(true);
    for (const malo of [{ ...bien, respuesta: "si" }, { ...bien, respuesta: undefined }, { ...bien, telefono: undefined }, { ...bien, cita: "x" }]) {
      expect(confirmar.safeParse(malo).success, JSON.stringify(malo)).toBe(false);
    }
  });

  it("por-recordar contesta las citas de mañana con el teléfono en E.164 y solo el primer nombre: nada más del paciente", () => {
    const bien = {
      fecha: "2026-10-22",
      zona: "America/Mexico_City",
      citas: [{ id: cita, version: 1, inicio: "2026-10-22T16:00:00.000Z", fin: "2026-10-22T16:45:00.000Z", telefono: "+527771234567", nombre: "Ana" }],
    };
    expect(RESPUESTA_POR_RECORDAR.parse(bien)).toEqual(bien);
    const malos: [string, unknown][] = [
      ["el apellido", { ...bien, citas: [{ ...bien.citas[0], apellido: "López" }] }],
      ["la CURP", { ...bien, citas: [{ ...bien.citas[0], curp: "XXXX000000XXXXXX00" }] }],
      ["el teléfono como lo manda WhatsApp", { ...bien, citas: [{ ...bien.citas[0], telefono: "5217771234567" }] }],
      ["sin nombre", { ...bien, citas: [{ ...bien.citas[0], nombre: "" }] }],
      ["el nombre completo", { ...bien, citas: [{ ...bien.citas[0], nombre: "Ana López Ruiz" }] }],
      ["sin la fecha de mañana", { zona: bien.zona, citas: bien.citas }],
    ];
    for (const [que, malo] of malos) expect(RESPUESTA_POR_RECORDAR.safeParse(malo).success, que).toBe(false);
  });

  it("recordatorio y confirmar contestan solo su resultado", () => {
    for (const resultado of ["listo", "ya", "cambio", "no_se_puede"]) expect(RESPUESTA_RECORDATORIO.parse({ resultado })).toEqual({ resultado });
    expect(RESPUESTA_RECORDATORIO.safeParse({ resultado: "enviado" }).success).toBe(false);
    for (const resultado of ["listo", "cambio", "no_se_puede"]) expect(RESPUESTA_CONFIRMAR.parse({ resultado })).toEqual({ resultado });
    expect(RESPUESTA_CONFIRMAR.safeParse({ resultado: "ya" }).success).toBe(false);
    expect(RESPUESTA_CONFIRMAR.safeParse({ resultado: "listo", paciente: "Ana" }).success).toBe(false);
  });

  it("la cita de buscar trae además lo que contestó el paciente y cuándo salió su recordatorio", () => {
    const buscada = {
      id: cita,
      version: 1,
      inicio: "2026-10-22T16:00:00.000Z",
      fin: "2026-10-22T16:45:00.000Z",
      servicio: "Limpieza",
      doctor: "Dra. Ruiz",
      confirmacion: "confirmada",
      recordatorio: "2026-10-21T16:00:03.000Z",
    };
    expect(CITA_BUSCADA.parse(buscada)).toEqual(buscada);
    expect(CITA_BUSCADA.parse({ ...buscada, confirmacion: null, recordatorio: null }).confirmacion).toBeNull();
    expect(CITA_BUSCADA.safeParse({ ...buscada, confirmacion: "tal vez" }).success).toBe(false);
    expect(CITA_BUSCADA.safeParse({ ...buscada, paciente: "Ana" }).success).toBe(false);
    // crear y mover siguen con la cita de F2.2: lo de F2.3 es solo de buscar
    expect(CITA_DEL_ASISTENTE.safeParse(buscada).success).toBe(false);
  });
});
