import { describe, expect, it } from "vitest";
import { agrupar, cambiosDe, frase, lapsoDe, quienEs, rangoDelDia, TEMAS, type FilaBitacora, type Nombres } from "./logica";

const ZONA = "America/Mexico_City";
const RECEPCION = "u-recepcion";
const DOCTORA = "u-doctora";
const ASISTENTE = "u-asistente";
const ANA = "p-ana";
const RUIZ = "d-ruiz";

const nombres: Nombres = {
  zona: ZONA,
  personas: new Map([
    [RECEPCION, { nombre: "Recepción Norte (ficticia)", puesto: "recepcion" }],
    [DOCTORA, { nombre: "Dra. Elena Ruiz (ficticia)", puesto: "doctor" }],
    [ASISTENTE, { nombre: "Asistente de WhatsApp (ficticio)", puesto: "asistente" }],
  ]),
  pacientes: new Map([[ANA, "Ana López Ruiz"]]),
  doctores: new Map([[RUIZ, "Dra. Elena Ruiz Campos"]]),
  sillones: new Map([["s-1", "Sillón 1"]]),
  sucursales: new Map([["suc-norte", "Norte"], ["suc-centro", "Centro"]]),
  servicios: new Map([["srv-limpieza", "Limpieza"]]),
};

let id = 0;
function fila(tabla: string, operacion: "alta" | "cambio" | "baja", extra: Partial<FilaBitacora> = {}): FilaBitacora {
  return { id: ++id, empresa_id: "e", tabla, operacion, fila_id: "f", usuario_id: RECEPCION, campos: null, antes: null, despues: null, en: "2026-10-09T18:05:00Z", ...extra };
}

const cita = (rango: string, extra: Record<string, unknown> = {}) => ({
  id: "c-1",
  paciente_id: ANA,
  doctor_id: RUIZ,
  sillon_id: "s-1",
  sucursal_id: "suc-norte",
  servicio_id: "srv-limpieza",
  rango,
  estado: "agendada",
  origen: "recepcion",
  version: 1,
  ...extra,
});

describe("la bitácora, en frases", () => {
  it("la agenda: agendar, pasar al sillón, mover y cancelar, con el paciente, el día, la hora y el doctor", () => {
    // 15 de octubre de 2026, 10:00 a 10:45 en la Ciudad de México (UTC−6)
    const rango = '["2026-10-15 16:00:00+00","2026-10-15 16:45:00+00")';
    expect(frase(fila("public.citas", "alta", { despues: cita(rango) }), nombres)).toBe("Agendó a Ana López Ruiz el jueves 15 de octubre a las 10:00, con la Dra. Ruiz");
    const enSillon = fila("public.citas", "cambio", { antes: cita(rango), despues: cita(rango, { estado: "en_sillon", version: 2 }), campos: ["estado", "version"] });
    expect(frase(enSillon, nombres)).toBe("Pasó al sillón a Ana López Ruiz (cita de las 10:00)");
    const movida = fila("public.citas", "cambio", {
      antes: cita(rango),
      despues: cita('["2026-10-15 17:30:00+00","2026-10-15 18:15:00+00")', { version: 2, inicio: "2026-10-15T17:30:00+00:00" }),
      campos: ["inicio", "rango", "version"],
    });
    expect(frase(movida, nombres)).toBe("Movió la cita de Ana López Ruiz de las 10:00 a las 11:30 del jueves 15 de octubre");
    const otroDia = fila("public.citas", "cambio", {
      antes: cita(rango),
      despues: cita('["2026-10-16 16:00:00+00","2026-10-16 16:45:00+00")', { version: 2 }),
      campos: ["inicio", "rango", "version"],
    });
    expect(frase(otroDia, nombres)).toBe("Movió la cita de Ana López Ruiz del jueves 15 de octubre a las 10:00 al viernes 16 de octubre a las 10:00");
    const cancelada = fila("public.citas", "cambio", { antes: cita(rango), despues: cita(rango, { estado: "cancelada" }), campos: ["estado", "version"] });
    expect(frase(cancelada, nombres)).toBe("Canceló la cita de Ana López Ruiz (cita de las 10:00)");
    // la recepcionista de WhatsApp agenda igual; quién la hizo lo dice la columna de quién
    expect(frase(fila("public.citas", "alta", { usuario_id: ASISTENTE, despues: cita(rango, { origen: "whatsapp" }) }), nombres)).toBe(
      "Agendó a Ana López Ruiz el jueves 15 de octubre a las 10:00, con la Dra. Ruiz, por WhatsApp",
    );
  });

  it("la agenda (la holgura): pasar una cita a otra sucursal, y cambiarle el doctor", () => {
    const rango = '["2026-10-15 16:00:00+00","2026-10-15 16:45:00+00")';
    const aNorte = fila("public.citas", "cambio", {
      antes: cita(rango, { sucursal_id: "suc-centro" }),
      despues: cita(rango, { version: 2 }),
      campos: ["sillon_id", "sucursal_id", "version"],
    });
    expect(frase(aNorte, nombres)).toBe("Pasó la cita de Ana López Ruiz a Norte, el jueves 15 de octubre a las 10:00, con la Dra. Ruiz");
    expect(cambiosDe(aNorte, nombres)[1]).toEqual({ campo: "Sucursal", antes: "Centro", despues: "Norte" });
    const otroDoctor = fila("public.citas", "cambio", { antes: cita(rango, { doctor_id: "d-otro" }), despues: cita(rango, { version: 2 }), campos: ["doctor_id", "version"] });
    expect(frase(otroDoctor, nombres)).toBe("Cambió el doctor de la cita de Ana López Ruiz, con la Dra. Ruiz (cita de las 10:00)");
  });

  it("los pacientes: el alta, el pre-registro de WhatsApp y qué datos corrigió", () => {
    const paciente = { id: ANA, nombre: "Ana López Ruiz", telefono: "+525500000001", pre_registro: false };
    expect(frase(fila("public.pacientes", "alta", { despues: paciente }), nombres)).toBe("Dio de alta a Ana López Ruiz");
    expect(frase(fila("public.pacientes", "alta", { usuario_id: ASISTENTE, despues: { ...paciente, pre_registro: true } }), nombres)).toBe(
      "Dio de alta a Ana López Ruiz como pre-registro (por WhatsApp; recepción lo completa)",
    );
    const corregido = fila("public.pacientes", "cambio", {
      antes: paciente,
      despues: { ...paciente, telefono: "+525500000002", nombre_busqueda: "x" },
      campos: ["nombre_busqueda", "telefono"],
    });
    expect(frase(corregido, nombres)).toBe("Corrigió los datos de Ana López Ruiz: teléfono");
  });

  it("el expediente, sin su contenido: escribir, cerrar y descartar una nota, la historia, el odontograma y el consentimiento", () => {
    const conPaciente: Nombres = { ...nombres, pacienteDeLoClinico: new Map([["nota-1", ANA]]) };
    const nota = (op: "alta" | "cambio" | "baja", campos: string[] | null = null) => fila("clinico.notas", op, { usuario_id: DOCTORA, fila_id: "nota-1", campos });
    expect(frase(nota("alta"), nombres)).toBe("Escribió el borrador de una nota del expediente");
    expect(frase(nota("alta"), conPaciente)).toBe("Escribió el borrador de una nota del expediente de Ana López Ruiz");
    expect(frase(nota("cambio", ["cerrada_en", "estado", "identificado_en"]), nombres)).toBe("Cerró una nota del expediente");
    expect(frase(nota("cambio", ["texto"]), nombres)).toBe("Corrigió el borrador de una nota del expediente");
    expect(frase(nota("baja"), nombres)).toBe("Descartó el borrador de una nota del expediente");
    expect(frase(fila("clinico.historia_clinica", "alta"), nombres)).toBe("Guardó una sección de la historia clínica");
    expect(frase(fila("clinico.odontograma", "alta"), nombres)).toBe("Anotó en el odontograma");
    expect(frase(fila("clinico.consentimientos", "alta"), nombres)).toBe("Guardó un consentimiento firmado");
    expect(frase(fila("clinico.firmas", "alta"), nombres)).toBe("Guardó una firma");
    // y nunca enseña valores: no los hay, y aunque los hubiera no se leen
    expect(cambiosDe(nota("cambio", ["texto"]), nombres)).toEqual([]);
  });

  it("el equipo y la clínica", () => {
    const miembro = { usuario_id: "u-nueva", nombre: "Recepción Nueva (ficticia)", puesto: "recepcion", activo: true };
    expect(frase(fila("public.miembros", "alta", { despues: miembro }), nombres)).toBe("Dio de alta a Recepción Nueva (ficticia) como recepción");
    expect(frase(fila("public.miembros", "cambio", { antes: miembro, despues: { ...miembro, activo: false }, campos: ["activo"] }), nombres)).toBe(
      "Dio de baja a Recepción Nueva (ficticia)",
    );
    expect(frase(fila("public.llaves_asistente", "cambio", { antes: { prefijo: "crm1.ab12" }, despues: { prefijo: "crm1.ab12", revocada_en: "x" }, campos: ["revocada_en", "revocada_por"] }), nombres)).toBe(
      "Revocó la llave crm1.ab12… de la recepcionista de WhatsApp",
    );
  });

  it("recuperar el acceso (la holgura): la baja, la reactivación y lo que restableció el dueño, a quién", () => {
    const miembro = { usuario_id: RECEPCION, nombre: "Recepción Norte (ficticia)", puesto: "recepcion", activo: false };
    expect(frase(fila("public.miembros", "cambio", { antes: miembro, despues: { ...miembro, activo: true }, campos: ["activo"] }), nombres)).toBe(
      "Reactivó a Recepción Norte (ficticia)",
    );
    const restablecio = (que: string, usuario = RECEPCION) =>
      frase(fila("public.restablecimientos", "alta", { despues: { usuario_id: usuario, que, hecho_por: DOCTORA } }), nombres);
    expect(restablecio("contrasena")).toBe("Le dio una contraseña temporal a Recepción Norte (ficticia)");
    expect(restablecio("codigo")).toBe("Restableció el código de la app de Recepción Norte (ficticia)");
    expect(restablecio("codigo", "u-otra")).toBe("Restableció el código de la app de alguien que ya no está en el equipo");
    // y el filtro «Equipo y clínica» los trae
    expect(TEMAS.find((t) => t.tema === "equipo")?.tablas).toContain("public.restablecimientos");
  });

  it("lo de por fecha, el aviso, el precio y el motivo de una cancelación (F2.1)", () => {
    const cierre = { sucursal_id: "suc-norte", doctor_id: null, desde: "2026-11-20", hasta: "2026-11-20", motivo: "Día festivo" };
    expect(frase(fila("public.dias_cerrados", "alta", { despues: cierre }), nombres)).toBe("Cerró Norte el viernes 20 de noviembre: Día festivo");
    const vacaciones = { sucursal_id: "suc-norte", doctor_id: RUIZ, desde: "2026-12-21", hasta: "2026-12-24", motivo: null };
    expect(frase(fila("public.dias_cerrados", "alta", { despues: vacaciones }), nombres)).toBe("Cerró Norte para la Dra. Ruiz del lunes 21 al jueves 24 de diciembre");
    const finDeAno = { ...vacaciones, desde: "2026-12-28", hasta: "2027-01-01" };
    expect(frase(fila("public.dias_cerrados", "alta", { despues: finDeAno }), nombres)).toBe("Cerró Norte para la Dra. Ruiz del lunes 28 de diciembre al viernes 1 de enero");
    expect(frase(fila("public.dias_cerrados", "baja", { antes: cierre }), nombres)).toBe("Quitó el cierre de Norte del viernes 20 de noviembre");
    const apertura = { sucursal_id: "suc-norte", doctor_id: RUIZ, fecha: "2026-11-21", abre: "10:00:00", cierra: "12:00:00", motivo: "Campaña" };
    expect(frase(fila("public.dias_abiertos", "alta", { despues: apertura }), nombres)).toBe("Abrió Norte para la Dra. Ruiz el sábado 21 de noviembre, de 10:00 a 12:00: Campaña");
    expect(frase(fila("public.dias_abiertos", "baja", { antes: apertura }), nombres)).toBe("Quitó la apertura de la Dra. Ruiz en Norte del sábado 21 de noviembre");
    const aviso = { antes: { nombre: "Clínica (ficticia)", aviso_de_privacidad: "https://a.example/1" }, despues: { nombre: "Clínica (ficticia)", aviso_de_privacidad: "https://a.example/2" } };
    expect(frase(fila("public.empresas", "cambio", { ...aviso, campos: ["aviso_de_privacidad"] }), nombres)).toBe("Cambió el enlace del aviso de privacidad");
    const precio = fila("public.servicios", "cambio", { antes: { nombre: "Limpieza", precio: 600 }, despues: { nombre: "Limpieza", precio: 650 }, campos: ["precio"] });
    expect(frase(precio, nombres)).toBe("Cambió el precio de Limpieza: de $600.00 a $650.00");
    const rango = '["2026-10-15 16:00:00+00","2026-10-15 16:45:00+00")';
    const conMotivo = fila("public.citas", "cambio", {
      antes: cita(rango),
      despues: cita(rango, { estado: "cancelada", motivo_cancelacion: "El paciente avisó que no viene" }),
      campos: ["estado", "motivo_cancelacion", "version"],
    });
    expect(frase(conMotivo, nombres)).toBe("Canceló la cita de Ana López Ruiz (cita de las 10:00): el paciente avisó que no viene");
    expect(TEMAS.find((t) => t.tema === "equipo")?.tablas).toEqual(expect.arrayContaining(["public.dias_cerrados", "public.dias_abiertos"]));
  });

  it("el dinero (F2.4): el presupuesto, su firma, los cobros con su folio y el corte de la caja", () => {
    const presupuesto = { id: "pr-1", paciente_id: ANA, sucursal_id: "suc-norte", estado: "propuesto", version: 1, nota: null };
    expect(frase(fila("public.presupuestos", "alta", { despues: presupuesto }), nombres)).toBe("Armó un presupuesto para Ana López Ruiz");
    expect(frase(fila("public.presupuestos", "cambio", { antes: presupuesto, despues: { ...presupuesto, version: 2 }, campos: ["version"] }), nombres)).toBe(
      "Volvió a armar el presupuesto de Ana López Ruiz",
    );
    const aceptado = { ...presupuesto, estado: "aceptado" };
    expect(frase(fila("public.presupuestos", "cambio", { antes: presupuesto, despues: aceptado, campos: ["aceptado_en", "aceptado_por", "estado"] }), nombres)).toBe(
      "Registró que Ana López Ruiz aceptó su presupuesto, con su firma",
    );
    const cancelado = { ...aceptado, estado: "cancelado", motivo_cancelacion: "No quiso tratarse" };
    expect(frase(fila("public.presupuestos", "cambio", { antes: aceptado, despues: cancelado, campos: ["cancelado_en", "estado", "motivo_cancelacion"] }), nombres)).toBe(
      "Canceló el presupuesto aceptado de Ana López Ruiz: no quiso tratarse",
    );
    expect(frase(fila("public.presupuestos", "cambio", { antes: presupuesto, despues: { ...presupuesto, estado: "cancelado" }, campos: ["estado"] }), nombres)).toBe(
      "Descartó el presupuesto propuesto de Ana López Ruiz",
    );
    const partida = { presupuesto_id: "pr-1", servicio: "Resina", pieza: 16, precio: 850, descuento: 85 };
    expect(frase(fila("public.partidas", "alta", { despues: partida }), nombres)).toBe("Puso en un presupuesto: Resina en la pieza 16, $850.00 con $85.00 de descuento");
    expect(frase(fila("public.partidas", "alta", { despues: { ...partida, servicio: "Limpieza", pieza: null, precio: 600, descuento: 0 } }), nombres)).toBe(
      "Puso en un presupuesto: Limpieza, $600.00",
    );
    expect(frase(fila("public.partidas", "baja", { antes: partida }), nombres)).toBe("Quitó de un presupuesto: Resina en la pieza 16");
    expect(frase(fila("public.presupuesto_firmas", "alta"), nombres)).toBe("Guardó la firma con que se aceptó un presupuesto");
    const pago = { paciente_id: ANA, sucursal_id: "suc-norte", folio: 12, monto: 500, metodo: "efectivo", cancelado_en: null, motivo_cancelacion: null };
    expect(frase(fila("public.pagos", "alta", { despues: pago }), nombres)).toBe("Cobró $500.00 en efectivo a Ana López Ruiz (folio 12 de Norte)");
    const cancelacion = { ...pago, cancelado_en: "2026-10-16T22:00:00Z", motivo_cancelacion: "Se cobró dos veces" };
    expect(frase(fila("public.pagos", "cambio", { antes: pago, despues: cancelacion, campos: ["cancelado_en", "cancelado_por", "cancelo", "motivo_cancelacion"] }), nombres)).toBe(
      "Canceló el cobro de $500.00 de Ana López Ruiz (folio 12 de Norte): se cobró dos veces",
    );
    const corte = { sucursal_id: "suc-norte", cerrado_en: null, efectivo: null, efectivo_contado: null, diferencia: null };
    expect(frase(fila("public.cortes", "alta", { despues: corte }), nombres)).toBe("Abrió el corte de caja de Norte con el primer cobro");
    const cierra = (diferencia: number) =>
      frase(fila("public.cortes", "cambio", { antes: corte, despues: { ...corte, cerrado_en: "2026-10-16T22:00:00Z", efectivo: 500, efectivo_contado: 500 + diferencia, diferencia }, campos: ["cerrado_en"] }), nombres);
    expect(cierra(0)).toBe("Cerró el corte de caja de Norte: cuadró");
    expect(cierra(-0.3)).toBe("Cerró el corte de caja de Norte: faltaron $0.30");
    expect(cierra(50)).toBe("Cerró el corte de caja de Norte: sobraron $50.00");
    expect(TEMAS.find((t) => t.tema === "dinero")?.tablas).toEqual(["public.presupuestos", "public.partidas", "public.presupuesto_firmas", "public.pagos", "public.cortes"]);
  });

  it("qué cambió, con nombres y horas en vez de ids, y sin los campos que pone la base", () => {
    const rango = '["2026-10-15 16:00:00+00","2026-10-15 16:45:00+00")';
    const cambio = fila("public.citas", "cambio", {
      antes: cita(rango),
      despues: cita(rango, { estado: "en_sillon", sillon_id: null, version: 2 }),
      campos: ["estado", "sillon_id", "version"],
    });
    expect(cambiosDe(cambio, nombres)).toEqual([
      { campo: "Estado", antes: "Agendada", despues: "En el sillón" },
      { campo: "Sillón", antes: "Sillón 1", despues: "Sin sillón" },
    ]);
  });

  it("quién: la persona con su puesto; sin usuario, el sistema; si ya no está en el equipo, lo dice", () => {
    expect(quienEs(RECEPCION, nombres)).toBe("Recepción Norte (ficticia) · Recepción");
    expect(quienEs(null, nombres)).toBe("YaContesto (el sistema)");
    expect(quienEs("u-otra", nombres)).toBe("Alguien que ya no está en el equipo");
  });
});

describe("la bitácora, junta", () => {
  it("lo que el sistema dio de alta de golpe va en un renglón; lo de las personas, uno por uno", () => {
    const sistema = Array.from({ length: 5 }, (_, i) => fila("public.pacientes", "alta", { usuario_id: null, en: `2026-10-09T18:00:0${i}Z`, despues: { nombre: `P${i}` } }));
    const persona = [fila("public.citas", "alta", { en: "2026-10-09T18:10:00Z" }), fila("public.citas", "alta", { en: "2026-10-09T18:10:05Z" })];
    const renglones = agrupar([...persona, ...sistema].sort((a, b) => b.en.localeCompare(a.en)));
    expect(renglones.map((r) => r.filas.length)).toEqual([1, 1, 5]);
    expect(renglones[2]!.resumen).toBe("Dio de alta a 5 pacientes");
  });

  // La holgura (CRM-H1): con todo en el mismo minuto decía «de las 13:20 a las 13:20»; la hora de la izquierda ya lo dice
  it("cuándo pasó lo que se juntó: de qué hora a qué hora, y nada si fue en el mismo minuto", () => {
    const juntas = (...en: string[]) => agrupar(en.map((e) => fila("public.pacientes", "alta", { usuario_id: null, en: e, despues: { nombre: "P" } })))[0]!;
    expect(lapsoDe(juntas("2026-10-13T19:20:40Z", "2026-10-13T19:20:05Z"), ZONA)).toBeNull();
    expect(lapsoDe(juntas("2026-10-13T19:21:10Z", "2026-10-13T19:20:55Z"), ZONA)).toBe("de las 13:20 a las 13:21");
    expect(lapsoDe(juntas("2026-10-13T19:20:00Z"), ZONA)).toBeNull();
  });

  it("las marcas del odontograma de una misma vez van juntas", () => {
    const marcas = Array.from({ length: 3 }, () => fila("clinico.odontograma", "alta", { usuario_id: DOCTORA, en: "2026-10-09T18:20:00Z" }));
    const renglones = agrupar(marcas);
    expect(renglones).toHaveLength(1);
    expect(renglones[0]!.resumen).toBe("Anotó 3 marcas en el odontograma");
  });

  it("el día que se ve, en la hora de la sucursal", () => {
    const { desde, hasta } = rangoDelDia("2026-10-09", ZONA);
    expect(desde.toISOString()).toBe("2026-10-09T06:00:00.000Z");
    expect(hasta.toISOString()).toBe("2026-10-10T06:00:00.000Z");
  });
});
