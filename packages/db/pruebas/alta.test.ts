import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { avisoDePrivacidadValido, leerPlantilla } from "@crm/dominio/plantilla";
import { crear, ensayo, filasDelAlta, type Destino, type FilasDelAlta } from "../semilla/alta";
import { libroDePlantilla, PILOTO_FICTICIO } from "../semilla/plantilla";
import { baseNueva } from "./entorno";

/**
 * El alta de una clínica (F2.0; docs/decisiones/0013): las filas que arma alta.ts desde la plantilla entran en la base
 * de verdad (las migraciones, con sus restricciones, sus reglas por fila y su bitácora) por el mismo camino que en la
 * nube: crear(), con un destino que hace aquí lo que la API hace allá, como la llave secreta. Lo que dice el ensayo es lo
 * que queda, tabla por tabla; y si algo truena a medias, no queda nada.
 */

/** Lo que hace la API con la llave secreta, en PGlite: el rol service_role; las cuentas de Auth, como postgres */
async function destinoPGlite(db: PGlite, fallaEn?: string): Promise<Destino> {
  const comoLaLlave = async () => {
    await db.query("select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false)");
    await db.query("set role service_role");
  };
  await comoLaLlave();
  return {
    insertar: async (tabla, filas) => {
      if (tabla === fallaEn) throw new Error(`falla a propósito en ${tabla}`);
      const columnas = Object.keys(filas[0]!).join(", ");
      await db.query(`insert into public.${tabla} (${columnas}) select ${columnas} from jsonb_populate_recordset(null::public.${tabla}, $1::jsonb)`, [
        JSON.stringify(filas),
      ]);
    },
    ligarFicha: (doctor, usuario) => db.query("update public.doctores set usuario_id = $2 where id = $1", [doctor, usuario]),
    crearCuenta: async (correo) => {
      await db.query("reset role");
      const r = await db.query<{ id: string }>(
        `insert into auth.users (id, email, raw_app_meta_data) values (gen_random_uuid(), $1, '{"contrasena_temporal": true}') returning id::text`,
        [correo],
      );
      await comoLaLlave();
      return r.rows[0]!.id;
    },
    borrarCuenta: async (id) => {
      await db.query("reset role");
      await db.query("delete from auth.users where id = $1", [id]);
      await comoLaLlave();
    },
    borrarEmpresa: (id) => db.query("delete from public.empresas where id = $1", [id]),
  };
}

/** Lo que quedó en la base de esa empresa, con los mismos nombres que el ensayo */
async function enLaBase(db: PGlite, f: FilasDelAlta) {
  await db.query("reset role");
  const e = f.empresas[0]!.id;
  const correos = f.cuentas.map((c) => c.correo);
  const r = await db.query<Record<string, number>>(
    `select
       (select count(*) from public.empresas where id = $1)::int as empresas,
       (select count(*) from public.sucursales where empresa_id = $1)::int as sucursales,
       (select count(*) from public.sillones where empresa_id = $1)::int as sillones,
       (select count(*) from public.servicios where empresa_id = $1)::int as servicios,
       (select count(*) from public.doctores where empresa_id = $1)::int as doctores,
       (select count(*) from public.horarios_doctor where empresa_id = $1)::int as horarios_doctor,
       (select count(*) from auth.users where email = any ($2::text[]))::int as cuentas,
       (select count(*) from public.miembros where empresa_id = $1)::int as miembros,
       (select count(*) from public.miembro_sucursales where empresa_id = $1)::int as miembro_sucursales,
       (select count(*) from public.doctores where empresa_id = $1 and usuario_id is not null)::int as doctores_con_cuenta`,
    [e, correos],
  );
  return r.rows[0]!;
}

/** Una consulta como alguien de la app, con su segundo factor (pruebas.como), dentro de una transacción que se deshace */
async function como<T>(db: PGlite, usuario: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("reset role");
  await db.query("begin");
  try {
    await db.query("select pruebas.como($1::uuid)", [usuario]);
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.query("rollback");
  }
}

async function pilotoLeido() {
  const lectura = await leerPlantilla(await libroDePlantilla(PILOTO_FICTICIO));
  if (!lectura.ok) throw new Error(lectura.errores.join("\n"));
  return lectura;
}

describe("el alta de una clínica (F2.0)", () => {
  it("la Clínica Piloto Ficticia: el ensayo es lo que queda en la base, tabla por tabla, y cada quien ve lo suyo", async () => {
    const { plantilla, avisos } = await pilotoLeido();
    expect(avisos).toEqual([
      "Doctores, renglón 4: Dra. Inés Invitada Ficticia no tiene correo: su ficha se crea, pero no entra al CRM.",
      "Doctores, renglón 3: Dr. Ramón Piloto Ficticio entra con la cuenta de dueño de Ramón Piloto (ficticio), ligada a su ficha.",
    ]);
    const f = filasDelAlta(plantilla);
    // 2 sucursales, 3 sillones, 6 servicios, 3 doctores; los horarios por día: Lucía 10 (turno partido), Ramón 5, Inés 1;
    // 4 cuentas (Ramón dueño y doctor, Marta, recepción de Matriz y Lucía), y 2 sucursales asignadas (recepción y Lucía)
    expect(ensayo(f)).toEqual({
      empresas: 1,
      sucursales: 2,
      sillones: 3,
      servicios: 6,
      doctores: 3,
      horarios_doctor: 16,
      cuentas: 4,
      miembros: 4,
      miembro_sucursales: 2,
      doctores_con_cuenta: 2,
    });

    const db = await baseNueva();
    try {
      await db.query("select pruebas.escenario()"); // las dos empresas de las pruebas de permisos, para ver que no se cruzan
      const credenciales = await crear(await destinoPGlite(db), f);
      expect(credenciales.map((c) => [c.correo, c.puesto])).toEqual([
        ["ramon@piloto.ejemplo.test", "dueno"],
        ["marta@piloto.ejemplo.test", "dueno"],
        ["recepcion.matriz@piloto.ejemplo.test", "recepcion"],
        ["dra.lucia@piloto.ejemplo.test", "doctor"],
      ]);
      expect(credenciales.every((c) => /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(c.contrasena)), "cada una con su contraseña temporal").toBe(true);
      expect(await enLaBase(db, f), "lo que quedó en la base es lo que dijo el ensayo").toEqual(ensayo(f));

      const e = f.empresas[0]!.id;
      const [empresa] = (
        await db.query<{ nombre: string; aviso_de_privacidad: string; demostracion: boolean }>(
          "select nombre, aviso_de_privacidad, demostracion from public.empresas where id = $1",
          [e],
        )
      ).rows;
      expect(empresa).toEqual({
        nombre: "Clínica Piloto Ficticia",
        aviso_de_privacidad: "https://clinica-piloto-ficticia.example/aviso-de-privacidad",
        demostracion: false,
      });
      // La bitácora anota cada alta a nombre del sistema (la llave secreta), y la ficha ligada como cambio
      const bitacora = (
        await db.query<{ operacion: string; n: number; del_sistema: boolean }>(
          "select operacion, count(*)::int as n, bool_and(usuario_id is null) as del_sistema from public.bitacora where empresa_id = $1 group by 1 order by 1",
          [e],
        )
      ).rows;
      expect(bitacora).toEqual([
        { operacion: "alta", n: 1 + 2 + 3 + 6 + 3 + 16 + 4 + 2, del_sistema: true },
        { operacion: "cambio", n: 2, del_sistema: true },
      ]);

      const id = (correo: string) => credenciales.find((c) => c.correo === correo)!.usuario_id;
      // Los dos dueños ven las dos sucursales; recepción y Lucía, solo Matriz; todos, el aviso
      const sucursalesDe = async (correo: string) =>
        (await como<{ nombre: string }>(db, id(correo), "select nombre from public.sucursales order by nombre")).map((s) => s.nombre);
      expect(await sucursalesDe("ramon@piloto.ejemplo.test")).toEqual(["Cancún", "Matriz"]);
      expect(await sucursalesDe("marta@piloto.ejemplo.test")).toEqual(["Cancún", "Matriz"]);
      expect(
        await como<{ nombre: string; aviso: string }>(
          db,
          id("recepcion.matriz@piloto.ejemplo.test"),
          `select s.nombre, e.aviso_de_privacidad as aviso from public.sucursales s join public.miembro_sucursales m on m.sucursal_id = s.id
           join public.empresas e on e.id = s.empresa_id`,
        ),
      ).toEqual([{ nombre: "Matriz", aviso: "https://clinica-piloto-ficticia.example/aviso-de-privacidad" }]);
      expect(
        (await como<{ dia: number; abre: string }>(db, id("dra.lucia@piloto.ejemplo.test"), "select dia, abre::text from public.horarios_doctor h join public.doctores d on d.id = h.doctor_id where d.usuario_id = auth.uid() order by dia, abre")).length,
        "Lucía ve sus 10 horarios: su ficha está ligada a su cuenta",
      ).toBe(10);
      // Ramón es dueño y su ficha de doctor está ligada a esa misma cuenta: así escribe en el expediente (0005, decisión 2)
      expect(
        await como<{ puesto: string; ficha: string }>(
          db,
          id("ramon@piloto.ejemplo.test"),
          "select m.puesto::text, d.nombre as ficha from public.miembros m join public.doctores d on d.usuario_id = m.usuario_id where m.usuario_id = auth.uid()",
        ),
      ).toEqual([{ puesto: "dueno", ficha: "Dr. Ramón Piloto Ficticio" }]);
      // La dueña de la empresa A de las pruebas sigue viendo solo lo suyo, y nadie de la piloto ve lo de A
      const duenaA = (await db.query<{ id: string }>("select pruebas.id('duena_a')::text as id")).rows[0]!.id;
      expect((await como<{ nombre: string }>(db, duenaA, "select nombre from public.sucursales order by nombre")).map((s) => s.nombre)).toEqual([
        "Centro",
        "Norte",
      ]);
      expect(await como(db, id("marta@piloto.ejemplo.test"), "select 1 from public.pacientes")).toEqual([]);
    } finally {
      await db.close();
    }
  });

  it("si algo truena a medias, borra lo que creó en esa corrida: ni la empresa ni las cuentas se quedan", async () => {
    const f = filasDelAlta((await pilotoLeido()).plantilla);
    const db = await baseNueva();
    try {
      await expect(crear(await destinoPGlite(db, "miembro_sucursales"), f)).rejects.toThrow(
        /El alta se quedó a medias y se deshizo lo que alcanzó a crear: falla a propósito en miembro_sucursales/,
      );
      expect(Object.values(await enLaBase(db, f)).every((n) => n === 0), JSON.stringify(await enLaBase(db, f))).toBe(true);
      // la bitácora se queda: dice qué se creó y qué se borró
      const n = (await db.query<{ n: number }>("select count(*)::int as n from public.bitacora where empresa_id = $1 and operacion = 'baja'", [f.empresas[0]!.id])).rows[0]!.n;
      expect(n).toBeGreaterThan(0);
    } finally {
      await db.close();
    }
  });

  it("la regla del aviso de privacidad es la misma en @crm/dominio y en la base, caso por caso", async () => {
    const casos = [
      "https://clinica.example/aviso-de-privacidad",
      "https://drive.example.com/file/d/0Ejemplo/view?usp=sharing",
      "https://clinica.example",
      "https://clinica.example:8443/aviso",
      "http://clinica.example/aviso",
      "javascript:alert(1)",
      "",
      "https://clinica.example/aviso de privacidad",
      "https://clinica",
      "https:///aviso",
      "https://.example/aviso",
      `https://clinica.example/${"a".repeat(476)}`,
      `https://clinica.example/${"a".repeat(477)}`,
    ];
    const db = await baseNueva();
    try {
      await db.query("insert into public.empresas (id, nombre) values ('11111111-0000-4000-8000-000000000001', 'Clínica del aviso (ficticia)')");
      for (const caso of casos) {
        let enLaBase: boolean;
        try {
          await db.query("update public.empresas set aviso_de_privacidad = $1 where id = '11111111-0000-4000-8000-000000000001'", [caso]);
          enLaBase = true;
        } catch {
          enLaBase = false;
        }
        expect(avisoDePrivacidadValido(caso), `«${caso.slice(0, 60)}» (${caso.length})`).toBe(enLaBase);
      }
    } finally {
      await db.close();
    }
  });

  it("la plantilla en blanco trae todas sus hojas y columnas: solo le faltan los datos", async () => {
    const lectura = await leerPlantilla(await libroDePlantilla(null));
    expect(lectura.errores.some((e) => /Falta la hoja|falta la columna/.test(e)), lectura.errores.join("\n")).toBe(false);
    expect(lectura.errores).toContain("Personal: hacen falta al menos dos dueños (hay 0), para que nadie se quede fuera si uno pierde su acceso.");
  });
});
