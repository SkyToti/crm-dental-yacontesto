import { describe, expect, it, vi } from "vitest";
import { conLimite, ErrorDelTablero } from "./datos";
import { comparar, estadoDeCitas, horas, sillonesParaVer, loQueSeVe, hoyDelTablero, semanaAlElegir, ocupacionGeneral, textoDeOcupacionGeneral, textoDeOcupado, lunesDeHoy, porcentaje, resumir, semanaCorta } from "./logica";
import { filaDeOcupacion, type DatosDelTablero, type FilaSemana } from "./tipos";

const semana = (s: string, c: Partial<FilaSemana> = {}): FilaSemana => ({
  semana: s,
  citas: 0,
  atendidas: 0,
  no_llego: 0,
  canceladas: 0,
  por_whatsapp: 0,
  por_recepcion: 0,
  por_doctor: 0,
  pacientes_nuevos: 0,
  ...c,
});

const datos = (d: Partial<DatosDelTablero> = {}): DatosDelTablero => ({
  semanas: [
    semana("2026-10-19", { citas: 40, atendidas: 36, no_llego: 4, por_whatsapp: 10, por_recepcion: 28, por_doctor: 2, pacientes_nuevos: 5 }),
    semana("2026-10-26", { citas: 52, atendidas: 30, no_llego: 3, canceladas: 6, por_whatsapp: 21, por_recepcion: 29, por_doctor: 2, pacientes_nuevos: 8 }),
  ],
  ocupacion: [
    { tipo: "sillon", id: "s2", nombre: "Sillón 2", sucursal_id: "suc", minutos_ocupados: 300, minutos_disponibles: null },
    { tipo: "doctor", id: "d2", nombre: "Dr. Zárate (ficticio)", sucursal_id: null, minutos_ocupados: 600, minutos_disponibles: 2400 },
    { tipo: "doctor", id: "d1", nombre: "Dra. Álvarez (ficticia)", sucursal_id: null, minutos_ocupados: 1800, minutos_disponibles: 2400 },
    { tipo: "sillon", id: "s1", nombre: "Sillón 1", sucursal_id: "suc", minutos_ocupados: 1200, minutos_disponibles: null },
  ],
  dinero: { cobrado: "12340.50", cobros: 9, por_cobrar: 4100.1 },
  ...d,
});

describe("el resumen del tablero", () => {
  it("la semana elegida es la última fila, y se compara con la anterior", () => {
    const r = resumir(datos());
    expect(r.semana.semana).toBe("2026-10-26");
    expect(r.anterior?.semana).toBe("2026-10-19");
    expect(r.citas).toEqual({ n: 52, noLlego: 3, cerradas: 33, inasistencia: 9, contra: "12 más que la semana anterior" });
  });

  it("lo que llegó por WhatsApp es de las citas sin canceladas", () => {
    expect(resumir(datos()).origen).toEqual({ whatsapp: 21, recepcion: 29, doctor: 2, pctWhatsapp: 40 });
  });

  it("el dinero se cuenta en centavos, venga como texto o como número", () => {
    const r = resumir(datos());
    expect(r.dinero).toEqual({ cobrado: 1_234_050, cobros: 9, porCobrar: 410_010 });
  });

  it("un monto que la base no mandaría tumba el resumen en vez de mostrar otra cifra", () => {
    expect(() => resumir(datos({ dinero: { cobrado: "12,340.5x", cobros: 1, por_cobrar: "0" } }))).toThrow(/no se entiende/);
  });

  it("los doctores van con su porcentaje y los sillones sin horario solo con sus horas, cada grupo por nombre", () => {
    const r = resumir(datos());
    expect(r.doctores.map((d) => [d.nombre, d.pct])).toEqual([
      ["Dr. Zárate (ficticio)", 25],
      ["Dra. Álvarez (ficticia)", 75],
    ]);
    expect(r.sillones.map((s) => [s.nombre, s.pct, s.ocupados])).toEqual([
      ["Sillón 1", null, 1200],
      ["Sillón 2", null, 300],
    ]);
  });

  it("sin citas cerradas no hay porcentaje de inasistencia (no es 0 %)", () => {
    const r = resumir(datos({ semanas: [semana("2026-10-26", { citas: 5 })] }));
    expect(r.citas.inasistencia).toBeNull();
    expect(r.citas.contra).toBeNull();
    expect(r.origen.pctWhatsapp).toBe(0);
    expect(resumir(datos({ semanas: [semana("2026-10-26")] })).origen.pctWhatsapp).toBeNull();
  });

  it("sin filas de semanas, el resumen lo dice (la base siempre manda p_semanas filas)", () => {
    expect(() => resumir(datos({ semanas: [] }))).toThrow(/semanas/);
  });
});

describe("las palabras del tablero", () => {
  it("compara contra la semana anterior", () => {
    expect(comparar(12, 10)).toBe("2 más que la semana anterior");
    expect(comparar(9, 10)).toBe("1 menos que la semana anterior");
    expect(comparar(10, 10)).toBe("igual que la semana anterior");
  });

  it("redondea los porcentajes y no divide entre cero", () => {
    expect(porcentaje(1, 3)).toBe(33);
    expect(porcentaje(2, 3)).toBe(67);
    expect(porcentaje(0, 0)).toBeNull();
  });

  it("dice las horas como se leen", () => {
    expect(horas(0)).toBe("0 h");
    expect(horas(45)).toBe("45 min");
    expect(horas(90)).toBe("1 h 30 min");
    expect(horas(1200)).toBe("20 h");
  });

  it("la semana corta: el día y el mes del lunes", () => {
    expect(semanaCorta("2026-10-26")).toBe("26 oct");
    expect(semanaCorta("2026-09-07")).toBe("7 sep");
  });

  it("el lunes de hoy es en la zona de la sucursal, no en la del aparato", () => {
    // domingo 1-nov a las 23:30 en la Ciudad de México ya es lunes 2-nov en UTC
    const domingoNoche = new Date("2026-11-02T05:30:00Z");
    expect(lunesDeHoy("America/Mexico_City", domingoNoche)).toBe("2026-10-26");
    expect(lunesDeHoy("UTC", domingoNoche)).toBe("2026-11-02");
  });
});

describe("lo que manda la base de la ocupación", () => {
  const fila = { id: "s1", nombre: "Sillón 1", minutos_ocupados: 60 };
  it("conserva los nulos que los tipos generados no ven", () => {
    // los tipos generados dicen number y string; la base manda nulo (el sillón sin horario, el doctor sin sucursal)
    const sillon = filaDeOcupacion({ ...fila, tipo: "sillon", sucursal_id: "suc", minutos_disponibles: null as unknown as number });
    expect(sillon).toEqual({ ...fila, tipo: "sillon", sucursal_id: "suc", minutos_disponibles: null });
  });

  it("un tipo que no es doctor ni sillón no se cuela como uno de los dos", () => {
    expect(() => filaDeOcupacion({ ...fila, tipo: "consultorio", sucursal_id: "suc", minutos_disponibles: 0 })).toThrow(/consultorio/);
  });
});

describe("lo que dice el mosaico de las citas a la derecha", () => {
  const de = (c: Partial<FilaSemana>) => estadoDeCitas(resumir(datos({ semanas: [semana("2026-10-26", c)] })));
  it("con citas todavía sin atender ni marcar, no dice «Todos llegaron» (la revisión de fe: lunes 9:00)", () => {
    expect(de({ citas: 40 })).toBeNull();
    expect(de({})).toBeNull();
  });
  it("cuántos no llegaron, o que todos llegaron solo si ya hubo atendidas", () => {
    expect(de({ citas: 40, atendidas: 10 })).toBe("Todos llegaron");
    expect(de({ citas: 40, atendidas: 10, no_llego: 1 })).toBe("1 no llegó");
    expect(de({ citas: 40, atendidas: 10, no_llego: 3 })).toBe("3 no llegaron");
  });
});

describe("la ocupación de los doctores (la revisión de fe)", () => {
  const doctor = (id: string, ocupados: number, disponibles: number | null) => ({ id, nombre: id, sucursal: null, ocupados, disponibles, pct: disponibles ? porcentaje(ocupados, disponibles) : null });

  it("(A) un día cerrado con sus citas: lo de más no sube el total sobre 100 %, se dice aparte", () => {
    const g = ocupacionGeneral([doctor("a", 1800, 2400), doctor("b", 900, 600)]);
    expect(g).toEqual({ dentro: 2400, disponibles: 3000, pct: 80, fuera: 300 });
    expect(textoDeOcupacionGeneral(g)).toBe("40 h con pacientes de 50 h de consulta · + 5 h fuera de horario");
  });

  it("(B) la semana entera cerrada, con citas: sin porcentaje, y lo atendido se dice", () => {
    const g = ocupacionGeneral([doctor("a", 180, 0)]);
    expect(g).toEqual({ dentro: 0, disponibles: 0, pct: null, fuera: 180 });
    expect(textoDeOcupacionGeneral(g)).toBe("Ningún doctor tuvo horario esta semana · 3 h con pacientes fuera de horario");
    expect(textoDeOcupacionGeneral(ocupacionGeneral([]))).toBe("Ningún doctor tuvo horario esta semana");
  });

  it("cada renglón dice lo mismo que el total", () => {
    expect(textoDeOcupado(doctor("a", 1800, 2400))).toBe("75 % · 30 h de 40 h");
    expect(textoDeOcupado(doctor("b", 900, 600))).toBe("150 % · 15 h de 10 h");
    expect(textoDeOcupado(doctor("c", 180, 0))).toBe("3 h con pacientes, fuera de horario");
    expect(textoDeOcupado(doctor("d", 0, 0))).toBe("Sin horario esta semana");
    expect(textoDeOcupado(doctor("sillón", 300, null))).toBe("5 h con pacientes");
  });
});

describe("qué semana es «hoy» con sucursales en zonas distintas (la revisión de fe)", () => {
  // domingo 1-nov a las 23:30 en Toluca (centro) = lunes 2-nov a las 0:30 en Cancún
  const domingoNocheToluca = new Date("2026-11-02T05:30:00Z");
  it("con «Todas», la semana más nueva de cualquier sucursal (no la de la primera por nombre)", () => {
    expect(hoyDelTablero(["America/Mexico_City", "America/Cancun"], domingoNocheToluca)).toBe("2026-11-02");
    expect(hoyDelTablero(["America/Cancun", "America/Mexico_City"], domingoNocheToluca)).toBe("2026-11-02");
    expect(hoyDelTablero(["America/Mexico_City"], domingoNocheToluca)).toBe("2026-10-26");
    expect(hoyDelTablero([], domingoNocheToluca)).toBe("2026-10-26"); // sin sucursales, la zona de fábrica (centro)
  });
  it("al elegir una sucursal cuya semana todavía no empieza, regresa a su hoy", () => {
    expect(semanaAlElegir("2026-11-02", "2026-10-26")).toBe("2026-10-26");
    expect(semanaAlElegir("2026-10-19", "2026-10-26")).toBe("2026-10-19");
  });
});

describe("mientras llega el tablero (la revisión de fe)", () => {
  it("una petición colgada se vuelve error a los 15 s, con «Intentar otra vez» (no es de permiso)", async () => {
    vi.useFakeTimers();
    try {
      const colgada = conLimite(new Promise<never>(() => {}));
      const resultado = colgada.then(
        () => "llegó",
        (e: unknown) => e,
      );
      await vi.advanceTimersByTimeAsync(14_999);
      expect(await Promise.race([resultado, Promise.resolve("todavía")])).toBe("todavía");
      await vi.advanceTimersByTimeAsync(1);
      const e = await resultado;
      expect(e).toBeInstanceOf(ErrorDelTablero);
      expect((e as ErrorDelTablero).permiso).toBe(false);
      expect((e as ErrorDelTablero).message).toMatch(/tardó/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lo que llega a tiempo pasa tal cual", async () => {
    await expect(conLimite(Promise.resolve(7))).resolves.toBe(7);
  });

  it("lo de antes se queda solo si es de la misma sucursal (otra semana sí; otra sucursal, no)", () => {
    const antes = { r: "de todas", sucursal: null };
    expect(loQueSeVe(null, antes, null)).toBe("de todas");
    expect(loQueSeVe(null, antes, "norte")).toBeNull();
    expect(loQueSeVe("de norte", antes, "norte")).toBe("de norte");
    expect(loQueSeVe(null, null, null)).toBeNull();
  });
});

describe("los sillones con «Todas las sucursales» (31, en la captura de 1280)", () => {
  const sucursales = [
    { id: "c", nombre: "Centro" },
    { id: "n", nombre: "Norte" },
  ];
  const ocupacion = [
    { tipo: "sillon" as const, id: "n1", nombre: "Sillón 1", sucursal_id: "n", minutos_ocupados: 60, minutos_disponibles: null },
    { tipo: "sillon" as const, id: "c2", nombre: "Sillón 2", sucursal_id: "c", minutos_ocupados: 60, minutos_disponibles: null },
    { tipo: "sillon" as const, id: "c10", nombre: "Sillón 10", sucursal_id: "c", minutos_ocupados: 60, minutos_disponibles: null },
    { tipo: "sillon" as const, id: "c1", nombre: "Sillón 1", sucursal_id: "c", minutos_ocupados: 60, minutos_disponibles: null },
  ];
  const r = resumir(datos({ ocupacion }));
  it("con «Todas», cada uno con su sucursal, por sucursal y luego por sillón", () => {
    expect(sillonesParaVer(r.sillones, sucursales, null).map((s) => s.nombre)).toEqual(["Sillón 1 · Centro", "Sillón 2 · Centro", "Sillón 10 · Centro", "Sillón 1 · Norte"]);
  });
  it("con una sola sucursal (elegida, o la única de la clínica), sin el agregado", () => {
    expect(sillonesParaVer(r.sillones, sucursales, "c").map((s) => s.nombre)).toEqual(["Sillón 1", "Sillón 1", "Sillón 2", "Sillón 10"]);
    expect(sillonesParaVer(r.sillones, [sucursales[0]!], null).map((s) => s.nombre)).toEqual(["Sillón 1", "Sillón 1", "Sillón 2", "Sillón 10"]);
  });
});
