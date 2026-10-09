import { describe, expect, it } from "vitest";
import { CLAVES_HISTORIA } from "@crm/dominio/historia";
import { CARAS, ESTADOS, esPiezaFDI, estadoEn, HALLAZGOS, type EventoOdontograma } from "@crm/dominio/odontograma";
import { baseNueva } from "./entorno";

/**
 * La pantalla del expediente (subfase 1.6) y la base tienen que decir lo mismo: las secciones de la historia clínica que
 * acepta la base son las de @crm/dominio/historia; las piezas FDI que acepta, las de esPiezaFDI; y el odontograma de
 * cualquier fecha, reconstruido en SQL con lo que devuelve privado.leer_odontograma, es el de estadoEn.
 */
describe("el expediente de la pantalla es el de la base", () => {
  it("las secciones de la historia clínica son las que acepta la base, en el mismo orden", async () => {
    const db = await baseNueva();
    try {
      const { rows } = await db.query<{ def: string }>(
        `select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'historia_clinica_seccion_de_la_nom'`,
      );
      expect([...rows[0]!.def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1])).toEqual([...CLAVES_HISTORIA]);
    } finally {
      await db.close();
    }
  });

  it("las piezas que acepta la base, del 0 al 99, son las de la notación FDI de la pantalla", async () => {
    const db = await baseNueva();
    try {
      await db.exec(`
        select pruebas.escenario();
        create table pruebas.fdi (n int, acepta boolean);
        do $$
        begin
          for n in 0..99 loop
            begin
              insert into clinico.odontograma (empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, pieza, cara, hallazgo, estado)
              values (pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
                      pruebas.id('doctor_a_centro'), n, null, 'caries', 'por_tratar');
              insert into pruebas.fdi values (n, true);
            exception when check_violation then
              insert into pruebas.fdi values (n, false);
            end;
          end loop;
        end $$;
      `);
      const { rows } = await db.query<{ n: number; acepta: boolean }>(`select n, acepta from pruebas.fdi order by n`);
      expect(rows).toHaveLength(100);
      const distintos = rows.filter((r) => r.acepta !== esPiezaFDI(r.n)).map((r) => r.n);
      expect(distintos).toEqual([]);
      expect(rows.filter((r) => r.acepta)).toHaveLength(52);
    } finally {
      await db.close();
    }
  });

  it("el odontograma de cualquier fecha sale igual en SQL y en TypeScript (500 eventos al azar, con empates de hora)", async () => {
    // Un generador con semilla: la prueba es la misma en cada corrida
    let semilla = 20261008;
    const azar = () => {
      semilla = (semilla + 0x6d2b79f5) | 0;
      let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const uno = <T,>(lista: readonly T[]) => lista[Math.floor(azar() * lista.length)]!;
    const inicio = Date.parse("2026-07-01T15:00:00Z");
    const horas: number[] = [];
    const eventos = Array.from({ length: 500 }, () => {
      // a veces la misma hora que un evento anterior: dos marcas de la misma transacción
      const hora = horas.length && azar() < 0.25 ? uno(horas) : inicio + Math.floor(azar() * 60 * 24 * 60) * 60_000;
      horas.push(hora);
      return {
        pieza: uno([11, 16, 26, 36, 46, 55, 85]),
        cara: uno([null, "oclusal", "mesial", "conducto"] as const),
        hallazgo: uno(HALLAZGOS),
        estado: uno(ESTADOS),
        accion: azar() < 0.2 ? "quita" : "marca",
        registrado_en: new Date(hora).toISOString(),
      };
    });

    const db = await baseNueva();
    try {
      await db.exec(`select pruebas.escenario();`);
      await db.query(
        `insert into clinico.odontograma (empresa_id, paciente_id, sucursal_id, doctor_id, autor_id, pieza, cara, hallazgo,
                                          estado, accion, registrado_en)
         select pruebas.id('empresa_a'), pruebas.id('paciente_a_2'), pruebas.id('a_centro'), pruebas.id('dr_centro'),
                pruebas.id('doctor_a_centro'), e.pieza, e.cara, e.hallazgo, e.estado, e.accion, e.registrado_en
         from unnest($1::smallint[], $2::text[], $3::text[], $4::text[], $5::text[], $6::timestamptz[]) with ordinality
              as e (pieza, cara, hallazgo, estado, accion, registrado_en, n)
         order by e.n`,
        [
          eventos.map((e) => e.pieza), eventos.map((e) => e.cara), eventos.map((e) => e.hallazgo), eventos.map((e) => e.estado),
          eventos.map((e) => e.accion), eventos.map((e) => e.registrado_en),
        ],
      );
      const guardados = (
        await db.query<EventoOdontograma & { registrado_en: Date }>(
          `select id::text, orden::int, pieza::int, cara, hallazgo, estado, accion, registrado_en, doctor_id::text, autor_id::text
           from clinico.odontograma where paciente_id = pruebas.id('paciente_a_2') order by orden`,
        )
      ).rows.map((e) => ({ ...e, registrado_en: new Date(e.registrado_en).toISOString() }));
      expect(guardados).toHaveLength(500);

      // 30 fechas al azar, las horas exactas de 10 eventos (el límite cuenta) y «ahora»
      const fechas = [
        ...Array.from({ length: 30 }, () => new Date(inicio + Math.floor(azar() * 62 * 24 * 60) * 60_000)),
        ...Array.from({ length: 10 }, () => new Date(uno(horas))),
      ];
      const enLaBase = await db.transaction(async (tx) => {
        await tx.query(`select pruebas.como(pruebas.id('doctor_a_centro'))`);
        return (
          await tx.query<{ n: number; pieza: number; cara: string | null; hallazgo: string; estado: string }>(
            `select d.n::int, u.pieza::int, u.cara, u.hallazgo, u.estado
             from unnest($1::timestamptz[]) with ordinality as d (hasta, n)
             cross join lateral (
               select distinct on (o.pieza, o.cara) o.*
               from privado.leer_odontograma(pruebas.id('paciente_a_2'), d.hasta) o
               order by o.pieza, o.cara, o.orden desc) u
             where u.accion = 'marca'
             union all
             select 0, u.pieza::int, u.cara, u.hallazgo, u.estado
             from (select distinct on (o.pieza, o.cara) o.* from privado.leer_odontograma(pruebas.id('paciente_a_2')) o
                   order by o.pieza, o.cara, o.orden desc) u
             where u.accion = 'marca'`,
            [fechas.map((f) => f.toISOString())],
          )
        ).rows;
      });

      const clave = (m: { pieza: number; cara: string | null; hallazgo: string; estado: string }) =>
        `${m.pieza}|${m.cara ?? "pieza"}|${m.hallazgo}|${m.estado}`;
      const distintos: string[] = [];
      [undefined, ...fechas].forEach((hasta, i) => {
        const sql = enLaBase.filter((r) => r.n === i).map(clave).sort();
        const ts = estadoEn(guardados, hasta).map(clave).sort();
        if (JSON.stringify(sql) !== JSON.stringify(ts)) distintos.push(`${hasta?.toISOString() ?? "ahora"}: SQL ${sql.length}, TS ${ts.length}`);
      });
      expect(distintos).toEqual([]);
      // Que no pase en vacío: el de ahora tiene marcas, hubo empates de hora y alguna zona quedó limpia por un «quita»
      expect(estadoEn(guardados).length).toBeGreaterThan(10);
      expect(new Set(guardados.map((e) => e.registrado_en)).size).toBeLessThan(500);
      expect(guardados.some((e) => e.accion === "quita")).toBe(true);
      expect(CARAS).toContain("conducto");
    } finally {
      await db.close();
    }
  });
});
