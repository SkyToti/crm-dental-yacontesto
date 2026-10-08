import { describe, expect, it } from "vitest";
import { enHorario, masDias, type Horario } from "@crm/dominio/agenda";
import { instanteLocal } from "@crm/dominio/tiempo";
import { baseNueva } from "./entorno";

/**
 * La pantalla sabe lo abierto de cada doctor con @crm/dominio/agenda (enHorario) y la base lo decide con
 * privado.en_horario: tienen que decir lo mismo en cada caso, o la agenda ofrecería un hueco que la base rechaza (o al
 * revés). Se comparan miles de casos: dos doctores que rotan, cuatro sucursales en tres zonas (Tijuana cambia de hora
 * el 1 de noviembre de 2026 a las 2:00 y el 8 de marzo), horarios de madrugada y uno que cierra a medianoche.
 */
describe("el horario de la pantalla es el de la base (privado.en_horario)", () => {
  it("caso por caso, en la hora de cada sucursal", async () => {
    const db = await baseNueva();
    try {
      await db.exec(`
        select pruebas.escenario();
        insert into pruebas.ids (nombre) values ('a_tijuana'), ('a_cancun');
        insert into public.sucursales (id, empresa_id, nombre, zona_horaria) values
          (pruebas.id('a_tijuana'), pruebas.id('empresa_a'), 'Tijuana', 'America/Tijuana'),
          (pruebas.id('a_cancun'), pruebas.id('empresa_a'), 'Cancún', 'America/Cancun');
        insert into public.horarios_doctor (empresa_id, doctor_id, sucursal_id, dia, abre, cierra) values
          (pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_tijuana'), 7, '00:00', '04:00'),
          (pruebas.id('empresa_a'), pruebas.id('dra_rota'), pruebas.id('a_tijuana'), 4, '09:00', '13:30'),
          (pruebas.id('empresa_a'), pruebas.id('dr_centro'), pruebas.id('a_cancun'), 4, '09:00', '18:00'),
          (pruebas.id('empresa_a'), pruebas.id('dr_centro'), pruebas.id('a_cancun'), 5, '22:00', '24:00');
      `);
      const horarios: Horario[] = (
        await db.query<{ doctor: string; sucursal: string; dia: number; abre: string; cierra: string }>(
          `select doctor_id::text as doctor, sucursal_id::text as sucursal, dia, abre::text, cierra::text from public.horarios_doctor`,
        )
      ).rows;
      const sucursales = (
        await db.query<{ id: string; zona: string }>(
          `select id::text, zona_horaria as zona from public.sucursales where empresa_id = pruebas.id('empresa_a')`,
        )
      ).rows;
      const doctores = (await db.query<{ id: string }>(`select id::text from public.doctores where empresa_id = pruebas.id('empresa_a')`)).rows;

      // Cada media hora de 9 días (una semana normal, los dos del cambio de hora de noviembre y el de marzo), con
      // cinco duraciones; en la hora de cada sucursal
      const fechas = [...Array.from({ length: 7 }, (_, i) => masDias("2026-10-12", i)), "2026-11-01", "2026-03-08"];
      const casos: { doctor: string; sucursal: string; inicio: Date; fin: Date }[] = [];
      for (const s of sucursales)
        for (const d of doctores)
          for (const fecha of fechas)
            for (let minuto = 0; minuto < 24 * 60; minuto += 30)
              for (const dura of [15, 30, 60, 240, 300]) {
                const hora = `${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}:00`;
                const inicio = instanteLocal(`${fecha}T${hora}`, s.zona);
                casos.push({ doctor: d.id, sucursal: s.id, inicio, fin: new Date(inicio.getTime() + dura * 60_000) });
              }

      const enLaBase = (
        await db.query<{ todos: boolean[] }>(
          `select coalesce(array_agg(privado.en_horario(c.doctor, c.sucursal, tstzrange(c.inicio, c.fin)) order by c.n), '{}') as todos
           from unnest($1::uuid[], $2::uuid[], $3::timestamptz[], $4::timestamptz[]) with ordinality as c (doctor, sucursal, inicio, fin, n)`,
          [casos.map((c) => c.doctor), casos.map((c) => c.sucursal), casos.map((c) => c.inicio.toISOString()), casos.map((c) => c.fin.toISOString())],
        )
      ).rows[0]!.todos;

      const zonaDe = (id: string) => sucursales.find((s) => s.id === id)!.zona;
      const distintos = casos.flatMap((c, i) => {
        const pantalla = enHorario(horarios, c.doctor, c.sucursal, c.inicio, c.fin, zonaDe(c.sucursal));
        return pantalla === enLaBase[i] ? [] : [`${zonaDe(c.sucursal)} ${c.inicio.toISOString()} → ${c.fin.toISOString()}: pantalla ${pantalla}, base ${enLaBase[i]}`];
      });

      expect(enLaBase).toHaveLength(casos.length);
      expect(distintos.slice(0, 10), `${distintos.length} de ${casos.length} casos no coinciden`).toEqual([]);
      // Que no pase en vacío: hay casos de los dos lados, también en Tijuana la madrugada del cambio de hora
      const dentro = enLaBase.filter(Boolean).length;
      expect(dentro).toBeGreaterThan(200);
      expect(casos.length - dentro).toBeGreaterThan(200);
      const tijuana = sucursales.find((s) => s.zona === "America/Tijuana")!.id;
      expect(casos.some((c, i) => c.sucursal === tijuana && c.inicio.toISOString().startsWith("2026-11-01T0") && enLaBase[i])).toBe(true);
    } finally {
      await db.close();
    }
  });
});
