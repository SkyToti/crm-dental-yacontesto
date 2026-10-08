import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { curpValida, limpiarNombre, normalizarNombre, telefonoMx } from "@crm/dominio/pacientes";
import { baseNueva } from "./entorno";

/**
 * La pantalla y la importación validan con @crm/dominio/pacientes; la base decide con privado.curp_valida,
 * privado.normalizar y el check del teléfono. Si un día dijeran cosas distintas, la pantalla dejaría pasar lo que
 * la base rechaza (un error sin explicación) o rechazaría lo que la base acepta. Aquí se comparan, caso por caso.
 */
let db: PGlite;
beforeAll(async () => {
  db = await baseNueva();
});
afterAll(async () => {
  await db.close();
});

/** Un generador con semilla: los mismos casos en cada corrida */
function azar(semilla: number) {
  let a = semilla;
  return () => (a = (a * 16807) % 2147483647) / 2147483647;
}

const ENTIDADES = "AS BC BS CC CL CM CS CH DF DG GT GR HG JC MC MN MS NT NL OC PL QT QR SP SL SR TC TS TL VZ YN ZS NE".split(" ");

/** CURP con la estructura casi bien: a veces un dato fuera de lugar, a veces en minúsculas; el verificador, al azar */
function curpsDePrueba(cuantas: number): string[] {
  const r = azar(2026);
  const de = (texto: string) => texto[Math.floor(r() * texto.length)]!;
  const uno = (lista: string[]) => lista[Math.floor(r() * lista.length)]!;
  const aVeces = (p: number, si: () => string, no: () => string) => (r() < p ? si() : no());
  const dos = (n: number) => String(n).padStart(2, "0");
  const curps: string[] = [];
  while (curps.length < cuantas) {
    let c =
      aVeces(0.03, () => "Ñ", () => de("ABCDEFGHIJKLMNOPQRSTUVWXYZ")) +
      aVeces(0.05, () => de("BCDFG"), () => de("AEIOUX")) +
      de("ABCDEFGHIJKLMNOPQRSTUVWXYZ") +
      de("ABCDEFGHIJKLMNOPQRSTUVWXYZ") +
      dos(Math.floor(r() * 100)) +
      aVeces(0.05, () => uno(["00", "13"]), () => dos(1 + Math.floor(r() * 12))) +
      aVeces(0.05, () => uno(["00", "32"]), () => dos(1 + Math.floor(r() * 31))) +
      aVeces(0.04, () => "Z", () => de("HMX")) +
      aVeces(0.04, () => "ZZ", () => ENTIDADES[Math.floor(r() * ENTIDADES.length)]!) +
      aVeces(0.05, () => "AXX", () => de("BCDFGHJKLMNPQRSTVWXYZ") + de("BCDFGHJKLMNPQRSTVWXYZ") + de("BCDFGHJKLMNPQRSTVWXYZ")) +
      aVeces(0.03, () => "Ñ", () => de("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ")) +
      de("0123456789");
    if (r() < 0.03) c = c.toLowerCase();
    if (r() < 0.02) c = c.slice(0, 17);
    curps.push(c);
  }
  return curps;
}

describe("la pantalla y la base dicen lo mismo", () => {
  it("de la CURP: 2,000 casos, con y sin la estructura, y con el verificador al azar", async () => {
    const curps = curpsDePrueba(2000);
    const { rows } = await db.query<{ c: string; valida: boolean }>(
      "select c, privado.curp_valida(c) as valida from jsonb_array_elements_text($1::jsonb) as c",
      [JSON.stringify(curps)],
    );
    const distintas = rows.filter((f) => f.valida !== curpValida(f.c)).map((f) => `${f.c}: base ${f.valida}`);
    expect(distintas).toEqual([]);
    // que la prueba no pase en vacío: hay de las dos
    const validas = rows.filter((f) => f.valida).length;
    expect(validas).toBeGreaterThan(100);
    expect(rows.length - validas).toBeGreaterThan(1000);
  });

  it("del nombre para buscar, con los acentos del español y el espacio duro de Excel", async () => {
    const duro = String.fromCharCode(0xa0);
    const nombres = [
      "José María Ñúñez", "  ÁLVAREZ   ÍÑIGUEZ ", "Úrsula Güémez", "Óscar Peña", "Françoise Müller", "Zoë Ångström",
      "Ana\tGonzález", `Ana${duro}González${duro} Ruiz`, "Lucía de la O", "MARÍA DE LOS ÁNGELES HERNÁNDEZ", "Àlex Ëlïse",
      "Dña. Ximena Ortíz-Rubio", "Sofía O'Connor",
    ];
    const { rows } = await db.query<{ n: string; base: string }>(
      "select n, privado.normalizar(n) as base from jsonb_array_elements_text($1::jsonb) as n",
      [JSON.stringify(nombres.map(limpiarNombre))],
    );
    expect(rows.map((f) => [f.n, f.base])).toEqual(rows.map((f) => [f.n, normalizarNombre(f.n)]));
  });

  it("del teléfono: lo que da telefonoMx lo guarda la base", async () => {
    const r = azar(52);
    const piezas = ["+", "52", "1", "044", "01", " ", "-", "(", ")", ".", "7", "0", "9", "55", "777", "123", "4567"];
    const telefonos = new Set<string>();
    for (let i = 0; i < 5000; i++) {
      const escrito = Array.from({ length: 1 + Math.floor(r() * 9) }, () => piezas[Math.floor(r() * piezas.length)]).join("");
      const e164 = telefonoMx(escrito);
      if (e164) telefonos.add(e164);
    }
    expect(telefonos.size).toBeGreaterThan(50);
    await db.exec(`insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-0000000000aa', 'Teléfonos (ficticia)')`);
    await db.query(
      `insert into public.pacientes (empresa_id, nombre, telefono)
       select '00000000-0000-4000-8000-0000000000aa', 'Paciente ' || t || ' (ficticio)', t from jsonb_array_elements_text($1::jsonb) as t`,
      [JSON.stringify([...telefonos])],
    );
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.pacientes where empresa_id = '00000000-0000-4000-8000-0000000000aa'",
    );
    expect(rows[0]?.n).toBe(telefonos.size);
  });
});
