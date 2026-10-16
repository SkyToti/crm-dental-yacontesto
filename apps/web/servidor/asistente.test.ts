import { beforeEach, describe, expect, it } from "vitest";
import { masDias } from "@crm/dominio/agenda";
import {
  CITA_BUSCADA,
  CITA_DEL_ASISTENTE,
  RESPUESTA_CLINICA,
  RESPUESTA_CONFIRMAR,
  RESPUESTA_POR_RECORDAR,
  RESPUESTA_RECORDATORIO,
} from "@crm/dominio/asistente";
import { fechaLocalYMD, instanteLocal } from "@crm/dominio/tiempo";
import { atenderAsistente, type Operacion } from "./asistente";
import { asistenteFalso, CENTRO, IBARRA, LIMPIEZA, LLAVE, NORTE, PARTES, RUIZ, SILLON_1 } from "./asistenteFalso";
import { olvidarTodas } from "./sesionAsistente";

// El lunes 4 de enero de 2027 en Norte (Cuernavaca, UTC−6): Ruiz atiende de 9 a 13 e Ibarra de 11 a 18
const LUNES = "2027-01-04";
const t = (hora: string, fecha = LUNES) => instanteLocal(`${fecha}T${hora}:00`, "America/Mexico_City");
const iso = (hora: string, fecha = LUNES) => t(hora, fecha).toISOString();
const TELEFONO = "5217770000001"; // como lo manda WhatsApp
const E164 = "+527770000001";

let s: ReturnType<typeof asistenteFalso>;
beforeEach(() => {
  olvidarTodas();
  s = asistenteFalso();
});

const pedir = (op: Operacion, cuerpo: unknown, llave: string | null = LLAVE, metodo = "POST") =>
  atenderAsistente(
    op,
    new Request(`http://localhost/api/asistente/v1/${op}`, {
      method: metodo,
      headers: { "content-type": "application/json", ...(llave && { authorization: `Bearer ${llave}` }) },
      ...(metodo === "POST" && { body: JSON.stringify(cuerpo) }),
    }),
    s.entorno,
  );
const pedirJson = async (op: Operacion, cuerpo: unknown) => {
  const r = await pedir(op, cuerpo);
  return { status: r.status, cuerpo: await r.json() };
};
const datos = () => s.estado.llamadas.filter((l) => l.ruta.startsWith("/rest/"));

describe("la llave y la sesión del asistente", () => {
  it("sin llave, con una que no tiene forma o con una que no abre ninguna cuenta: 401, y no toca los datos", async () => {
    expect((await pedir("ocupados", { fecha: LUNES }, null)).status).toBe(401);
    expect((await pedir("ocupados", { fecha: LUNES }, "esto-no-es-una-llave")).status).toBe(401);
    const otra = LLAVE.replace(PARTES.contrasena, "d".repeat(43));
    const r = await pedir("ocupados", { fecha: LUNES }, otra);
    expect(r.status).toBe(401);
    expect((await r.json()).error).toMatch(/no abre ninguna cuenta/);
    expect(datos()).toEqual([]);
  });

  it("entra con la contraseña y el TOTP que trae la llave (aal2), y pide los datos con la llave publicable y su token", async () => {
    const r = await pedir("ocupados", { fecha: LUNES });
    expect(r.status).toBe(200);
    expect(s.estado.entradas).toBe(1);
    expect(s.estado.verificaciones).toBe(1);
    expect(datos().length).toBeGreaterThan(0);
    for (const l of datos()) {
      expect(l.apikey).toBe("llave-publicable-falsa");
      const claims = JSON.parse(Buffer.from(l.autorizacion!.split(" ")[1]!.split(".")[1]!, "base64url").toString());
      expect(claims.aal).toBe("aal2");
    }
    // La puerta no tiene la llave secreta: ni en su entorno
    expect(Object.keys(s.entorno)).toEqual(["url", "publicable", "fetch"]);
  });

  it("guarda la sesión: las siguientes peticiones ya no vuelven a entrar, ni dos que llegan a la vez", async () => {
    await Promise.all([pedir("ocupados", { fecha: LUNES }), pedir("buscar", { telefono: TELEFONO })]);
    await pedir("ocupados", { fecha: LUNES });
    expect(s.estado.entradas).toBe(1);
    expect(s.estado.verificaciones).toBe(1);
  });

  it("con la llave revocada (su cuenta apagada): 401, sin leer horarios, y no da nada por cerrado", async () => {
    await pedir("ocupados", { fecha: LUNES });
    s.estado.miembro.activo = false;
    const r = await pedir("ocupados", { fecha: LUNES });
    expect(r.status).toBe(401);
    expect((await r.json()).error).toMatch(/revocada/);
    expect(s.llamadasA("GET", "/rest/v1/horarios_doctor")).toHaveLength(1); // solo la de la primera petición
    await pedir("ocupados", { fecha: LUNES });
    expect(s.estado.entradas).toBe(2); // olvidó la sesión: vuelve a entrar, y la base vuelve a decir que no
  });

  it("si la base dice que el token guardado venció, vuelve a entrar una vez y contesta", async () => {
    await pedir("ocupados", { fecha: LUNES });
    s.estado.tokenVencido = true;
    const r = await pedir("ocupados", { fecha: LUNES });
    expect(r.status).toBe(200);
    expect(s.estado.entradas).toBe(2);
  });

  it("la cuenta del asistente atiende una sola sucursal; con dos, 409", async () => {
    s.estado.miembroSucursales.push({ sucursal_id: CENTRO });
    expect((await pedir("ocupados", { fecha: LUNES })).status).toBe(409);
  });

  it("solo recibe POST, y los datos que no sirven son 400", async () => {
    expect((await pedir("ocupados", undefined, LLAVE, "GET")).status).toBe(405);
    expect((await pedir("ocupados", { fecha: "2027-02-30" })).status).toBe(400);
    const crear = { telefono: TELEFONO, nombre: "Ana", servicio: "Limpieza", inicio: iso("10:00"), duracion_min: 45 };
    expect((await pedir("crear", { ...crear, inicio: `${LUNES}T10:00:00` })).status).toBe(400);
    expect((await pedir("crear", { ...crear, telefono: "whatsapp:+5217770000001" })).status).toBe(400);
    expect((await pedir("crear", { ...crear, duracion_min: 0 })).status).toBe(400);
    expect(s.llamadasA("POST", "/rest/v1/rpc/agendar_cita")).toEqual([]);
  });
});

describe("ocupados y siguiente día", () => {
  it("lo abierto de la sucursal y lo libre de cada doctor, en instantes y sin nombres", async () => {
    s.cita({ doctor_id: RUIZ, inicio: t("09:00"), fin: t("10:00") });
    s.cita({ doctor_id: IBARRA, inicio: t("12:00"), fin: t("13:00"), estado: "cancelada" }); // cancelada: no ocupa
    s.cita({ doctor_id: IBARRA, inicio: t("11:00"), fin: t("11:30"), sucursal_id: CENTRO }); // otra sucursal: no la ve
    const { status, cuerpo } = await pedirJson("ocupados", { fecha: LUNES });
    expect(status).toBe(200);
    expect(cuerpo).toEqual({
      fecha: LUNES,
      zona: "America/Mexico_City",
      abierto: [{ desde: iso("09:00"), hasta: iso("18:00") }],
      doctores: [{ libres: [{ desde: iso("10:00"), hasta: iso("13:00") }] }, { libres: [{ desde: iso("11:00"), hasta: iso("18:00") }] }],
    });
    expect(JSON.stringify(cuerpo)).not.toMatch(/Ruiz|Ibarra|d0c00000/);
    // Las citas se piden por inicio, nunca con && sobre el rango (CLAUDE.md, invariante 4e)
    const [citas] = s.llamadasA("GET", "/rest/v1/citas");
    expect(citas!.busqueda).toContain(`inicio=gte.${encodeURIComponent(new Date(t("00:00").getTime() - 12 * 3600_000).toISOString())}`);
    expect(citas!.busqueda).not.toMatch(/[?&]rango=/);
  });

  it("un día que nadie atiende ahí: nada abierto", async () => {
    const { cuerpo } = await pedirJson("ocupados", { fecha: "2027-01-05" });
    expect(cuerpo).toMatchObject({ abierto: [], doctores: [] });
  });

  it("el siguiente día con horario, con los que se saltó", async () => {
    const { cuerpo } = await pedirJson("siguiente-dia", { despues: LUNES });
    expect(cuerpo).toMatchObject({
      encontrado: true,
      fecha: "2027-01-11",
      saltados: ["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"],
      abierto: [{ desde: iso("09:00", "2027-01-11"), hasta: iso("18:00", "2027-01-11") }],
    });
    expect((await pedirJson("siguiente-dia", { despues: LUNES, dias: 3 })).cuerpo).toEqual({ encontrado: false, dias: 3 });
  });

  it("si la base no contesta, 502: nada se da por libre", async () => {
    s.estado.falla = "horarios_doctor";
    expect((await pedir("ocupados", { fecha: LUNES })).status).toBe(502);
    s.estado.falla = "citas";
    expect((await pedir("crear", { telefono: TELEFONO, nombre: "Ana", servicio: "Limpieza", inicio: iso("12:00"), duracion_min: 30 })).status).toBe(502);
    expect(s.llamadasA("POST", "/rest/v1/rpc/agendar_cita")).toEqual([]);
  });
});

describe("lo de por fecha (F2.1): la puerta no ofrece un día cerrado", () => {
  const crear = (inicio: string, duracion_min = 30) => pedirJson("crear", { telefono: TELEFONO, nombre: "Ana Prueba (ficticia)", servicio: "Limpieza", inicio, duracion_min });

  it("en un festivo de Norte, ocupados no da nada abierto, siguiente-dia se lo salta y crear contesta «fuera de horario»", async () => {
    s.estado.cerrados.push({ sucursal_id: NORTE, doctor_id: null, desde: LUNES, hasta: LUNES, motivo: "Día festivo (ficticio)" });
    expect((await pedirJson("ocupados", { fecha: LUNES })).cuerpo).toMatchObject({ abierto: [], doctores: [] });
    expect((await pedirJson("siguiente-dia", { despues: "2027-01-03" })).cuerpo).toMatchObject({
      encontrado: true,
      fecha: "2027-01-11",
      saltados: ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"],
    });
    expect((await crear(iso("12:00"))).cuerpo).toEqual({ resultado: "fuera_de_horario" });
    expect(s.estado.pacientes).toEqual([]);
    expect(s.llamadasA("POST", "/rest/v1/rpc/agendar_cita")).toEqual([]);
    // lo pide de su sucursal, como los horarios
    expect(s.llamadasA("GET", "/rest/v1/dias_cerrados")[0]!.busqueda).toContain(`sucursal_id=eq.${NORTE}`);
    expect(s.llamadasA("GET", "/rest/v1/dias_abiertos")[0]!.busqueda).toContain(`sucursal_id=eq.${NORTE}`);
  });

  it("las vacaciones de un doctor no cierran al otro, y una apertura en sábado sí se ofrece", async () => {
    s.estado.cerrados.push({ sucursal_id: NORTE, doctor_id: RUIZ, desde: LUNES, hasta: LUNES, motivo: null });
    s.estado.abiertos.push({ sucursal_id: NORTE, doctor_id: RUIZ, fecha: "2027-01-09", abre: "10:00:00", cierra: "13:00:00", motivo: "Campaña (ficticia)" });
    expect((await pedirJson("ocupados", { fecha: LUNES })).cuerpo).toMatchObject({ abierto: [{ desde: iso("11:00"), hasta: iso("18:00") }] });
    expect((await crear(iso("10:00"))).cuerpo).toEqual({ resultado: "fuera_de_horario" });
    expect((await pedirJson("siguiente-dia", { despues: LUNES })).cuerpo).toMatchObject({
      encontrado: true,
      fecha: "2027-01-09",
      abierto: [{ desde: iso("10:00", "2027-01-09"), hasta: iso("13:00", "2027-01-09") }],
    });
    const { cuerpo } = await crear(iso("10:30", "2027-01-09"));
    expect(cuerpo.resultado).toBe("listo");
    expect((s.llamadasA("POST", "/rest/v1/rpc/agendar_cita")[0]!.cuerpo as { p_doctor: string }).p_doctor).toBe(RUIZ);
  });

  it("si no puede leer lo de por fecha, 502: nada se da por abierto", async () => {
    s.estado.falla = "dias_cerrados";
    expect((await pedir("ocupados", { fecha: LUNES })).status).toBe(502);
    s.estado.falla = "dias_abiertos";
    expect((await pedir("siguiente-dia", { despues: LUNES })).status).toBe(502);
  });
});

describe("crear", () => {
  const crear = (cambios: Record<string, unknown> = {}) =>
    pedirJson("crear", { telefono: TELEFONO, nombre: "Ana Prueba (ficticia)", servicio: " limpieza ", inicio: iso("12:00"), duracion_min: 45, ...cambios });

  it("da de alta el pre-registro con el teléfono en E.164 y agenda con el doctor libre que tiene menos citas, sin sillón", async () => {
    s.cita({ doctor_id: IBARRA, inicio: t("15:00"), fin: t("16:00") });
    const { cuerpo } = await crear();
    expect(cuerpo).toEqual({
      resultado: "listo",
      cita: { id: expect.any(String), version: 1, inicio: iso("12:00"), fin: iso("12:45"), servicio: "Limpieza", doctor: "Dra. Ruiz (ficticia)" },
    });
    expect(s.estado.pacientes).toEqual([{ id: expect.any(String), nombre: "Ana Prueba (ficticia)", telefono: E164, pre_registro: true }]);
    const [agendar] = s.llamadasA("POST", "/rest/v1/rpc/agendar_cita");
    expect(agendar!.cuerpo).toEqual({
      p_sucursal: NORTE,
      p_doctor: RUIZ,
      p_sillon: null,
      p_paciente: s.estado.pacientes[0]!.id,
      p_servicio: LIMPIEZA,
      p_inicio: iso("12:00"),
      p_fin: iso("12:45"),
    });
  });

  it("si el paciente ya existe con ese teléfono y ese nombre, no lo duplica", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    await crear({ nombre: "ana prueba (FICTICIA)" });
    expect(s.estado.pacientes).toHaveLength(1);
    expect(s.estado.citas[0]!.paciente_id).toBe(ana.id);
  });

  it("fuera del horario de todos: lo dice, sin dar de alta a nadie ni llamar a la agenda", async () => {
    expect((await crear({ inicio: iso("08:00") })).cuerpo).toEqual({ resultado: "fuera_de_horario" });
    expect((await crear({ inicio: iso("17:30") })).cuerpo).toEqual({ resultado: "fuera_de_horario" });
    expect(s.estado.pacientes).toEqual([]);
    expect(s.llamadasA("POST", "/rest/v1/rpc/agendar_cita")).toEqual([]);
  });

  it("con los doctores de esa hora ocupados: choque por el doctor, sin dar de alta a nadie", async () => {
    s.cita({ doctor_id: RUIZ, inicio: t("12:00"), fin: t("13:00") });
    s.cita({ doctor_id: IBARRA, inicio: t("11:30"), fin: t("12:30") });
    expect((await crear()).cuerpo).toEqual({ resultado: "choque", por: "doctor" });
    expect(s.estado.pacientes).toEqual([]);
  });

  it("si otra pantalla le gana el hueco al primer doctor, prueba con el siguiente (sin citas, van por nombre)", async () => {
    s.estado.forzar.agendar_cita = [{ resultado: "choque", cita_id: null, version: null, choque_por: "doctor", choque_id: null }];
    const { cuerpo } = await crear();
    expect(cuerpo.resultado).toBe("listo");
    expect(s.llamadasA("POST", "/rest/v1/rpc/agendar_cita").map((l) => (l.cuerpo as { p_doctor: string }).p_doctor)).toEqual([IBARRA, RUIZ]);
  });

  it("si el paciente ya tiene otra cita a esa hora, choque por el paciente: otro doctor no lo arregla", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    // en Centro y con otro doctor: el asistente de Norte no la ve, pero la base sí
    s.cita({ doctor_id: "d0c00000-0000-4000-8000-000000000009", paciente_id: ana.id, inicio: t("12:30"), fin: t("13:00"), sucursal_id: CENTRO });
    expect((await crear()).cuerpo).toEqual({ resultado: "choque", por: "paciente" });
    expect(s.llamadasA("POST", "/rest/v1/rpc/agendar_cita")).toHaveLength(1);
  });

  it("un servicio que el catálogo no tiene: la cita entra sin él", async () => {
    const { cuerpo } = await crear({ servicio: "Blanqueamiento" });
    expect(cuerpo.cita.servicio).toBeNull();
    expect((s.llamadasA("POST", "/rest/v1/rpc/agendar_cita")[0]!.cuerpo as { p_servicio: unknown }).p_servicio).toBeNull();
  });
});

describe("buscar, mover y cancelar: solo las citas de ese teléfono", () => {
  const preparar = () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const hijo = s.paciente("Leo Prueba (ficticio)", E164); // la familia comparte el teléfono
    const otro = s.paciente("Otra Persona (ficticia)", "+527770000099");
    const suya = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: t("10:00"), fin: t("10:45"), sillon_id: SILLON_1, servicio_id: LIMPIEZA });
    const delHijo = s.cita({ doctor_id: IBARRA, paciente_id: hijo.id, inicio: t("15:00"), fin: t("15:30") });
    const ajena = s.cita({ doctor_id: IBARRA, paciente_id: otro.id, inicio: t("16:00"), fin: t("16:30") });
    return { suya, delHijo, ajena };
  };

  it("buscar trae las próximas citas del teléfono, de toda la familia y sin nombres", async () => {
    const { suya, delHijo } = preparar();
    const { cuerpo } = await pedirJson("buscar", { telefono: TELEFONO });
    expect(cuerpo).toEqual({
      citas: [
        // desde F2.3, con lo que contestó el paciente y su recordatorio (aquí, nada todavía)
        { id: suya.id, version: 1, inicio: iso("10:00"), fin: iso("10:45"), servicio: "Limpieza", doctor: "Dra. Ruiz (ficticia)", confirmacion: null, recordatorio: null },
        { id: delHijo.id, version: 1, inicio: iso("15:00"), fin: iso("15:30"), servicio: null, doctor: "Dr. Ibarra (ficticio)", confirmacion: null, recordatorio: null },
      ],
    });
    expect((s.llamadasA("POST", "/rest/v1/rpc/citas_del_telefono")[0]!.cuerpo as { p_telefono: string }).p_telefono).toBe(E164);
  });

  it("mover: con el mismo doctor y el mismo sillón si siguen libres", async () => {
    const { suya } = preparar();
    const { cuerpo } = await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: iso("11:00"), duracion_min: 45 });
    expect(cuerpo).toEqual({
      resultado: "listo",
      cita: { id: suya.id, version: 2, inicio: iso("11:00"), fin: iso("11:45"), servicio: "Limpieza", doctor: "Dra. Ruiz (ficticia)" },
    });
    expect(s.estado.citas.find((c) => c.id === suya.id)).toMatchObject({ doctor_id: RUIZ, sillon_id: SILLON_1 });
  });

  it("mover: si el sillón ya está ocupado a esa hora, la cita va a «Sin sillón»", async () => {
    const { suya } = preparar();
    s.cita({ doctor_id: IBARRA, inicio: t("11:00"), fin: t("12:00"), sillon_id: SILLON_1 });
    const { cuerpo } = await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: iso("11:00"), duracion_min: 45 });
    expect(cuerpo.resultado).toBe("listo");
    expect(s.estado.citas.find((c) => c.id === suya.id)).toMatchObject({ doctor_id: RUIZ, sillon_id: null });
  });

  it("mover a donde su doctor no atiende: con otro doctor; fuera del horario de todos, no", async () => {
    const { suya } = preparar();
    expect((await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: iso("14:00"), duracion_min: 45 })).cuerpo.resultado).toBe("listo");
    expect(s.estado.citas.find((c) => c.id === suya.id)?.doctor_id).toBe(IBARRA);
    expect((await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: iso("19:00"), duracion_min: 45 })).cuerpo).toEqual({
      resultado: "fuera_de_horario",
    });
  });

  it("mover con otro servicio: la cita cambia de hora y de servicio (con su versión), y el nuevo se liga por nombre", async () => {
    const { suya } = preparar();
    s.estado.servicios.push({ id: "5e000000-0000-4000-8000-000000000002", nombre: "Valoración", duracion_min: 30, precio: 350, activo: true });
    const { cuerpo } = await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: iso("11:00"), duracion_min: 30, servicio: "valoracion" });
    expect(cuerpo).toEqual({
      resultado: "listo",
      cita: { id: suya.id, version: 3, inicio: iso("11:00"), fin: iso("11:30"), servicio: "Valoración", doctor: "Dra. Ruiz (ficticia)" },
    });
    expect(s.estado.citas.find((c) => c.id === suya.id)).toMatchObject({ servicio_id: "5e000000-0000-4000-8000-000000000002", version: 3 });
    const [cambio] = s.llamadasA("PATCH", "/rest/v1/citas");
    expect(cambio?.busqueda).toContain("version=eq.2");
  });

  it("con una versión vieja: «cambio», sin tocarla", async () => {
    const { suya } = preparar();
    expect((await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, version: 7, inicio: iso("11:00"), duracion_min: 45 })).cuerpo).toEqual({
      resultado: "cambio",
    });
    expect(s.llamadasA("POST", "/rest/v1/rpc/mover_cita")).toEqual([]);
  });

  it("la cita de otro teléfono: 404, y no se mueve ni se cancela", async () => {
    const { ajena } = preparar();
    expect((await pedir("mover", { telefono: TELEFONO, cita: ajena.id, inicio: iso("11:00"), duracion_min: 30 })).status).toBe(404);
    expect((await pedir("cancelar", { telefono: TELEFONO, cita: ajena.id })).status).toBe(404);
    expect(s.estado.citas.find((c) => c.id === ajena.id)).toMatchObject({ estado: "agendada", version: 1 });
  });

  it("cancelar: listo; y si la base no lo deja (ya en el sillón), «no se puede»", async () => {
    const { suya, delHijo } = preparar();
    expect((await pedirJson("cancelar", { telefono: TELEFONO, cita: suya.id })).cuerpo).toEqual({ resultado: "listo" });
    expect(s.estado.citas.find((c) => c.id === suya.id)?.estado).toBe("cancelada");
    // con su motivo (F2.1): recepción ve en la ficha por qué se canceló
    expect(s.llamadasA("POST", "/rest/v1/rpc/cambiar_estado_cita")[0]!.cuerpo).toEqual({
      p_cita: suya.id,
      p_version: 1,
      p_estado: "cancelada",
      p_motivo: "El paciente la canceló por WhatsApp",
    });
    s.estado.forzar.cambiar_estado_cita = [{ status: 403, code: "42501", message: "no puedes cambiar el estado" }];
    expect((await pedirJson("cancelar", { telefono: TELEFONO, cita: delHijo.id })).cuerpo).toEqual({ resultado: "no_se_puede" });
  });
});

describe("clinica (F2.2): el catálogo y el horario que le dice la recepcionista al paciente", () => {
  const CAMPOS = "d0c00000-0000-4000-8000-000000000003";
  const clinica = (cuerpo: unknown = { desde: "2027-01-03", dias: 14 }) => pedirJson("clinica", cuerpo);

  it("los servicios activos por nombre, con su duración y su precio exacto (texto), sin ids", async () => {
    s.estado.servicios.push(
      { id: "5e000000-0000-4000-8000-000000000002", nombre: "Valoración", duracion_min: 30, precio: 350, activo: true },
      { id: "5e000000-0000-4000-8000-000000000003", nombre: "Endodoncia", duracion_min: 90, precio: 1250.5, activo: true },
      { id: "5e000000-0000-4000-8000-000000000004", nombre: "Blanqueamiento", duracion_min: 60, precio: 3000, activo: false },
    );
    const { status, cuerpo } = await clinica();
    expect(status).toBe(200);
    expect(cuerpo.servicios).toEqual([
      { nombre: "Endodoncia", duracion_min: 90, precio: "1250.50" },
      { nombre: "Limpieza", duracion_min: 45, precio: "600.00" },
      { nombre: "Valoración", duracion_min: 30, precio: "350.00" },
    ]);
    expect(RESPUESTA_CLINICA.parse(cuerpo)).toEqual(cuerpo);
    // el precio se pide como texto: el numeric de la base no pasa por un número de JavaScript, y no se redondea
    expect(new URLSearchParams(s.llamadasA("GET", "/rest/v1/servicios")[0]!.busqueda).get("select")).toMatch(/precio::text/);
    expect(JSON.stringify(cuerpo)).not.toMatch(/5e000000|Blanqueamiento/);
  });

  it("la semana de Norte: la unión de los turnos de sus doctores activos, con el turno partido y los días sin nadie", async () => {
    s.estado.horarios.push(
      { doctor_id: RUIZ, sucursal_id: NORTE, dia: 3, abre: "09:00:00", cierra: "13:00:00" },
      { doctor_id: RUIZ, sucursal_id: NORTE, dia: 3, abre: "16:00:00", cierra: "20:00:00" },
      { doctor_id: CAMPOS, sucursal_id: NORTE, dia: 4, abre: "09:00:00", cierra: "14:00:00" }, // ya no está activo
    );
    s.estado.doctores.push({ id: CAMPOS, nombre: "Dr. Campos (ficticio)", activo: false });
    const { cuerpo } = await clinica();
    // el lunes, Ruiz de 9 a 13 e Ibarra de 11 a 18; el martes Ibarra atiende en Centro, no en Norte
    expect(cuerpo.semana).toEqual([
      { dia: 1, abierto: [{ abre: "09:00", cierra: "18:00" }] },
      { dia: 2, abierto: [] },
      { dia: 3, abierto: [{ abre: "09:00", cierra: "13:00" }, { abre: "16:00", cierra: "20:00" }] },
      { dia: 4, abierto: [] },
      { dia: 5, abierto: [] },
      { dia: 6, abierto: [] },
      { dia: 7, abierto: [] },
    ]);
    expect(cuerpo.zona).toBe("America/Mexico_City");
    expect(cuerpo.fechas).toEqual([]);
  });

  it("las fechas distintas: el festivo, la apertura de un sábado y las vacaciones que cambian lo abierto, sin motivos ni nombres", async () => {
    s.estado.cerrados.push(
      { sucursal_id: NORTE, doctor_id: null, desde: LUNES, hasta: LUNES, motivo: "Día festivo (ficticio)" },
      { sucursal_id: NORTE, doctor_id: RUIZ, desde: "2027-01-11", hasta: "2027-01-11", motivo: "Vacaciones de la Dra. Ruiz (ficticias)" },
    );
    s.estado.abiertos.push({ sucursal_id: NORTE, doctor_id: RUIZ, fecha: "2027-01-09", abre: "10:00:00", cierra: "13:00:00", motivo: "Campaña (ficticia)" });
    const { cuerpo } = await clinica({ desde: "2027-01-03", dias: 14 });
    expect(cuerpo.fechas).toEqual([
      { fecha: "2027-01-04", abierto: [] },
      { fecha: "2027-01-09", abierto: [{ abre: "10:00", cierra: "13:00" }] },
      { fecha: "2027-01-11", abierto: [{ abre: "11:00", cierra: "18:00" }] }, // sin Ruiz, solo Ibarra
    ]);
    expect(RESPUESTA_CLINICA.parse(cuerpo)).toEqual(cuerpo);
    expect(JSON.stringify(cuerpo)).not.toMatch(/festivo|Vacaciones|Campaña|Ruiz|Ibarra|d0c00000/);
    // lo pide de su sucursal, como ocupados
    expect(s.llamadasA("GET", "/rest/v1/dias_cerrados")[0]!.busqueda).toContain(`sucursal_id=eq.${NORTE}`);
    expect(s.llamadasA("GET", "/rest/v1/dias_abiertos")[0]!.busqueda).toContain(`sucursal_id=eq.${NORTE}`);
    // fuera de la ventana, nada
    expect((await clinica({ desde: "2027-01-12", dias: 5 })).cuerpo.fechas).toEqual([]);
  });

  it("si no puede leer el catálogo, los horarios, los doctores o lo de por fecha: 502, y no inventa nada", async () => {
    for (const tabla of ["servicios", "horarios_doctor", "doctores", "dias_cerrados", "dias_abiertos"]) {
      s.estado.falla = tabla;
      expect((await pedir("clinica", { desde: LUNES })).status, tabla).toBe(502);
    }
  });

  it("los datos que no sirven son 400; con la llave revocada, 401", async () => {
    expect((await pedir("clinica", { desde: "2027-02-30" })).status).toBe(400);
    expect((await pedir("clinica", { desde: LUNES, dias: 61 })).status).toBe(400);
    s.estado.miembro.activo = false;
    expect((await pedir("clinica", { desde: LUNES })).status).toBe(401);
  });
});

describe("el doctor al confirmar (F2.2): su nombre, nunca el de pacientes", () => {
  const CAMPOS = "d0c00000-0000-4000-8000-000000000003";

  it("crear dice con qué doctor quedó la cita", async () => {
    // a las 10 solo atiende Ruiz (Ibarra entra a las 11)
    const { cuerpo } = await pedirJson("crear", { telefono: TELEFONO, nombre: "Ana Prueba (ficticia)", servicio: "Limpieza", inicio: iso("10:00"), duracion_min: 45 });
    expect(cuerpo.cita.doctor).toBe("Dra. Ruiz (ficticia)");
    expect(CITA_DEL_ASISTENTE.parse(cuerpo.cita)).toEqual(cuerpo.cita);
    expect(JSON.stringify(cuerpo)).not.toContain("Ana Prueba");
  });

  it("mover dice el doctor con que quedó: el mismo si sigue libre, u otro si el suyo no atiende a esa hora", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const suya = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: t("10:00"), fin: t("10:45") });
    expect((await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: iso("11:00"), duracion_min: 45 })).cuerpo.cita.doctor).toBe("Dra. Ruiz (ficticia)");
    const aOtro = await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: iso("14:00"), duracion_min: 45 });
    expect(aOtro.cuerpo.cita.doctor).toBe("Dr. Ibarra (ficticio)");
    expect(CITA_DEL_ASISTENTE.parse(aOtro.cuerpo.cita)).toEqual(aOtro.cuerpo.cita);
  });

  it("buscar trae el doctor de cada cita, también el de uno que ya no está activo, y ningún nombre de paciente", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    s.estado.doctores.push({ id: CAMPOS, nombre: "Dr. Campos (ficticio)", activo: false });
    s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: t("10:00"), fin: t("10:45") });
    s.cita({ doctor_id: CAMPOS, paciente_id: ana.id, inicio: t("12:00"), fin: t("12:30") });
    const { cuerpo } = await pedirJson("buscar", { telefono: TELEFONO });
    expect(cuerpo.citas.map((c: { doctor: string | null }) => c.doctor)).toEqual(["Dra. Ruiz (ficticia)", "Dr. Campos (ficticio)"]);
    // desde F2.3, la cita de buscar trae además su confirmación y su recordatorio: se revisa con su contrato
    for (const c of cuerpo.citas) expect(CITA_BUSCADA.parse(c)).toEqual(c);
    expect(JSON.stringify(cuerpo)).not.toContain("Ana Prueba");
  });

  it("sin citas, buscar no lee doctores; si no puede leerlos, 502 (no contesta a medias)", async () => {
    expect((await pedirJson("buscar", { telefono: TELEFONO })).cuerpo).toEqual({ citas: [] });
    expect(s.llamadasA("GET", "/rest/v1/doctores")).toEqual([]);
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: t("10:00"), fin: t("10:45") });
    s.estado.falla = "doctores";
    expect((await pedir("buscar", { telefono: TELEFONO })).status).toBe(502);
  });
});

describe("los recordatorios y la confirmación (F2.3; docs/decisiones/0016)", () => {
  // Mañana en Norte (Cuernavaca): por-recordar y confirmar solo valen para citas por venir, así que van en fechas relativas
  const ZONA = "America/Mexico_City";
  const MANANA = masDias(fechaLocalYMD(new Date(), ZONA), 1);
  const manana = (hora: string) => instanteLocal(`${MANANA}T${hora}:00`, ZONA);

  it("por-recordar: las citas de mañana de su sucursal, con el teléfono en E.164 y solo el primer nombre", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const luis = s.paciente("Luis Prueba (ficticio)", "+527770000002");
    const suya = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("10:00"), fin: manana("10:45"), version: 3 });
    s.cita({ doctor_id: IBARRA, paciente_id: luis.id, inicio: manana("12:00"), fin: manana("12:30"), recordatorio_en: new Date() });
    s.cita({ doctor_id: IBARRA, paciente_id: luis.id, inicio: manana("13:00"), fin: manana("13:30"), confirmacion: "confirmada" });
    s.cita({ doctor_id: IBARRA, sucursal_id: CENTRO, paciente_id: luis.id, inicio: manana("09:00"), fin: manana("09:30") });
    const pasado = masDias(MANANA, 1);
    s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: instanteLocal(`${pasado}T10:00:00`, ZONA), fin: instanteLocal(`${pasado}T10:30:00`, ZONA) });

    const { status, cuerpo } = await pedirJson("por-recordar", {});
    expect(status).toBe(200);
    expect(RESPUESTA_POR_RECORDAR.parse(cuerpo)).toEqual(cuerpo);
    expect(cuerpo).toEqual({
      fecha: MANANA,
      zona: ZONA,
      citas: [{ id: suya.id, version: 3, inicio: manana("10:00").toISOString(), fin: manana("10:45").toISOString(), telefono: E164, nombre: "Ana" }],
    });
    expect(JSON.stringify(cuerpo)).not.toContain("Prueba");
    expect(s.llamadasA("POST", "/rest/v1/rpc/citas_por_recordar").map((l) => l.cuerpo)).toEqual([{ p_empresa: s.estado.miembro.empresa_id }]);
  });

  it("por-recordar: una fecha que mande el bot no cuenta (no hay forma de pedir otro día); si la base falla, 502", async () => {
    await pedirJson("por-recordar", { fecha: "2026-12-24" });
    expect(s.llamadasA("POST", "/rest/v1/rpc/citas_por_recordar").map((l) => l.cuerpo)).toEqual([{ p_empresa: s.estado.miembro.empresa_id }]);
    s.estado.forzar.citas_por_recordar = [{ status: 500, code: "XX000", message: "la base falló (prueba)" }];
    expect((await pedir("por-recordar", {})).status).toBe(502);
  });

  it("recordatorio: lo aparta una vez («ya» la segunda), lo suelta, y con otra versión contesta «cambio»", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const suya = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("10:00"), fin: manana("10:45") });
    const recordatorio = async (cuerpo: unknown) => {
      const r = await pedirJson("recordatorio", cuerpo);
      expect(r.status).toBe(200);
      return RESPUESTA_RECORDATORIO.parse(r.cuerpo).resultado;
    };
    expect(await recordatorio({ cita: suya.id, version: 1, accion: "apartar" })).toBe("listo");
    expect(await recordatorio({ cita: suya.id, version: 1, accion: "apartar" })).toBe("ya");
    expect(await recordatorio({ cita: suya.id, version: 1, accion: "soltar" })).toBe("listo");
    expect(s.estado.citas.find((c) => c.id === suya.id)?.recordatorio_en).toBeNull();
    expect(await recordatorio({ cita: suya.id, version: 7, accion: "apartar" })).toBe("cambio");
    expect(s.llamadasA("POST", "/rest/v1/rpc/recordatorio_de_cita").map((l) => l.cuerpo)).toEqual([
      { p_cita: suya.id, p_version: 1, p_apartar: true },
      { p_cita: suya.id, p_version: 1, p_apartar: true },
      { p_cita: suya.id, p_version: 1, p_apartar: false },
      { p_cita: suya.id, p_version: 7, p_apartar: true },
    ]);
  });

  it("recordatorio de una cancelada: «no_se_puede»; de otra sucursal, la base no lo deja (403)", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const cancelada = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("10:00"), fin: manana("10:45"), estado: "cancelada" });
    expect((await pedirJson("recordatorio", { cita: cancelada.id, version: 1, accion: "apartar" })).cuerpo).toEqual({ resultado: "no_se_puede" });
    const deCentro = s.cita({ doctor_id: IBARRA, sucursal_id: CENTRO, paciente_id: ana.id, inicio: manana("12:00"), fin: manana("12:30") });
    expect((await pedir("recordatorio", { cita: deCentro.id, version: 1, accion: "apartar" })).status).toBe(403);
  });

  it("confirmar: solo las citas de ese teléfono, con su versión; la vieja da «cambio» sin tocar la base", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const suya = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("10:00"), fin: manana("10:45") });
    const confirmar = async (cuerpo: Record<string, unknown>) => {
      const r = await pedirJson("confirmar", { telefono: TELEFONO, cita: suya.id, ...cuerpo });
      return r.status === 200 ? RESPUESTA_CONFIRMAR.parse(r.cuerpo).resultado : r.status;
    };
    expect(await confirmar({ version: 1, respuesta: "confirmada" })).toBe("listo");
    expect(s.estado.citas.find((c) => c.id === suya.id)?.confirmacion).toBe("confirmada");
    expect(await confirmar({ respuesta: "no_puede" })).toBe("listo");
    expect(s.estado.citas.find((c) => c.id === suya.id)?.confirmacion).toBe("no_puede");
    expect(s.llamadasA("POST", "/rest/v1/rpc/confirmar_cita").map((l) => l.cuerpo)).toEqual([
      { p_cita: suya.id, p_version: 1, p_respuesta: "confirmada" },
      { p_cita: suya.id, p_version: 1, p_respuesta: "no_puede" },
    ]);
    expect(await confirmar({ version: 9, respuesta: "confirmada" })).toBe("cambio");
    expect(s.llamadasA("POST", "/rest/v1/rpc/confirmar_cita")).toHaveLength(2);
    // la de otro teléfono: como mover y cancelar
    expect((await pedir("confirmar", { telefono: "5217770000099", cita: suya.id, respuesta: "confirmada" })).status).toBe(404);
  });

  it("buscar trae lo que contestó el paciente y cuándo salió su recordatorio", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const cuando = new Date("2026-10-21T16:00:03Z");
    s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("10:00"), fin: manana("10:45"), confirmacion: "confirmada", recordatorio_en: cuando });
    s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("11:00"), fin: manana("11:30") });
    const { cuerpo } = await pedirJson("buscar", { telefono: TELEFONO });
    for (const c of cuerpo.citas) expect(CITA_BUSCADA.parse(c)).toEqual(c);
    expect(cuerpo.citas.map((c: { confirmacion: string | null; recordatorio: string | null }) => [c.confirmacion, c.recordatorio])).toEqual([
      ["confirmada", cuando.toISOString()],
      [null, null],
    ]);
  });

  it("mover la cita a otra hora le quita la confirmación y el recordatorio (como en la base)", async () => {
    // la Dra. Ruiz atiende mañana en Norte, sea el día que sea (1 = lunes … 7 = domingo)
    s.estado.horarios.push({ doctor_id: RUIZ, sucursal_id: NORTE, dia: new Date(`${MANANA}T12:00:00Z`).getUTCDay() || 7, abre: "09:00:00", cierra: "18:00:00" });
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const suya = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("10:00"), fin: manana("10:45"), confirmacion: "confirmada", recordatorio_en: new Date() });
    const r = await pedirJson("mover", { telefono: TELEFONO, cita: suya.id, inicio: manana("11:00").toISOString(), duracion_min: 45 });
    expect(r.cuerpo.resultado).toBe("listo");
    expect(CITA_DEL_ASISTENTE.parse(r.cuerpo.cita)).toEqual(r.cuerpo.cita);
    const movida = s.estado.citas.find((c) => c.id === suya.id)!;
    expect([movida.confirmacion, movida.recordatorio_en]).toEqual([null, null]);
  });

  it("los datos que no sirven son 400: otra respuesta, sin versión al apartar, o una acción que no existe", async () => {
    const ana = s.paciente("Ana Prueba (ficticia)", E164);
    const suya = s.cita({ doctor_id: RUIZ, paciente_id: ana.id, inicio: manana("10:00"), fin: manana("10:45") });
    expect((await pedir("confirmar", { telefono: TELEFONO, cita: suya.id, respuesta: "si" })).status).toBe(400);
    expect((await pedir("recordatorio", { cita: suya.id, accion: "apartar" })).status).toBe(400);
    expect((await pedir("recordatorio", { cita: suya.id, version: 1, accion: "mandar" })).status).toBe(400);
  });
});
