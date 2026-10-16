import { describe, expect, it } from "vitest";
import { SIN_FECHAS } from "@crm/dominio/agenda";
import {
  ajustar,
  aplicar,
  carrilesDe,
  citaDe,
  citasPorDia,
  conGuiones,
  corto,
  destinoDelArrastre,
  diaLargo,
  diasDeLaSemana,
  diasDeLaVista,
  diasDelMes,
  doctorCorto,
  duracion,
  escalaDelDia,
  hh,
  iniciales,
  minutosEnElDia,
  opcionesDelLugar,
  paso,
  porHora,
  quitarSiSigueEn,
  resumenDe,
  silabas,
  tamDelBloque,
  tapadaPorAhora,
  textoDelChoque,
  textoDeConfirmacion,
  tituloDe,
  type Cita,
  type FilaCita,
} from "./logica";

const CDMX = "America/Mexico_City";

function fila(id: string, rango: string, extra: Partial<FilaCita> = {}): FilaCita {
  return {
    id,
    version: 1,
    rango,
    estado: "agendada",
    origen: "recepcion",
    sucursal_id: "norte",
    doctor_id: "ruiz",
    sillon_id: "s1",
    paciente_id: `p-${id}`,
    servicio_id: null,
    ...extra,
  };
}
/** Una cita de Cuernavaca (UTC−6), de hora local a hora local */
const cita = (id: string, desde: string, hasta: string, extra: Partial<FilaCita> = {}): Cita =>
  citaDe(fila(id, `[${new Date(`${desde}:00-06:00`).toISOString()},${new Date(`${hasta}:00-06:00`).toISOString()})`, extra))!;

describe("de la base a la pantalla", () => {
  it("lee la fila como llega de la API y de Realtime", () => {
    const api = citaDe(fila("a", '["2026-10-12 16:00:00+00","2026-10-12 17:00:00+00")'));
    expect(api?.inicio.toISOString()).toBe("2026-10-12T16:00:00.000Z");
    expect(api?.fin.toISOString()).toBe("2026-10-12T17:00:00.000Z");
    expect(api).toMatchObject({ sucursal: "norte", doctor: "ruiz", sillon: "s1", paciente: "p-a", version: 1 });
    expect(citaDe(fila("b", "[2026-10-12T16:00:00Z,2026-10-12T17:00:00Z)"))?.fin.toISOString()).toBe("2026-10-12T17:00:00.000Z");
    expect(citaDe(fila("c", "no es un rango"))).toBeNull();
  });

  it("lo que llega en vivo: no se queda con una versión vieja, entra en orden y sale si ya no se ve", () => {
    const seVe = (c: Cita) => c.inicio.toISOString().startsWith("2026-10-12");
    const antes = [cita("a", "2026-10-12T09:00", "2026-10-12T10:00"), cita("b", "2026-10-12T11:00", "2026-10-12T12:00", { version: 3 })];
    // una nueva, en su lugar por hora
    const nueva = cita("c", "2026-10-12T10:00", "2026-10-12T10:30");
    expect(aplicar(antes, nueva, seVe).map((c) => c.id)).toEqual(["a", "c", "b"]);
    // el eco viejo de un cambio propio no la regresa
    expect(aplicar(antes, cita("b", "2026-10-12T08:00", "2026-10-12T08:30", { version: 2 }), seVe)).toBe(antes);
    // la misma versión o una nueva sí
    expect(aplicar(antes, cita("b", "2026-10-12T08:00", "2026-10-12T08:30", { version: 4 }), seVe).map((c) => c.id)).toEqual(["b", "a"]);
    // la movieron a otro día: sale
    expect(aplicar(antes, cita("a", "2026-10-13T09:00", "2026-10-13T10:00", { version: 2 }), seVe).map((c) => c.id)).toEqual(["b"]);
  });

  // La holgura (CRM-H1): Realtime no le avisa a la sucursal de antes el cambio de una cita que ya no ve; le llega el
  // renglón de cambios_de_sucursal. Se quita solo si aquí sigue en esa sucursal: en la Semana, que junta sucursales, el
  // cambio de la cita pudo llegar antes y ya la tiene en la nueva
  it("una cita que salió de la sucursal se quita, si aquí sigue diciendo esa sucursal", () => {
    const antes = [cita("a", "2026-10-12T09:00", "2026-10-12T10:00"), cita("b", "2026-10-12T11:00", "2026-10-12T12:00")];
    expect(quitarSiSigueEn(antes, "a", "norte").map((c) => c.id)).toEqual(["b"]);
    const yaEnCentro = [cita("a", "2026-10-12T09:00", "2026-10-12T10:00", { sucursal_id: "centro", version: 2 }), antes[1]!];
    expect(quitarSiSigueEn(yaEnCentro, "a", "norte")).toBe(yaEnCentro);
    expect(quitarSiSigueEn(antes, "otra", "norte")).toBe(antes);
  });
});

describe("el día", () => {
  it("los minutos de una cita, contados desde la medianoche de la sucursal del día que se ve", () => {
    const c = cita("a", "2026-10-12T10:30", "2026-10-12T11:15");
    expect(minutosEnElDia(c, "2026-10-12", CDMX)).toEqual({ desde: 630, hasta: 675 });
    expect(minutosEnElDia(c, "2026-10-11", CDMX)).toEqual({ desde: 630 + 1440, hasta: 675 + 1440 });
    expect(minutosEnElDia(c, "2026-10-12", "America/Cancun")).toEqual({ desde: 690, hasta: 735 });
  });

  // 1.7: el Mes convertía cada cita a la hora de la sucursal por cada día que pintaba (42 días × cientos de citas con
  // Intl: 255 y 400 ms en el iPhone con la CPU 4×). citasPorDia convierte cada cita una vez y la pone en el día en que
  // empieza: los mismos minutos que minutosEnElDia, día por día, también con citas que cruzan la medianoche y con el
  // cambio de horario de Tijuana (1-nov-2026)
  it("las citas de cada día, convertidas una sola vez: lo mismo que minutosEnElDia día por día", () => {
    let semilla = 7;
    const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647;
    const base = Date.parse("2026-10-25T00:00:00Z");
    const citas = Array.from({ length: 300 }, (_, k) => {
      const inicio = new Date(base + Math.floor(azar() * 16 * 24 * 4) * 15 * 60_000);
      const fin = new Date(inicio.getTime() + (1 + Math.floor(azar() * 48)) * 15 * 60_000); // de 15 min a 12 h
      return { ...cita(`c${k}`, "2026-10-12T10:00", "2026-10-12T11:00"), inicio, fin };
    });
    for (const zona of [CDMX, "America/Tijuana"]) {
      const porDia = citasPorDia(citas, zona);
      for (const { fecha } of diasDelMes("2026-11-02")) {
        const antes = citas.map((c) => ({ c, m: minutosEnElDia(c, fecha, zona) })).filter(({ m }) => m.desde >= 0 && m.desde < 1440);
        expect(porDia.get(fecha) ?? [], `${zona} ${fecha}`).toEqual(antes);
      }
    }
  });

  it("de minutos a píxeles y de vuelta", () => {
    const e = escalaDelDia({ desde: 540, hasta: 1140 }, 696, 96, 0);
    expect(e.pxPorMin).toBe(1);
    expect(e.x(540)).toBe(96);
    expect(e.x(600)).toBe(156);
    expect(e.minDe(e.x(777))).toBeCloseTo(777);
    expect(ajustar(607)).toBe(600);
    expect(ajustar(608)).toBe(615);
  });

  it("dónde cae una cita arrastrada: cada 15 minutos, sin salirse del tramo ni de los carriles", () => {
    const tramo = { desde: 540, hasta: 1140 };
    const o = { desde: 600, dura: 45, carril: 1 };
    expect(destinoDelArrastre(o, 31, 0, 1, 100, 3, tramo)).toEqual({ desde: 630, carril: 1 });
    expect(destinoDelArrastre(o, 22, 0, 1, 100, 3, tramo)).toEqual({ desde: 615, carril: 1 });
    expect(destinoDelArrastre(o, 0, 160, 1, 100, 3, tramo)).toEqual({ desde: 600, carril: 2 });
    expect(destinoDelArrastre(o, -500, -400, 1, 100, 3, tramo)).toEqual({ desde: 540, carril: 0 });
    // no se sale por la derecha: termina, a lo más, cuando termina el tramo
    expect(destinoDelArrastre(o, 900, 900, 1, 100, 3, tramo)).toEqual({ desde: 1095, carril: 2 });
  });

  it("los carriles: los sillones en orden, los de baja solo si tienen citas, y «Sin sillón» si hace falta", () => {
    const sillones = [
      { id: "s10", nombre: "Sillón 10", activo: true, sucursal_id: "norte" },
      { id: "s2", nombre: "Sillón 2", activo: true, sucursal_id: "norte" },
      { id: "baja", nombre: "Sillón 3", activo: false, sucursal_id: "norte" },
      { id: "otro", nombre: "Sillón 1", activo: true, sucursal_id: "centro" },
    ];
    expect(carrilesDe(sillones, "norte", []).map((c) => c.nombre)).toEqual(["Sillón 2", "Sillón 10"]);
    const citas = [cita("a", "2026-10-12T10:00", "2026-10-12T11:00", { sillon_id: "baja" }), cita("b", "2026-10-12T10:00", "2026-10-12T11:00", { sillon_id: null })];
    expect(carrilesDe(sillones, "norte", citas).map((c) => c.id)).toEqual(["s2", "baja", "s10", null]);
    // sin sillón y cancelada: no hace falta el carril
    expect(carrilesDe(sillones, "norte", [cita("c", "2026-10-12T10:00", "2026-10-12T11:00", { sillon_id: null, estado: "cancelada" })]).map((c) => c.id)).toEqual(["s2", "s10"]);
  });

  // 1.7: el recorrido encontró la pastilla de la hora de ahora («12:53») pintada encima de la etiqueta «13:00» de la regla
  it("la etiqueta de una hora que la pastilla de ahora taparía no se pinta; las demás, sí", () => {
    expect(tapadaPorAhora(453, 453)).toBe(true);
    expect(tapadaPorAhora(463, 453)).toBe(true); // «13:00» a 10 px de «12:53»: la de la captura
    expect(tapadaPorAhora(453 + 42, 453)).toBe(true);
    expect(tapadaPorAhora(453 + 44, 453)).toBe(false);
    expect(tapadaPorAhora(453 - 44, 453)).toBe(false);
    expect(tapadaPorAhora(463, null)).toBe(false); // otro día: no hay pastilla
  });

  // 1.7 (D3): lo que enseña un bloque según su ancho. En 1280, una cita de 15 min mide ~31 px (2.06 px por minuto)
  it("el tamaño de un bloque y si la hora se parte en dos renglones", () => {
    expect(tamDelBloque(140)).toEqual({ tam: "ancha", partida: false, estrecha: false, minima: false });
    expect(tamDelBloque(62)).toEqual({ tam: "media", partida: false, estrecha: false, minima: false });
    expect(tamDelBloque(52)).toEqual({ tam: "angosta", partida: false, estrecha: false, minima: false });
    expect(tamDelBloque(31)).toEqual({ tam: "angosta", partida: true, estrecha: false, minima: false });
    // 15 min en un día de 9 a 22 en 1280 (1.43 px por minuto): una sola inicial, con menos margen
    expect(tamDelBloque(21)).toEqual({ tam: "angosta", partida: true, estrecha: true, minima: false });
    expect(tamDelBloque(20).minima).toBe(false);
    // 15 min en el iPad vertical (834 px, 0.87 px por minuto en un día de 9 a 22): 13 px, donde ni la hora en dos
    // renglones cabe (en Urbanist de 11.5 px, «:00» mide 14.4 px). Se salía del bloque y quedaba sobre su contorno
    // lima, a 1.23:1 (el contraste del 13-oct): el bloque va sin texto
    expect(tamDelBloque(19)).toEqual({ tam: "angosta", partida: true, estrecha: true, minima: true });
    expect(tamDelBloque(13)).toEqual({ tam: "angosta", partida: true, estrecha: true, minima: true });
  });

  it("las iniciales del paciente, para el bloque angosto: sin «de», «del», «la» ni «los»", () => {
    expect(iniciales("María González López")).toBe("MG");
    expect(iniciales("José de la Cruz")).toBe("JC");
    expect(iniciales("Paciente del expediente (ficticio)")).toBe("PE");
    expect(iniciales("ana")).toBe("A");
    expect(iniciales("Mateo M.")).toBe("MM");
    expect(iniciales("   ")).toBe("");
  });

  // 1.7: en el bloque mediano el nombre corto va en dos renglones. Si una palabra no cabe en su renglón, se parte por
  // sílabas y con guion («Gerar-» y «do V.»), nunca donde caiga y sin guion («Gerard» y «o V.»: lo encontró el guion
  // del día en 1280). Los guiones son suaves (U+00AD): el navegador solo los usa si hace falta
  it("las sílabas de un nombre, con las reglas de la ortografía", () => {
    const casos: Record<string, string> = {
      Gerardo: "Ge-rar-do",
      Paciente: "Pa-cien-te",
      Alejandro: "A-le-jan-dro",
      Guadalupe: "Gua-da-lu-pe",
      Rocío: "Ro-cí-o",
      Raúl: "Ra-úl",
      Israel: "Is-ra-el",
      Leonardo: "Le-o-nar-do",
      Constanza: "Cons-tan-za",
      Gabriela: "Ga-brie-la",
      Patricia: "Pa-tri-cia",
      Adriana: "A-dria-na",
      Abril: "A-bril",
      Enrique: "En-ri-que",
      Joaquín: "Jo-a-quín",
      Miguel: "Mi-guel",
      Guillermo: "Gui-ller-mo",
      Ferrer: "Fe-rrer",
      Mauricio: "Mau-ri-cio",
      Ignacio: "Ig-na-cio",
      Héctor: "Héc-tor",
      Concepción: "Con-cep-ción",
      Xóchitl: "Xó-chitl",
      Itzel: "It-zel",
      Yolanda: "Yo-lan-da",
      Valeria: "Va-le-ria",
      Mónica: "Mó-ni-ca",
      Sergio: "Ser-gio",
    };
    for (const [nombre, esperado] of Object.entries(casos)) expect(silabas(nombre).join("-"), nombre).toBe(esperado);
  });

  it("el nombre corto con guiones suaves, sin dejar una letra sola en un renglón", () => {
    const visto = (s: string) => s.replaceAll("\u00AD", "-");
    expect(visto(conGuiones("Gerardo V."))).toBe("Ge-rar-do V.");
    expect(visto(conGuiones("Paciente D."))).toBe("Pa-cien-te D.");
    expect(visto(conGuiones("Alejandro M."))).toBe("Ale-jan-dro M.");
    expect(visto(conGuiones("Rocío A."))).toBe("Ro-cío A.");
    expect(visto(conGuiones("Abril S."))).toBe("Abril S.");
    expect(visto(conGuiones("Ana G."))).toBe("Ana G.");
    expect(visto(conGuiones("Raúl S."))).toBe("Raúl S."); // las de menos de 5 letras, enteras
    // lo que no es solo letras se queda como está
    expect(visto(conGuiones("(ficticio)"))).toBe("(ficticio)");
    expect(conGuiones("Gerardo V.")).toContain("\u00AD");
  });

  it("la lista del teléfono por hora y el resumen", () => {
    const citas = [
      cita("b", "2026-10-12T10:30", "2026-10-12T11:00", { estado: "atendida" }),
      cita("a", "2026-10-12T10:00", "2026-10-12T10:30", { estado: "en_sillon" }),
      cita("c", "2026-10-12T12:00", "2026-10-12T12:30", { estado: "cancelada" }),
    ];
    expect(porHora(citas, "2026-10-12", CDMX).map(([h, cs]) => [h, cs.map((c) => c.id)])).toEqual([
      [10, ["a", "b"]],
      [12, ["c"]],
    ]);
    expect(resumenDe(citas)).toEqual({ citas: 2, atendidas: 1, porAtender: 1, fuera: 1 });
  });
});

// La holgura (CRM-H1): cambiar el doctor o la sucursal de una cita desde su ficha
describe("a dónde se puede cambiar una cita", () => {
  const catalogo = {
    doctores: [
      { id: "solis", nombre: "Dr. Andrés Solís Mora", activo: true },
      { id: "ferrer", nombre: "Dra. Paula Ferrer Vidal", activo: true },
      { id: "ruiz", nombre: "Dra. Elena Ruiz Campos", activo: true },
      { id: "baja", nombre: "Dr. De Baja", activo: false },
    ],
    sillones: [
      { id: "n1", sucursal_id: "norte", nombre: "Sillón 1", activo: true },
      { id: "n2", sucursal_id: "norte", nombre: "Sillón 2", activo: false },
      { id: "c1", sucursal_id: "centro", nombre: "Sillón 1", activo: true },
    ],
    // los lunes: Solís y Ferrer en Norte, Ruiz en Centro
    horarios: [
      { doctor: "solis", sucursal: "norte", dia: 1, abre: "10:00", cierra: "18:00" },
      { doctor: "ferrer", sucursal: "norte", dia: 1, abre: "09:00", cierra: "15:00" },
      { doctor: "ruiz", sucursal: "centro", dia: 1, abre: "09:00", cierra: "15:00" },
    ],
    porFecha: SIN_FECHAS,
  };
  const lunes = "2026-11-02";

  it("los doctores que atienden ahí a esa hora, y los sillones activos de esa sucursal", () => {
    const norte = opcionesDelLugar(catalogo, { sucursal: "norte", fecha: lunes, desde: 13 * 60, dura: 30, fuera: false });
    expect(norte.doctores.map((d) => d.id)).toEqual(["solis", "ferrer"]);
    expect(norte.sillones.map((s) => s.id)).toEqual(["n1"]);
    expect(norte.nadie).toBe(false);
    const centro = opcionesDelLugar(catalogo, { sucursal: "centro", fecha: lunes, desde: 13 * 60, dura: 30, fuera: false });
    expect(centro.doctores.map((d) => d.id)).toEqual(["ruiz"]);
    expect(centro.sillones.map((s) => s.id)).toEqual(["c1"]);
  });

  it("si a esa hora no atiende nadie, lo dice; fuera de horario se ofrecen todos los activos", () => {
    const tarde = opcionesDelLugar(catalogo, { sucursal: "centro", fecha: lunes, desde: 16 * 60, dura: 30, fuera: false });
    expect(tarde).toMatchObject({ doctores: [], nadie: true });
    const fuera = opcionesDelLugar(catalogo, { sucursal: "centro", fecha: lunes, desde: 16 * 60, dura: 30, fuera: true });
    expect(fuera.doctores.map((d) => d.id)).toEqual(["solis", "ferrer", "ruiz"]);
    expect(fuera.nadie).toBe(true);
    // la que se sale a la mitad del horario tampoco cuenta
    expect(opcionesDelLugar(catalogo, { sucursal: "centro", fecha: lunes, desde: 14 * 60 + 45, dura: 30, fuera: false }).doctores).toEqual([]);
  });

  it("con lo de por fecha (F2.1): un día cerrado no ofrece a nadie; una apertura, a quien abrió", () => {
    const conFechas = {
      ...catalogo,
      porFecha: {
        cerrados: [
          { sucursal: "centro", doctor: null, desde: lunes, hasta: lunes },
          { sucursal: "norte", doctor: "solis", desde: lunes, hasta: lunes },
        ],
        abiertos: [{ sucursal: "centro", doctor: "ferrer", fecha: lunes, abre: "16:00", cierra: "18:00" }],
      },
    };
    expect(opcionesDelLugar(conFechas, { sucursal: "centro", fecha: lunes, desde: 13 * 60, dura: 30, fuera: false })).toMatchObject({ doctores: [], nadie: true });
    expect(opcionesDelLugar(conFechas, { sucursal: "centro", fecha: lunes, desde: 16 * 60, dura: 30, fuera: false }).doctores.map((d) => d.id)).toEqual(["ferrer"]);
    expect(opcionesDelLugar(conFechas, { sucursal: "norte", fecha: lunes, desde: 13 * 60, dura: 30, fuera: false }).doctores.map((d) => d.id)).toEqual(["ferrer"]);
  });
});

describe("los textos", () => {
  it("horas, duraciones y nombres cortos", () => {
    expect(hh(630)).toBe("10:30");
    expect(hh(540)).toBe("9:00");
    expect(duracion(45)).toBe("45 min");
    expect(duracion(60)).toBe("1 h");
    expect(duracion(90)).toBe("1 h 30 min");
    expect(corto("Ana González Ruiz")).toBe("Ana G.");
    expect(corto("Ana")).toBe("Ana");
    expect(doctorCorto("Dra. Elena Ruiz Campos")).toBe("Dra. Ruiz");
    expect(doctorCorto("Dr. Tomás Ibarra Lugo")).toBe("Dr. Ibarra");
    expect(doctorCorto("Ruiz")).toBe("Ruiz");
  });

  it("el choque dice con quién y por qué; si la otra cita no se ve, lo dice sin decir cuál", () => {
    const otra = { hora: "10:30", paciente: "Ana González Ruiz", doctor: "Dra. Ruiz", sillon: "Sillón 2" };
    const propia = { doctor: "Dra. Ruiz", sillon: "Sillón 2", paciente: "Luis Pérez Soto" };
    expect(textoDelChoque("doctor", otra, propia)).toBe("Choca con Ana G., a las 10:30: Dra. Ruiz ya tiene esa hora.");
    expect(textoDelChoque("sillon", otra, propia)).toBe("Choca con Ana G., a las 10:30: Sillón 2 ya está ocupado.");
    expect(textoDelChoque("paciente", otra, propia)).toBe("Ana G. ya tiene cita a las 10:30, con Dra. Ruiz.");
    expect(textoDelChoque("doctor", null, propia)).toBe("Dra. Ruiz ya tiene otra cita a esa hora, en una sucursal que no ves.");
    expect(textoDelChoque("paciente", null, propia)).toBe("Luis Pérez Soto ya tiene otra cita a esa hora, en una sucursal que no ves.");
    expect(textoDelChoque("doctor", { ...otra, paciente: null }, propia)).toBe("Choca con otro paciente, a las 10:30: Dra. Ruiz ya tiene esa hora.");
  });
});

describe("las fechas que se ven", () => {
  it("los títulos del día, la semana y el mes", () => {
    expect(diaLargo("2026-10-12")).toBe("lunes 12 de octubre");
    expect(diaLargo("2027-01-04", "2026-10-12")).toBe("lunes 4 de enero de 2027");
    expect(tituloDe("dia", "2026-10-14")).toBe("miércoles 14 de octubre");
    expect(tituloDe("semana", "2026-10-14")).toBe("semana del 12 al 18 de octubre");
    expect(tituloDe("semana", "2026-10-29")).toBe("semana del 26 de octubre al 1 de noviembre");
    expect(tituloDe("mes", "2026-10-14")).toBe("octubre de 2026");
  });

  it("la semana, la cuadrícula del mes y los pasos", () => {
    expect(diasDeLaSemana("2026-10-14")).toEqual(["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"]);
    const octubre = diasDelMes("2026-10-14");
    expect(octubre).toHaveLength(35);
    expect(octubre[0]).toEqual({ fecha: "2026-09-28", num: 28, fuera: true });
    expect(octubre[3]).toEqual({ fecha: "2026-10-01", num: 1, fuera: false });
    expect(octubre[34]).toEqual({ fecha: "2026-11-01", num: 1, fuera: true });
    expect(diasDelMes("2027-02-10")).toHaveLength(28); // febrero de 2027 empieza en lunes y dura 4 semanas
    expect(paso("dia", "2026-10-31", 1)).toBe("2026-11-01");
    expect(paso("semana", "2026-10-14", -1)).toBe("2026-10-07");
    expect(paso("mes", "2026-12-15", 1)).toBe("2027-01-01");
    expect(paso("mes", "2026-01-15", -1)).toBe("2025-12-01");
    expect(diasDeLaVista("dia", "2026-10-14")).toEqual({ desde: "2026-10-14", dias: 1 });
    expect(diasDeLaVista("semana", "2026-10-14")).toEqual({ desde: "2026-10-12", dias: 7 });
    expect(diasDeLaVista("mes", "2026-10-14")).toEqual({ desde: "2026-09-28", dias: 35 });
  });
});

describe("lo que dijo el paciente (F2.3): la confirmación y el recordatorio", () => {
  it("de la base a la pantalla: la respuesta, por dónde y cuándo, y cuándo salió el recordatorio (con «T» de la API o sin ella de Realtime)", () => {
    const c = cita("k", "2026-10-22T10:00", "2026-10-22T10:45", {
      confirmacion: "confirmada",
      confirmacion_origen: "whatsapp",
      confirmacion_en: "2026-10-21T16:12:00+00:00",
      recordatorio_en: "2026-10-21 16:00:03.5+00",
    });
    expect(c.confirmacion).toEqual({ respuesta: "confirmada", origen: "whatsapp", en: new Date("2026-10-21T16:12:00Z") });
    expect(c.recordatorio).toEqual(new Date("2026-10-21T16:00:03.500Z"));
    const sin = cita("l", "2026-10-22T11:00", "2026-10-22T11:30");
    expect([sin.confirmacion, sin.recordatorio]).toEqual([null, null]);
  });

  it("en palabras para la ficha: quién la confirmó o avisó que no puede, y cuándo, en la hora de la sucursal", () => {
    const zona = "America/Mexico_City";
    const en = new Date("2026-10-21T16:12:00Z"); // miércoles 21, 10:12 en Cuernavaca
    const dicho = (respuesta: "confirmada" | "no_puede", origen: "whatsapp" | "recepcion" | "doctor") =>
      textoDeConfirmacion({ confirmacion: { respuesta, origen, en }, recordatorio: null }, zona);
    expect(dicho("confirmada", "whatsapp")).toBe("Confirmó por WhatsApp · mié 21, 10:12");
    expect(dicho("confirmada", "recepcion")).toBe("Recepción la confirmó por teléfono · mié 21, 10:12");
    expect(dicho("confirmada", "doctor")).toBe("El doctor la confirmó · mié 21, 10:12");
    expect(dicho("no_puede", "whatsapp")).toBe("Avisó por WhatsApp que no puede venir · mié 21, 10:12");
    expect(dicho("no_puede", "recepcion")).toBe("Avisó que no puede venir (lo anotó recepción) · mié 21, 10:12");
    expect(dicho("no_puede", "doctor")).toBe("Avisó que no puede venir (lo anotó el doctor) · mié 21, 10:12");
    expect(textoDeConfirmacion({ confirmacion: null, recordatorio: new Date("2026-10-21T16:00:03Z") }, zona)).toBe(
      "Recordatorio por WhatsApp · mié 21, 10:00 · sin respuesta",
    );
    expect(textoDeConfirmacion({ confirmacion: null, recordatorio: null }, zona)).toBeNull();
    // en Tijuana, la misma hora es otra
    expect(textoDeConfirmacion({ confirmacion: { respuesta: "confirmada", origen: "whatsapp", en }, recordatorio: null }, "America/Tijuana")).toBe(
      "Confirmó por WhatsApp · mié 21, 9:12",
    );
  });
});
