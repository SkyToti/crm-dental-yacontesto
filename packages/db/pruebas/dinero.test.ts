import { describe, expect, it } from "vitest";
import { CENTAVOS_MAXIMOS, aTexto, centavosDeLaBase, esTextoDeLaBase, pareceNumeroDeTarjeta, sumar } from "@crm/dominio/dinero";
import { esPiezaFDI } from "@crm/dominio/odontograma";
import { baseNueva } from "./entorno";

/**
 * El dinero de la pantalla es el de la base (F2.4; docs/decisiones/0017): el texto con que viaja un monto es el que acepta
 * privado.dinero, centavo por centavo; las sumas en centavos son las de numeric; las piezas de una partida son las de la
 * notación FDI de la pantalla; y una referencia que parece número de tarjeta la rechazan las dos.
 */
describe("el dinero de la pantalla es el de la base", () => {
  /** Al azar, pero siempre igual: la misma semilla da los mismos montos */
  const azar = (semilla: number) => () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);

  it("cada monto viaja como un texto que la base lee igual, centavo por centavo", async () => {
    const r = azar(7);
    // de todos los tamaños: centavos sueltos, consultas, tratamientos grandes y el máximo de numeric(12, 2)
    const montos = [0, 1, 5, 10, 99, 100, 101, 30, 70, CENTAVOS_MAXIMOS, CENTAVOS_MAXIMOS - 1,
      ...Array.from({ length: 2000 }, (_, i) => Math.floor(r() * [100, 10_000, 1_000_000, 100_000_000, CENTAVOS_MAXIMOS][i % 5]!))];
    const db = await baseNueva();
    try {
      const { rows } = await db.query<{ t: string }>(
        `select privado.dinero(x)::text as t from unnest($1::text[]) with ordinality as m (x, i) order by i`,
        [montos.map(aTexto)],
      );
      expect(rows.map((f) => f.t)).toEqual(montos.map(aTexto));
    } finally {
      await db.close();
    }
  });

  it("el texto que acepta la base es el que la pantalla manda, y nada más", async () => {
    const textos = ["0", "0.1", "0.10", "1234.50", "9999999999.99", "10000000000", "-5", "1,000.00", "10.005", "1e3", " 5", "5 ",
      ".5", "5.", "$5", "0x10", "", "٣"];
    const db = await baseNueva();
    try {
      for (const t of textos) {
        let acepta = true;
        try {
          await db.query("select privado.dinero($1)", [t]);
        } catch {
          acepta = false;
        }
        expect(acepta, `«${t}»`).toBe(esTextoDeLaBase(t));
      }
    } finally {
      await db.close();
    }
  });

  it("sumar en centavos da lo mismo que sumar en numeric", async () => {
    const r = azar(11);
    const montos = Array.from({ length: 500 }, () => Math.floor(r() * 5_000_000));
    const db = await baseNueva();
    try {
      const { rows } = await db.query<{ suma: string }>(`select sum(x::numeric)::text as suma from unnest($1::text[]) as m (x)`, [
        montos.map(aTexto),
      ]);
      expect(centavosDeLaBase(rows[0]!.suma)).toBe(sumar(montos));
    } finally {
      await db.close();
    }
  });

  it("las piezas de una partida, del 0 al 99, son las de la notación FDI de la pantalla", async () => {
    const db = await baseNueva();
    try {
      await db.exec(`
        select pruebas.escenario();
        select pruebas.dinero();
        create table pruebas.fdi (n int, acepta boolean);
        do $$
        begin
          for n in 0..99 loop
            begin
              insert into public.partidas (empresa_id, presupuesto_id, orden, servicio_id, pieza)
              values (pruebas.id('empresa_a'), pruebas.id('presupuesto_a_2'), 2, pruebas.id('resina_a'), n);
              raise exception using errcode = 'P0002'; -- entró: se deshace, y la siguiente usa el mismo orden
            exception
              when sqlstate 'P0002' then insert into pruebas.fdi values (n, true);
              when check_violation then insert into pruebas.fdi values (n, false);
            end;
          end loop;
        end
        $$;`);
      const { rows } = await db.query<{ n: number; acepta: boolean }>("select n, acepta from pruebas.fdi order by n");
      expect(rows.length).toBe(100);
      expect(rows.filter((f) => f.acepta !== esPiezaFDI(f.n)).map((f) => f.n)).toEqual([]);
      expect(rows.filter((f) => f.acepta).length).toBe(52);
    } finally {
      await db.close();
    }
  });

  it("una referencia de tarjeta que parece su número la rechazan las dos", async () => {
    const referencias = ["4111 1111 1111 1111", "4111-1111-1111-1", "Aut. 123456", "Aut. 123456 · terminación 4321", "1234567890123",
      "123456789012", "Ref 12 34 56 78 90 12 3", "Sin número"];
    const db = await baseNueva();
    try {
      await db.exec("begin; select pruebas.escenario();");
      for (const ref of referencias) {
        let acepta = true;
        try {
          await db.query("savepoint s");
          await db.query(
            `insert into public.pagos (empresa_id, sucursal_id, paciente_id, monto, metodo, referencia, recibio)
             values (pruebas.id('empresa_a'), pruebas.id('a_centro'), pruebas.id('paciente_a_1'), 1, 'tarjeta', $1, 'Prueba (ficticia)')`,
            [ref],
          );
        } catch {
          acepta = false;
        } finally {
          await db.query("rollback to savepoint s");
        }
        expect(acepta, ref).toBe(!pareceNumeroDeTarjeta(ref));
      }
    } finally {
      await db.close();
    }
  });
});
