import { describe, expect, it } from "vitest";
import {
  abiertoA,
  abiertosEn,
  bloquesDeLaFecha,
  bloquesDelDia,
  cambiosDeEstado,
  cierreDe,
  choquesDe,
  conQueChoca,
  cuandoEs,
  diaIsoDe,
  diasEntre,
  enHorario,
  enLaSucursal,
  horaDe,
  horariosDeLaFecha,
  lunesDe,
  masDias,
  minutoLocal,
  minutosAbiertos,
  minutosDe,
  ocupacion,
  seEmpalman,
  SIN_FECHAS,
  tramoDelDia,
  ventanaDeDias,
  type CitaParaReglas,
  type Horario,
  type PorFecha,
} from "./agenda";
import { instanteLocal } from "./tiempo";

const CDMX = "America/Mexico_City";
/** Una hora local de Cuernavaca (UTC−6 todo el año desde 2022) como instante */
const h = (fechaHora: string) => new Date(`${fechaHora}:00-06:00`);

function cita(id: string, desde: string, hasta: string, extra: Partial<CitaParaReglas> = {}): CitaParaReglas {
  return { id, inicio: h(desde), fin: h(hasta), estado: "agendada", doctor: "ruiz", sillon: "s1", paciente: `p-${id}`, ...extra };
}

describe("empalmes y choques: lo que decide la base, sabido antes", () => {
  it("[inicio, fin): la que empieza justo cuando termina la otra no se empalma", () => {
    const a = cita("a", "2026-10-12T10:00", "2026-10-12T11:00");
    expect(seEmpalman(a, cita("b", "2026-10-12T10:59", "2026-10-12T11:30"))).toBe(true);
    expect(seEmpalman(a, cita("b", "2026-10-12T11:00", "2026-10-12T11:30"))).toBe(false);
    expect(seEmpalman(a, cita("b", "2026-10-12T09:30", "2026-10-12T10:00"))).toBe(false); // ni la que termina justo cuando empieza
    expect(seEmpalman(a, cita("b", "2026-10-12T09:00", "2026-10-12T12:00"))).toBe(true);
    expect(seEmpalman(a, a)).toBe(true);
  });

  it("dice con qué choca y por qué lado, en el orden de la base: doctor, sillón, paciente", () => {
    const agenda = [
      cita("del_sillon", "2026-10-12T10:00", "2026-10-12T11:00", { doctor: "ibarra", sillon: "s2", paciente: "ana" }),
      cita("del_paciente", "2026-10-12T10:00", "2026-10-12T11:00", { doctor: "ferrer", sillon: "s3", paciente: "luis" }),
      cita("del_doctor", "2026-10-12T10:30", "2026-10-12T11:00", { doctor: "ruiz", sillon: "s1", paciente: "rosa" }),
    ];
    // con las tres a la vez, gana el doctor, aunque la del doctor empiece después
    expect(conQueChoca(cita("x", "2026-10-12T10:15", "2026-10-12T10:45", { doctor: "ruiz", sillon: "s2", paciente: "luis" }), agenda)).toEqual({
      cita: agenda[2],
      por: "doctor",
    });
    expect(conQueChoca(cita("x", "2026-10-12T10:15", "2026-10-12T10:45", { doctor: "solis", sillon: "s2", paciente: "luis" }), agenda)?.por).toBe("sillon");
    expect(conQueChoca(cita("x", "2026-10-12T10:15", "2026-10-12T10:45", { doctor: "solis", sillon: "s9", paciente: "luis" }), agenda)?.por).toBe("paciente");
    expect(conQueChoca(cita("x", "2026-10-12T11:00", "2026-10-12T11:30", { doctor: "ruiz", sillon: "s1", paciente: "luis" }), agenda)).toBeNull();
  });

  it("sin sillón no choca por sillón; las que no ocupan su hueco no cuentan; ni ella misma", () => {
    const agenda = [
      cita("sin_sillon", "2026-10-12T10:00", "2026-10-12T11:00", { doctor: "ibarra", sillon: null }),
      cita("cancelada", "2026-10-12T10:00", "2026-10-12T11:00", { estado: "cancelada" }),
      cita("no_llego", "2026-10-12T10:00", "2026-10-12T11:00", { estado: "no_llego", sillon: "s2" }),
    ];
    expect(conQueChoca(cita("x", "2026-10-12T10:00", "2026-10-12T11:00", { doctor: "solis", sillon: null }), agenda)).toBeNull();
    expect(conQueChoca(cita("x", "2026-10-12T10:00", "2026-10-12T11:00", { doctor: "ruiz", sillon: "s2" }), agenda)).toBeNull();
    // moverla sobre su propio hueco no choca con ella misma
    const propia = cita("propia", "2026-10-12T10:00", "2026-10-12T11:00", { doctor: "ferrer", sillon: "s5" });
    expect(conQueChoca({ ...propia, inicio: h("2026-10-12T10:30"), fin: h("2026-10-12T11:30") }, [propia])).toBeNull();
    // una cita cancelada no choca con nada
    expect(conQueChoca(cita("x", "2026-10-12T10:00", "2026-10-12T11:00", { doctor: "ibarra", estado: "cancelada" }), agenda)).toBeNull();
  });

  it("dentro de cada lado, la que empieza antes", () => {
    const agenda = [
      cita("despues", "2026-10-12T10:30", "2026-10-12T11:00", { paciente: "a" }),
      cita("antes", "2026-10-12T10:00", "2026-10-12T10:30", { paciente: "b" }),
    ];
    expect(conQueChoca(cita("x", "2026-10-12T10:00", "2026-10-12T11:00", { paciente: "c" }), agenda)?.cita.id).toBe("antes");
  });

  it("las que se empalman, para pintarlas en ámbar", () => {
    const agenda = [
      cita("a", "2026-10-12T10:00", "2026-10-12T11:00"),
      cita("b", "2026-10-12T10:30", "2026-10-12T11:30", { sillon: "s2", paciente: "p-a" }),
      cita("c", "2026-10-12T10:30", "2026-10-12T11:30", { doctor: "otro", sillon: "s3" }),
      cita("d", "2026-10-12T10:00", "2026-10-12T11:00", { estado: "cancelada" }),
    ];
    expect([...choquesDe(agenda)].sort()).toEqual(["a", "b"]);
  });
});

describe("el calendario, en fechas locales", () => {
  it("el día ISO, los días de más y el lunes de la semana", () => {
    expect(diaIsoDe("2026-10-12")).toBe(1); // lunes
    expect(diaIsoDe("2026-10-18")).toBe(7); // domingo
    expect(masDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(masDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(lunesDe("2026-10-18")).toBe("2026-10-12");
    expect(lunesDe("2026-10-12")).toBe("2026-10-12");
    expect(diasEntre("2026-10-12", "2026-11-02")).toBe(21);
  });

  it("un instante en la hora de la sucursal, no en la de la computadora", () => {
    const i = new Date("2026-10-12T16:30:00Z");
    expect(enLaSucursal(i, CDMX)).toEqual({ fecha: "2026-10-12", ms: (10 * 60 + 30) * 60_000 });
    expect(minutoLocal(i, "America/Cancun")).toBe(11 * 60 + 30);
    // Tijuana tiene horario de verano: el 12 de octubre va a UTC−7
    expect(minutoLocal(i, "America/Tijuana")).toBe(9 * 60 + 30);
    // a las 23:30 de Cuernavaca ya es el día siguiente en UTC
    expect(enLaSucursal(new Date("2026-10-13T05:30:00Z"), CDMX).fecha).toBe("2026-10-12");
  });

  it("las horas de la base, en minutos", () => {
    expect(minutosDe("09:00")).toBe(540);
    expect(minutosDe("09:00:00")).toBe(540);
    expect(minutosDe("13:30:00")).toBe(810);
    expect(minutosDe("24:00:00")).toBe(1440);
    expect(() => minutosDe("nueve")).toThrow(/HH:MM/);
    expect(horaDe(630)).toBe("10:30");
    expect(horaDe(540)).toBe("9:00");
  });
});

describe("lo de por fecha (F2.1): la regla de privado.en_horario con los días cerrados y abiertos", () => {
  // Ruiz atiende los lunes en Centro (de 9 a 14 y de 16 a 19) y Vidal los lunes de 10 a 13; Ferrer, los lunes en Norte
  const horarios: Horario[] = [
    { doctor: "ruiz", sucursal: "centro", dia: 1, abre: "09:00:00", cierra: "14:00:00" },
    { doctor: "ruiz", sucursal: "centro", dia: 1, abre: "16:00:00", cierra: "19:00:00" },
    { doctor: "vidal", sucursal: "centro", dia: 1, abre: "10:00:00", cierra: "13:00:00" },
    { doctor: "ferrer", sucursal: "norte", dia: 1, abre: "09:00:00", cierra: "14:00:00" },
  ];
  // Centro cierra el lunes 12 (un festivo) con urgencias de Ruiz de 10 a 12; Vidal se va de vacaciones del 19 al 23; Ruiz
  // abre el sábado 17 de 9 a 13; Norte cierra del 26 al 27
  const porFecha: PorFecha = {
    cerrados: [
      { sucursal: "centro", doctor: null, desde: "2026-10-12", hasta: "2026-10-12" },
      { sucursal: "centro", doctor: "vidal", desde: "2026-10-19", hasta: "2026-10-23" },
      { sucursal: "norte", doctor: null, desde: "2026-10-26", hasta: "2026-10-27" },
    ],
    abiertos: [
      { sucursal: "centro", doctor: "ruiz", fecha: "2026-10-12", abre: "10:00:00", cierra: "12:00:00" },
      { sucursal: "centro", doctor: "ruiz", fecha: "2026-10-17", abre: "09:00", cierra: "13:00" },
    ],
  };
  const cabe = (doctor: string, sucursal: string, desde: string, hasta: string) => enHorario(horarios, doctor, sucursal, h(desde), h(hasta), CDMX, porFecha);

  it("un día cerrado de toda la sucursal no vale el horario de la semana; la apertura de esa fecha, sí", () => {
    expect(cabe("vidal", "centro", "2026-10-12T10:00", "2026-10-12T10:30")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-12T16:00", "2026-10-12T16:30")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-12T10:00", "2026-10-12T12:00")).toBe(true);
    expect(cabe("ruiz", "centro", "2026-10-12T11:30", "2026-10-12T12:30")).toBe(false);
    expect(cabe("ferrer", "norte", "2026-10-12T10:00", "2026-10-12T10:30")).toBe(true);
  });

  it("las vacaciones de un doctor no cierran a los demás, y valen del primer día al último", () => {
    expect(cabe("vidal", "centro", "2026-10-19T10:00", "2026-10-19T10:30")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-19T10:00", "2026-10-19T10:30")).toBe(true);
    expect(cabe("ferrer", "norte", "2026-10-26T10:00", "2026-10-26T10:30")).toBe(false);
    expect(cabe("ferrer", "norte", "2026-11-02T10:00", "2026-11-02T10:30")).toBe(true);
  });

  it("una apertura en un día sin horario vale solo esa fecha y para ese doctor", () => {
    expect(cabe("ruiz", "centro", "2026-10-17T09:00", "2026-10-17T13:00")).toBe(true);
    expect(cabe("ruiz", "centro", "2026-10-24T09:00", "2026-10-24T10:00")).toBe(false);
    expect(cabe("vidal", "centro", "2026-10-17T09:00", "2026-10-17T10:00")).toBe(false);
  });

  it("los horarios y los bloques de una fecha, y el cierre que le toca", () => {
    expect(horariosDeLaFecha(horarios, porFecha, "centro", "2026-10-12")).toEqual([
      { doctor: "ruiz", sucursal: "centro", dia: 1, abre: "10:00:00", cierra: "12:00:00" },
    ]);
    expect(bloquesDeLaFecha(horarios, porFecha, "centro", "2026-10-19")).toEqual([
      { doctor: "ruiz", abre: 540, cierra: 840 },
      { doctor: "ruiz", abre: 960, cierra: 1140 },
    ]);
    expect(bloquesDeLaFecha(horarios, porFecha, "centro", "2026-10-17")).toEqual([{ doctor: "ruiz", abre: 540, cierra: 780 }]);
    expect(bloquesDeLaFecha(horarios, SIN_FECHAS, "centro", "2026-10-12")).toEqual(bloquesDelDia(horarios, "centro", 1));
    expect(cierreDe(porFecha, "centro", "2026-10-12")?.doctor).toBeNull();
    expect(cierreDe(porFecha, "centro", "2026-10-20")).toBeNull();
    expect(cierreDe(porFecha, "centro", "2026-10-20", "vidal")?.hasta).toBe("2026-10-23");
    expect(cierreDe(porFecha, "centro", "2026-10-24", "vidal")).toBeNull();
  });
});

describe("lo abierto de cada doctor: la regla de privado.en_horario", () => {
  const horarios: Horario[] = [
    { doctor: "ruiz", sucursal: "centro", dia: 1, abre: "09:00:00", cierra: "14:00:00" },
    { doctor: "ruiz", sucursal: "centro", dia: 1, abre: "16:00:00", cierra: "19:00:00" },
    { doctor: "ferrer", sucursal: "norte", dia: 1, abre: "09:00:00", cierra: "14:00:00" },
  ];
  const cabe = (doctor: string, sucursal: string, desde: string, hasta: string, zona = CDMX) =>
    enHorario(horarios, doctor, sucursal, h(desde), h(hasta), zona, SIN_FECHAS);

  it("cabe entera, desde que abre y hasta que cierra", () => {
    expect(cabe("ruiz", "centro", "2026-10-12T10:00", "2026-10-12T10:30")).toBe(true);
    expect(cabe("ruiz", "centro", "2026-10-12T09:00", "2026-10-12T09:30")).toBe(true);
    expect(cabe("ruiz", "centro", "2026-10-12T13:30", "2026-10-12T14:00")).toBe(true);
    expect(cabe("ruiz", "centro", "2026-10-12T16:00", "2026-10-12T19:00")).toBe(true);
  });

  it("no cabe si se sale, si cruza el hueco de la comida o si pasa de medianoche", () => {
    expect(cabe("ruiz", "centro", "2026-10-12T08:45", "2026-10-12T09:15")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-12T13:30", "2026-10-12T14:15")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-12T13:30", "2026-10-12T16:30")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-12T18:30", "2026-10-13T00:30")).toBe(false);
  });

  it("es de ese doctor, en esa sucursal y ese día", () => {
    expect(cabe("ferrer", "centro", "2026-10-12T10:00", "2026-10-12T10:30")).toBe(false);
    expect(cabe("ruiz", "norte", "2026-10-12T10:00", "2026-10-12T10:30")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-13T10:00", "2026-10-13T10:30")).toBe(false); // martes
  });

  it("en la hora de la sucursal: el mismo instante cabe en Cancún y no en Cuernavaca", () => {
    // 8:30 en Cuernavaca son las 9:30 en Cancún (UTC−5)
    expect(cabe("ruiz", "centro", "2026-10-12T08:30", "2026-10-12T09:00")).toBe(false);
    expect(cabe("ruiz", "centro", "2026-10-12T08:30", "2026-10-12T09:00", "America/Cancun")).toBe(true);
  });

  it("los bloques del día, quién atiende un tramo y si alguien atiende a un minuto", () => {
    const bloques = bloquesDelDia(horarios, "centro", 1);
    expect(bloques).toEqual([
      { doctor: "ruiz", abre: 540, cierra: 840 },
      { doctor: "ruiz", abre: 960, cierra: 1140 },
    ]);
    expect(bloquesDelDia(horarios, "centro", 2)).toEqual([]);
    expect(abiertosEn(bloques, 600, 630)).toEqual(["ruiz"]);
    expect(abiertosEn(bloques, 810, 870)).toEqual([]);
    expect(abiertoA(bloques, 839)).toBe(true);
    expect(abiertoA(bloques, 840)).toBe(false);
  });

  it("el tramo que se dibuja: del primero que abre al último que cierra, y lo que haya fuera", () => {
    expect(tramoDelDia([], [])).toEqual({ desde: 480, hasta: 1200 });
    const bloques = [
      { doctor: "ruiz", abre: 540, cierra: 900 },
      { doctor: "ibarra", abre: 660, cierra: 1140 },
    ];
    expect(tramoDelDia(bloques, [])).toEqual({ desde: 540, hasta: 1140 });
    expect(tramoDelDia(bloques, [{ desde: 1170, hasta: 1215 }])).toEqual({ desde: 540, hasta: 1260 });
    expect(tramoDelDia([{ doctor: "x", abre: 570, cierra: 610 }], [])).toEqual({ desde: 540, hasta: 660 });
  });
});

describe("qué pedirle a la base y qué ofrecer", () => {
  it("la ventana por «inicio»: desde 12 h antes de la medianoche del primer día hasta la que sigue al último", () => {
    const v = ventanaDeDias("2026-10-12", 1, instanteLocal, CDMX);
    expect(v.primerDia.toISOString()).toBe("2026-10-12T06:00:00.000Z");
    expect(v.desde.toISOString()).toBe("2026-10-11T18:00:00.000Z");
    expect(v.hasta.toISOString()).toBe("2026-10-13T06:00:00.000Z");
    expect(ventanaDeDias("2026-10-12", 7, instanteLocal, "America/Cancun").hasta.toISOString()).toBe("2026-10-19T05:00:00.000Z");
  });

  it("cuándo es una cita y qué cambios de estado se ofrecen", () => {
    expect(cuandoEs("2026-10-12", "2026-10-12")).toBe("hoy");
    expect(cuandoEs("2026-10-11", "2026-10-12")).toBe("pasado");
    expect(cuandoEs("2026-10-13", "2026-10-12")).toBe("futuro");
    expect(cambiosDeEstado("agendada", "hoy")).toEqual(["en_sillon", "atendida", "no_llego", "cancelada"]);
    expect(cambiosDeEstado("agendada", "futuro")).toEqual(["cancelada"]);
    expect(cambiosDeEstado("en_sillon", "hoy")).toEqual(["atendida", "agendada"]);
    expect(cambiosDeEstado("cancelada", "futuro")).toEqual(["agendada"]);
    expect(cambiosDeEstado("no_llego", "pasado")).toEqual(["agendada"]);
  });

  it("qué tanto se llena un día, por sillón, sobre lo que atiende la sucursal", () => {
    const bloques = [
      { doctor: "ruiz", abre: 540, cierra: 900 },
      { doctor: "ibarra", abre: 660, cierra: 1140 },
    ];
    expect(minutosAbiertos(bloques)).toBe(600); // de 9 a 19, sin contar dos veces lo que se enciman
    expect(minutosAbiertos([])).toBe(0);
    const citas = [
      { sillon: "s1", desde: 540, hasta: 840, estado: "atendida" as const },
      { sillon: "s1", desde: 900, hasta: 960, estado: "cancelada" as const },
      { sillon: "s2", desde: 540, hasta: 1140, estado: "agendada" as const },
      { sillon: null, desde: 600, hasta: 660, estado: "agendada" as const },
    ];
    expect(ocupacion(citas, ["s1", "s2", "s3"], bloques)).toEqual([0.5, 1, 0]);
    expect(ocupacion(citas, ["s1"], [])).toEqual([0]);
  });
});
