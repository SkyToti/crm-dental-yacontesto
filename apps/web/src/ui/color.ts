/**
 * El degradado de una unidad, con grano (DISENO.md §3, regla 3): el de color.ts del prototipo, solo lo que usa la agenda.
 * Las sucursales nacen en gris cálido; el color de cada una llega con la marca. El tono «texto» queda detrás de las
 * letras blancas, y en el carril de la agenda va además una veladura pareja (el modo «detalle» del prototipo): así el
 * blanco se lee en todo el carril, no solo arriba.
 */
export interface Familia {
  texto: string;
  medio: string;
  claro: string;
  acento: string;
  calido: string;
}

/** Gris cálido: la familia de las unidades que todavía no tienen su color */
export const GRIS_CALIDO: Familia = { texto: "#45403b", medio: "#8b847c", claro: "#cbc4bb", acento: "#a3968a", calido: "#b9ad9f" };

type Tono = keyof Familia;
/** Una mancha: tono, centro (x, y en % del carril) y radio (% de su lado mayor) */
type Mancha = [Tono, number, number, number];

// Las plantillas de los carriles del prototipo («sillones», «whatsapp» y «rotan»): una por carril, en turno
const PLANTILLAS: Mancha[][] = [
  [["calido", 70, 58, 34], ["acento", 36, 58, 26], ["medio", 96, 64, 26]],
  [["acento", 64, 60, 36], ["calido", 92, 56, 24], ["medio", 38, 56, 28]],
  [["acento", 64, 62, 30], ["claro", 94, 66, 26], ["medio", 42, 54, 22]],
];

const rgbDe = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
};

/** El fondo del carril n: manchas suaves sobre el tono «texto», con las veladuras del modo «detalle» encima */
export function fondoDeCarril(f: Familia, n: number, w: number, h: number): string {
  const lado = Math.max(w, h, 1);
  const t = rgbDe(f.texto);
  const veladuras = [
    `linear-gradient(180deg, rgba(${t}, 0.84) 8%, rgba(${t}, 0.62) 30%, rgba(${t}, 0) 50%)`,
    `linear-gradient(0deg, rgba(${t}, 0.88) 8%, rgba(${t}, 0.46) 20%, rgba(${t}, 0) 34%)`,
    `linear-gradient(rgba(${t}, 0.68), rgba(${t}, 0.68))`,
  ];
  const manchas = PLANTILLAS[n % PLANTILLAS.length]!.map(
    ([tono, x, y, r]) => `radial-gradient(circle ${Math.round((r / 100) * lado)}px at ${x}% ${y}%, ${f[tono]} 0%, rgba(${rgbDe(f[tono])}, 0) 100%)`,
  );
  return [...veladuras, ...manchas, `linear-gradient(${f.texto}, ${f.texto})`].join(", ");
}
