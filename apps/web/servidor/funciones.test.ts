import { beforeEach, describe, expect, it } from "vitest";
import { restablecerAcceso } from "./acceso";
import { darDeAlta } from "./alta";
import { cambiarContrasena } from "./contrasena";
import { CUENTA_NUEVA, supabaseFalso } from "./supabaseFalso";

const EMPRESA = "e1e00000-0000-4000-8000-000000000001";
const NORTE = "22222222-2222-4222-8222-222222222222";
const DUENA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RECEPCION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const ALTA = { empresa: EMPRESA, correo: "nueva@ejemplo.test", nombre: "Recepción nueva (ficticia)", puesto: "recepcion", sucursales: [NORTE] };

const peticion = (ruta: string, cuerpo: unknown, token?: string, metodo = "POST") =>
  new Request(`http://localhost${ruta}`, {
    method: metodo,
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    ...(metodo === "POST" && { body: JSON.stringify(cuerpo) }),
  });

let s: Awaited<ReturnType<typeof supabaseFalso>>;
beforeEach(async () => {
  s = await supabaseFalso();
  s.estado.miembros.set(`${EMPRESA}|${DUENA}`, { puesto: "dueno", activo: true });
  s.estado.miembros.set(`${EMPRESA}|${RECEPCION}`, { puesto: "recepcion", activo: true });
});

describe("POST /api/personal (el alta)", () => {
  const alta = (cuerpo: unknown, token?: string, metodo?: string) => darDeAlta(peticion("/api/personal", cuerpo, token, metodo), s.entorno);

  it("la dueña da de alta: cuenta con contraseña temporal y alta con SU token", async () => {
    const tokenDuena = await s.token(DUENA);
    const r = await alta(ALTA, tokenDuena);
    expect(r.status).toBe(201);
    const cuerpo = await r.json();
    expect(cuerpo).toMatchObject({ usuario_id: CUENTA_NUEVA, correo: "nueva@ejemplo.test" });
    expect(cuerpo.contrasena_temporal).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);

    // La cuenta, con la llave secreta: confirmada (sin correo), con la temporal y su marca
    const [cuenta] = s.llamadasA("POST", "/auth/v1/admin/users");
    expect(cuenta?.apikey).toBe("llave-secreta-falsa");
    expect(cuenta?.cuerpo).toMatchObject({
      email: "nueva@ejemplo.test",
      password: cuerpo.contrasena_temporal,
      email_confirm: true,
      app_metadata: { contrasena_temporal: true },
    });
    // El alta en la empresa, con la llave publicable y el token de la dueña: la base aplica sus reglas
    const [rpc] = s.llamadasA("POST", "/rest/v1/rpc/alta_de_personal");
    expect(rpc?.apikey).toBe("llave-publicable-falsa");
    expect(rpc?.autorizacion).toBe(`Bearer ${tokenDuena}`);
    expect(rpc?.cuerpo).toEqual({
      p_empresa: EMPRESA,
      p_usuario: CUENTA_NUEVA,
      p_nombre: "Recepción nueva (ficticia)",
      p_puesto: "recepcion",
      p_sucursales: [NORTE],
    });
    // Y nadie leyó datos con la llave secreta
    expect(s.estado.llamadas.filter((l) => l.ruta.startsWith("/rest/") && l.apikey === "llave-secreta-falsa")).toEqual([]);
  });

  it("sin token, 401; con un token firmado por otra llave o vencido, también", async () => {
    expect((await alta(ALTA)).status).toBe(401);
    expect((await alta(ALTA, await s.token(DUENA, {}, { firma: "otra" }))).status).toBe(401);
    expect((await alta(ALTA, await s.token(DUENA, {}, { vence: -60 }))).status).toBe(401);
    expect((await alta(ALTA, "esto-no-es-un-jwt")).status).toBe(401);
    expect(s.llamadasA("POST", "/auth/v1/admin/users")).toEqual([]);
  });

  it("sin el segundo factor o con la contraseña temporal, 403 y no crea nada", async () => {
    expect((await alta(ALTA, await s.token(DUENA, { aal: "aal1" }))).status).toBe(403);
    const temporal = await s.token(DUENA, { app_metadata: { contrasena_temporal: true } });
    expect((await alta(ALTA, temporal)).status).toBe(403);
    expect(s.llamadasA("POST", "/auth/v1/admin/users")).toEqual([]);
  });

  it("quien no es dueño de esa empresa, 403 antes de crear la cuenta", async () => {
    expect((await alta(ALTA, await s.token(RECEPCION))).status).toBe(403);
    const otraEmpresa = { ...ALTA, empresa: "e1e00000-0000-4000-8000-000000000002" };
    expect((await alta(otraEmpresa, await s.token(DUENA))).status).toBe(403);
    s.estado.miembros.set(`${EMPRESA}|${DUENA}`, { puesto: "dueno", activo: false });
    expect((await alta(ALTA, await s.token(DUENA))).status).toBe(403);
    expect(s.llamadasA("POST", "/auth/v1/admin/users")).toEqual([]);
  });

  it("datos que no sirven, 400 con el mensaje de cada campo", async () => {
    const r = await alta({ ...ALTA, correo: "no-es-correo", sucursales: [] }, await s.token(DUENA));
    expect(r.status).toBe(400);
    expect((await r.json()).campos).toEqual({ correo: "Escribe un correo válido.", sucursales: "Elige al menos una sucursal." });
    expect((await alta({ ...ALTA, puesto: "dueno" }, await s.token(DUENA))).status).toBe(400);
  });

  it("un correo que ya tiene cuenta, 409 y no toca la base", async () => {
    s.estado.correos.add("nueva@ejemplo.test");
    const r = await alta(ALTA, await s.token(DUENA));
    expect(r.status).toBe(409);
    expect((await r.json()).campos).toEqual({ correo: "Ya hay una cuenta con ese correo." });
    expect(s.llamadasA("POST", "/rest/v1/rpc/alta_de_personal")).toEqual([]);
  });

  it("si la base dice que no, la cuenta recién creada se borra", async () => {
    s.estado.falloDeLaBase = { status: 403, code: "42501", message: "new row violates row-level security policy" };
    const r = await alta(ALTA, await s.token(DUENA));
    expect(r.status).toBe(403);
    const [borrada] = s.llamadasA("DELETE", `/auth/v1/admin/users/${CUENTA_NUEVA}`);
    expect(borrada?.apikey).toBe("llave-secreta-falsa");

    s.estado.correos.clear();
    s.estado.falloDeLaBase = { status: 400, code: "22023", message: "esa ficha de doctor no existe o ya tiene usuario" };
    const r2 = await alta({ ...ALTA, puesto: "doctor", doctor: "33333333-3333-4333-8333-333333333333" }, await s.token(DUENA));
    expect(r2.status).toBe(400);
    expect((await r2.json()).error).toBe("esa ficha de doctor no existe o ya tiene usuario");
    expect(s.llamadasA("DELETE", `/auth/v1/admin/users/${CUENTA_NUEVA}`)).toHaveLength(2);
  });

  it("solo recibe POST", async () => {
    expect((await alta(undefined, await s.token(DUENA), "GET")).status).toBe(405);
  });
});

describe("POST /api/contrasena (cambiar la temporal)", () => {
  const cambiar = (cuerpo: unknown, token?: string) => cambiarContrasena(peticion("/api/contrasena", cuerpo, token), s.entorno);
  const temporal = { app_metadata: { provider: "email", contrasena_temporal: true } };

  it("pone la nueva y quita la marca en el mismo paso, con la llave secreta", async () => {
    const r = await cambiar({ nueva: "una-contraseña-larga" }, await s.token(RECEPCION, temporal));
    expect(r.status).toBe(204);
    const [cambio] = s.llamadasA("PUT", `/auth/v1/admin/users/${RECEPCION}`);
    expect(cambio?.apikey).toBe("llave-secreta-falsa");
    expect(cambio?.cuerpo).toEqual({ password: "una-contraseña-larga", app_metadata: { contrasena_temporal: false } });
  });

  it("solo con el segundo factor y solo si la contraseña es temporal", async () => {
    expect((await cambiar({ nueva: "una-contraseña-larga" })).status).toBe(401);
    expect((await cambiar({ nueva: "una-contraseña-larga" }, await s.token(RECEPCION, { ...temporal, aal: "aal1" }))).status).toBe(403);
    expect((await cambiar({ nueva: "una-contraseña-larga" }, await s.token(RECEPCION))).status).toBe(409);
    expect(s.llamadasA("PUT", `/auth/v1/admin/users/${RECEPCION}`)).toEqual([]);
  });

  it("una contraseña corta, 400 con su mensaje", async () => {
    const r = await cambiar({ nueva: "corta" }, await s.token(RECEPCION, temporal));
    expect(r.status).toBe(400);
    expect((await r.json()).campos).toEqual({ nueva: "Usa al menos 10 caracteres." });
  });
});


// La holgura de la fase 1 (CRM-H1; docs/decisiones/0012): recuperar el acceso sin llamar a YaContesto
describe("POST /api/acceso (restablecer la contraseña o el código)", () => {
  const restablecer = (cuerpo: unknown, token?: string, metodo?: string) =>
    restablecerAcceso(peticion("/api/acceso", cuerpo, token, metodo), s.entorno);
  const CODIGO = { empresa: EMPRESA, usuario: RECEPCION, que: "codigo" };
  const CONTRASENA = { ...CODIGO, que: "contrasena" };
  const enAuth = () => s.estado.llamadas.filter((l) => l.ruta.startsWith("/auth/v1/admin/"));
  const posicion = (metodo: string, ruta: string | RegExp) =>
    s.estado.llamadas.findIndex((l) => l.metodo === metodo && (typeof ruta === "string" ? l.ruta === ruta : ruta.test(l.ruta)));

  it("contraseña: primero el renglón con el token de la dueña; luego una temporal marcada, que vuelve una sola vez", async () => {
    const tokenDuena = await s.token(DUENA);
    const r = await restablecer(CONTRASENA, tokenDuena);
    expect(r.status).toBe(200);
    const { contrasena_temporal } = await r.json();
    expect(contrasena_temporal).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);

    // El renglón, con la llave publicable y el token de la dueña: la base decide y la bitácora la anota
    const [renglon] = s.llamadasA("POST", "/rest/v1/restablecimientos");
    expect(renglon?.apikey).toBe("llave-publicable-falsa");
    expect(renglon?.autorizacion).toBe(`Bearer ${tokenDuena}`);
    expect(renglon?.cuerpo).toEqual({ empresa_id: EMPRESA, usuario_id: RECEPCION, que: "contrasena" });
    // La contraseña, con la llave secreta y después del renglón: marcada, así que al entrar elige la suya
    const [cambio] = s.llamadasA("PUT", `/auth/v1/admin/users/${RECEPCION}`);
    expect(cambio?.apikey).toBe("llave-secreta-falsa");
    expect(cambio?.cuerpo).toEqual({ password: contrasena_temporal, app_metadata: { contrasena_temporal: true } });
    expect(posicion("POST", "/rest/v1/restablecimientos")).toBeLessThan(posicion("PUT", `/auth/v1/admin/users/${RECEPCION}`));
    // Ni un dato se leyó con la llave secreta
    expect(s.estado.llamadas.filter((l) => l.ruta.startsWith("/rest/") && l.apikey === "llave-secreta-falsa")).toEqual([]);
  });

  it("código: se borran todos sus factores con la llave secreta, y al entrar inscribe uno nuevo", async () => {
    s.estado.factores.set(RECEPCION, [
      { id: "f0000000-0000-4000-8000-000000000001", status: "verified" },
      { id: "f0000000-0000-4000-8000-000000000002", status: "unverified" },
    ]);
    const r = await restablecer(CODIGO, await s.token(DUENA));
    expect(r.status).toBe(204);
    expect(s.estado.factores.get(RECEPCION)).toEqual([]);
    const borrados = s.estado.llamadas.filter((l) => l.metodo === "DELETE" && l.ruta.includes(`/admin/users/${RECEPCION}/factors/`));
    expect(borrados).toHaveLength(2);
    expect(borrados.every((l) => l.apikey === "llave-secreta-falsa")).toBe(true);
    expect(posicion("POST", "/rest/v1/restablecimientos")).toBeLessThan(posicion("GET", /\/factors$/));
    // la contraseña no se toca
    expect(s.llamadasA("PUT", `/auth/v1/admin/users/${RECEPCION}`)).toEqual([]);
  });

  it("si la base dice que no (no es dueña, es ella misma, el asistente, otra clínica…), 403 y Auth no se toca", async () => {
    s.estado.falloDelRestablecimiento = { status: 403, code: "42501", message: "new row violates row-level security policy" };
    const r = await restablecer(CONTRASENA, await s.token(DUENA));
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("No puedes restablecerle el acceso a esa persona.");
    expect(enAuth()).toEqual([]);
  });

  it("sin token, 401; sin el segundo factor o con la contraseña temporal, 403; en ningún caso se toca nada", async () => {
    expect((await restablecer(CODIGO)).status).toBe(401);
    expect((await restablecer(CODIGO, await s.token(DUENA, { aal: "aal1" }))).status).toBe(403);
    expect((await restablecer(CODIGO, await s.token(DUENA, { app_metadata: { contrasena_temporal: true } }))).status).toBe(403);
    expect(s.llamadasA("POST", "/rest/v1/restablecimientos")).toEqual([]);
    expect(enAuth()).toEqual([]);
  });

  it("datos que no sirven, 400 con el mensaje de cada campo", async () => {
    const r = await restablecer({ ...CODIGO, que: "todo", usuario: "Luis" }, await s.token(DUENA));
    expect(r.status).toBe(400);
    expect(Object.keys((await r.json()).campos).sort()).toEqual(["que", "usuario"]);
    expect(s.llamadasA("POST", "/rest/v1/restablecimientos")).toEqual([]);
  });

  it("si Auth falla después del renglón, 502: el intento queda en la bitácora y se puede repetir", async () => {
    s.estado.falloDeAuth = 500;
    const r = await restablecer(CONTRASENA, await s.token(DUENA));
    expect(r.status).toBe(502);
    expect((await r.json()).contrasena_temporal).toBeUndefined();
    expect(s.llamadasA("POST", "/rest/v1/restablecimientos")).toHaveLength(1);
  });

  it("solo recibe POST", async () => {
    expect((await restablecer(undefined, await s.token(DUENA), "GET")).status).toBe(405);
  });
});
