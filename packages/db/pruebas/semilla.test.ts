import { describe, expect, it } from "vitest";
import { filasDeSemilla, lunesDe, semilla } from "../semilla/semilla";
import { baseNueva } from "./entorno";

/**
 * La semilla «Clínica Dental Ejemplo»: lo que dice el generador cuadra con lo que queda en la base, va
 * marcada como ficticia y se puede volver a correr (borra la de antes y la vuelve a cargar). Las fechas se
 * fijan para que la prueba no dependa del día en que corre.
 */
describe("la semilla «Clínica Dental Ejemplo»", () => {
  it("entra completa, cuadra, va marcada y se puede volver a correr", async () => {
    const db = await baseNueva();
    try {
      const { sql, conteos } = semilla({ lunes: "2026-10-12", ahora: "2026-10-19T12:00:00-06:00" });
      await db.exec(sql);
      await db.exec(sql); // la segunda vez borra la primera

      const uno = async <T>(q: string): Promise<T> => (await db.query<T>(q)).rows[0]!;

      // Lo que pide el plan, y que la base guardó todo lo que el generador escribió
      expect(conteos).toMatchObject({ sucursales: 2, doctores: 4, sillones: 5, pacientes: 200 });
      expect(
        await uno(`select
          (select count(*) from public.empresas)::int as empresas,
          (select count(*) from public.sucursales)::int as sucursales,
          (select count(*) from public.doctores)::int as doctores,
          (select count(*) from public.sillones)::int as sillones,
          (select count(*) from public.servicios)::int as servicios,
          (select count(*) from public.horarios_doctor)::int as horarios,
          (select count(*) from public.pacientes)::int as pacientes,
          (select count(*) from public.citas)::int as citas`),
      ).toEqual({ empresas: 1, ...conteos });

      // Una doctora rota entre las dos sucursales
      expect(
        await uno(`select count(*)::int as n from (
          select doctor_id from public.horarios_doctor group by doctor_id having count(distinct sucursal_id) = 2) x`),
      ).toEqual({ n: 1 });

      // Dos semanas de citas, de lunes a sábado, en la hora de la sucursal
      expect(
        await uno(`select
          min((lower(rango) at time zone 'America/Mexico_City')::date)::text as desde,
          max((lower(rango) at time zone 'America/Mexico_City')::date)::text as hasta,
          count(distinct (lower(rango) at time zone 'America/Mexico_City')::date)::int as dias,
          count(*) filter (where extract(isodow from lower(rango) at time zone 'America/Mexico_City') = 7)::int as domingos
          from public.citas`),
      ).toEqual({ desde: "2026-10-12", hasta: "2026-10-24", dias: 12, domingos: 0 });

      // Un paciente no está en dos citas a la vez (1.4), en ningún estado: así la semilla entra con cualquier «ahora»
      expect(
        await uno(`select count(*)::int as n from public.citas a
          join public.citas b on a.paciente_id = b.paciente_id and a.id < b.id and a.rango && b.rango`),
      ).toEqual({ n: 0 });

      // «Ahora» es el lunes 19 a mediodía: lo que ya pasó no sigue agendado, y lo que viene no está atendido
      expect(
        await uno(`select
          count(*) filter (where upper(rango) <= timestamptz '2026-10-19 12:00-06' and estado in ('agendada', 'en_sillon'))::int as pasadas_pendientes,
          count(*) filter (where upper(rango) > timestamptz '2026-10-19 12:00-06' and estado in ('atendida', 'no_llego'))::int as futuras_atendidas,
          count(distinct origen)::int as origenes
          from public.citas`),
      ).toEqual({ pasadas_pendientes: 0, futuras_atendidas: 0, origenes: 3 });

      // Ficticia y marcada; y es la empresa de demostración (1.7): la única que se reinicia entera
      expect(
        await uno(`select
          (select bool_and(nombre ilike '%ejemplo%' and nombre ilike '%ficticia%') from public.empresas) as empresa,
          (select bool_and(demostracion) from public.empresas) as demostracion,
          (select bool_and(telefono like '+52000%') from public.pacientes) as telefonos,
          (select bool_and(correo like '%@ejemplo.test') from public.pacientes where correo is not null) as correos,
          (select bool_and(cedula like '000000_') from public.doctores) as cedulas`),
      ).toEqual({ empresa: true, demostracion: true, telefonos: true, correos: true, cedulas: true });
      expect(filasDeSemilla().empresas, "y lo mismo en la carga a la nube").toEqual([expect.objectContaining({ demostracion: true })]);

      // La base anotó la carga en la bitácora, como del sistema (sin usuario)
      expect(
        await uno(`select count(*)::int as n from public.bitacora
          where tabla = 'public.citas' and operacion = 'alta' and usuario_id is null`),
      ).toEqual({ n: conteos.citas * 2 });

      // Sin fechas, toma la semana actual: también entra, y sigue habiendo una sola empresa de ejemplo
      await db.exec(semilla().sql);
      expect(
        await uno(`select (select count(*) from public.empresas)::int as empresas,
          (select count(*) from public.pacientes)::int as pacientes`),
      ).toEqual({ empresas: 1, pacientes: 200 });
    } finally {
      await db.close();
    }
  });

  it("lo que carga cargar.ts en la nube es exactamente lo que deja el SQL", async () => {
    const db = await baseNueva();
    try {
      await db.exec(semilla({ lunes: "2026-10-12", ahora: "2026-10-19T12:00:00-06:00" }).sql);
      const filas = filasDeSemilla({ lunes: "2026-10-12", ahora: new Date("2026-10-19T12:00:00-06:00") });

      const enLaBase = (
        await db.query<{ id: string; inicio: Date; fin: Date; estado: string; origen: string }>(
          `select id::text, lower(rango) as inicio, upper(rango) as fin, estado::text, origen::text from public.citas order by id`,
        )
      ).rows.map((c) => `${c.id} [${c.inicio.toISOString()},${c.fin.toISOString()}) ${c.estado} ${c.origen}`);
      const delScript = filas.citas
        .map((c) => `${c.id} ${c.rango} ${c.estado} ${c.origen}`)
        .sort((a, b) => (a < b ? -1 : 1));
      expect(delScript).toEqual(enLaBase);

      const ids = async (tabla: string) =>
        (await db.query<{ id: string }>(`select id::text from public.${tabla} order by id`)).rows.map((r) => r.id);
      for (const tabla of ["sucursales", "doctores", "sillones", "horarios_doctor", "servicios", "pacientes"] as const) {
        expect(filas[tabla].map((f) => f.id).sort(), tabla).toEqual(await ids(tabla));
      }
    } finally {
      await db.close();
    }
  });

  it("el lunes de la semana, en la Ciudad de México", () => {
    expect(lunesDe(new Date("2026-10-08T03:30:00Z"))).toBe("2026-10-05"); // miércoles 7 en la noche
    expect(lunesDe(new Date("2026-10-12T05:59:00Z"))).toBe("2026-10-05"); // todavía domingo 11
    expect(lunesDe(new Date("2026-10-12T06:00:00Z"))).toBe("2026-10-12"); // ya lunes 12
  });

  it("rechaza fechas que no sirven", () => {
    expect(() => semilla({ lunes: "2026-10-13" })).toThrow(/lunes/);
    expect(() => semilla({ lunes: "12/10/2026" })).toThrow(/lunes/);
    expect(() => semilla({ ahora: "2026-10-19 12:00" })).toThrow(/ahora/);
  });
});
