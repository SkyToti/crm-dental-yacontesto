import { describe, expect, it } from "vitest";
import { borrarCopias, guardarCopia, leerCopia, type CopiaDelDia } from "./copia";

/** Un almacén en memoria con la forma de localStorage */
function almacen(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
    removeItem: (k: string) => void datos.delete(k),
    key: (i: number) => [...datos.keys()][i] ?? null,
    get length() {
      return datos.size;
    },
    datos,
  };
}

const ZONA = "America/Mexico_City";
const copia: CopiaDelDia = {
  version: 1,
  usuario: "u-1",
  guardada: Date.UTC(2026, 9, 9, 18, 41),
  dia: "2026-10-09",
  donde: {
    opcion: { empresa_id: "e", empresa: "Clínica Dental Ejemplo (ficticia)", puesto: "recepcion", nombre: "Recepción Norte (ficticia)", sucursales: [] },
    sucursal: { id: "s", empresa_id: "e", nombre: "Norte", zona_horaria: ZONA },
  },
  catalogo: { doctores: [], sillones: [], servicios: [], horarios: [], porFecha: { cerrados: [], abiertos: [] } },
  citas: [
    {
      id: "c-1",
      version: 2,
      inicio: new Date("2026-10-09T16:00:00Z"),
      fin: new Date("2026-10-09T16:45:00Z"),
      estado: "agendada",
      origen: "recepcion",
      sucursal: "s",
      doctor: "d",
      sillon: null,
      paciente: "p",
      servicio: null,
    },
  ],
  nombres: [["p", "Ana López (ficticia)"]],
};

describe("la agenda del día guardada en el aparato", () => {
  it("una guardada antes de F2.1, sin los días cerrados y abiertos, se lee con nada por fecha", () => {
    const vieja = { ...copia, catalogo: { doctores: [], sillones: [], servicios: [], horarios: [] } };
    const a = almacen();
    a.setItem("crm.copia.u-1", JSON.stringify({ ...vieja, citas: vieja.citas.map((c) => ({ ...c, inicio: c.inicio.toISOString(), fin: c.fin.toISOString() })) }));
    expect(leerCopia(a, "u-1", new Date("2026-10-09T19:00:00Z"))?.catalogo.porFecha).toEqual({ cerrados: [], abiertos: [] });
  });

  it("se guarda y se lee igual, con sus horas como fechas", () => {
    const a = almacen();
    guardarCopia(a, copia);
    const leida = leerCopia(a, "u-1", new Date("2026-10-09T19:00:00Z"));
    expect(leida).toEqual(copia);
    expect(leida?.citas[0]?.inicio).toBeInstanceOf(Date);
  });

  it("lo que dijo el paciente y su recordatorio (F2.3) también vuelven como fechas: la ficha los dice sin internet", () => {
    const a = almacen();
    const conRespuesta: CopiaDelDia = {
      ...copia,
      citas: [
        {
          ...copia.citas[0]!,
          confirmacion: { respuesta: "confirmada", origen: "whatsapp", en: new Date("2026-10-08T16:12:00Z") },
          recordatorio: new Date("2026-10-08T16:00:03Z"),
        },
      ],
    };
    guardarCopia(a, conRespuesta);
    const leida = leerCopia(a, "u-1", new Date("2026-10-09T19:00:00Z"));
    expect(leida).toEqual(conRespuesta);
    expect(leida?.citas[0]?.confirmacion?.en).toBeInstanceOf(Date);
    expect(leida?.citas[0]?.recordatorio).toBeInstanceOf(Date);
  });

  it("solo sirve a quien la guardó, y solo el mismo día en la hora de su sucursal", () => {
    const a = almacen();
    guardarCopia(a, copia);
    expect(leerCopia(a, "u-otro", new Date("2026-10-09T19:00:00Z"))).toBeNull();
    // las 23:30 del 9 en la Ciudad de México ya son el 10 en UTC: sigue siendo su día
    expect(leerCopia(a, "u-1", new Date("2026-10-10T05:30:00Z"))).not.toBeNull();
    // las 00:30 del 10 en la Ciudad de México: ya no
    expect(leerCopia(a, "u-1", new Date("2026-10-10T06:30:00Z"))).toBeNull();
  });

  it("una copia rota o de otra versión no se usa", () => {
    expect(leerCopia(almacen({ "crm.copia.u-1": "{no es json" }), "u-1", new Date("2026-10-09T19:00:00Z"))).toBeNull();
    expect(leerCopia(almacen({ "crm.copia.u-1": JSON.stringify({ ...copia, version: 99 }) }), "u-1", new Date("2026-10-09T19:00:00Z"))).toBeNull();
  });

  it("al cerrar la sesión se borran todas las copias, y nada más", () => {
    const a = almacen({ "crm.recientes": "[]", "crm.copia.u-1": "x", "crm.copia.u-2": "y" });
    borrarCopias(a);
    expect([...a.datos.keys()]).toEqual(["crm.recientes"]);
  });
});
