/**
 * Firmar con el dedo (subfase 1.6): Signature Pad (MIT, 5.1.4) sobre un lienzo que toma el ancho de su lugar, con
 * «Borrar». Funciona con el dedo en la tableta y el teléfono, con lápiz y con el ratón en la PC. Lo que entrega es un
 * PNG recortado a la tinta (sin el blanco de alrededor), de hasta 900 px de ancho: pesa unos pocos KB.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import SignaturePad from "signature_pad";

export interface ManejoFirma {
  /** el PNG recortado; null si no han firmado */
  png: () => Promise<Blob | null>;
  borrar: () => void;
}

interface Props {
  /** quién firma, para la etiqueta y los lectores de pantalla: «Firma del paciente» */
  etiqueta: string;
  alCambiar?: (vacia: boolean) => void;
}

const ALTO = 170;

/** El rectángulo con tinta de un lienzo (alfa > 0), con un margen; null si está vacío */
function conTinta(lienzo: HTMLCanvasElement): { x: number; y: number; ancho: number; alto: number } | null {
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  const { width, height } = lienzo;
  const pixeles = ctx.getImageData(0, 0, width, height).data;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixeles[(y * width + x) * 4 + 3]! > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const margen = 12;
  const x = Math.max(0, x0 - margen);
  const y = Math.max(0, y0 - margen);
  return { x, y, ancho: Math.min(width, x1 + margen + 1) - x, alto: Math.min(height, y1 + margen + 1) - y };
}

export const Firma = forwardRef<ManejoFirma, Props>(function Firma({ etiqueta, alCambiar }, ref) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const pad = useRef<SignaturePad | null>(null);
  const [vacia, setVacia] = useState(true);
  const avisar = useRef(alCambiar);
  avisar.current = alCambiar;

  // El lienzo a la medida de su lugar y de la pantalla (devicePixelRatio): si no, la firma sale borrosa o corrida.
  // Al cambiar de ancho (girar la tableta) se vuelve a dibujar lo firmado.
  const medir = useCallback(() => {
    const c = lienzo.current;
    const p = pad.current;
    if (!c || !p || !caja.current) return;
    const datos = p.toData();
    const razon = Math.max(window.devicePixelRatio || 1, 1);
    const ancho = caja.current.clientWidth;
    c.width = Math.round(ancho * razon);
    c.height = Math.round(ALTO * razon);
    c.style.width = `${ancho}px`;
    c.style.height = `${ALTO}px`;
    c.getContext("2d")?.scale(razon, razon);
    p.clear();
    if (datos.length) p.fromData(datos);
  }, []);

  useEffect(() => {
    const c = lienzo.current;
    if (!c) return;
    const p = new SignaturePad(c, { penColor: "#181919", minWidth: 0.9, maxWidth: 2.6 });
    pad.current = p;
    const alTerminar = () => {
      setVacia(p.isEmpty());
      avisar.current?.(p.isEmpty());
    };
    p.addEventListener("endStroke", alTerminar);
    medir();
    const observador = new ResizeObserver(() => medir());
    if (caja.current) observador.observe(caja.current);
    return () => {
      observador.disconnect();
      p.removeEventListener("endStroke", alTerminar);
      p.off();
      pad.current = null;
    };
  }, [medir]);

  const borrar = useCallback(() => {
    pad.current?.clear();
    setVacia(true);
    avisar.current?.(true);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      borrar,
      png: async () => {
        const c = lienzo.current;
        if (!c || !pad.current || pad.current.isEmpty()) return null;
        const r = conTinta(c);
        if (!r) return null;
        const escala = Math.min(1, 900 / r.ancho);
        const recorte = document.createElement("canvas");
        recorte.width = Math.max(1, Math.round(r.ancho * escala));
        recorte.height = Math.max(1, Math.round(r.alto * escala));
        recorte.getContext("2d")?.drawImage(c, r.x, r.y, r.ancho, r.alto, 0, 0, recorte.width, recorte.height);
        return new Promise<Blob | null>((listo) => recorte.toBlob((b) => listo(b), "image/png"));
      },
    }),
    [borrar],
  );

  return (
    <div className="firma">
      <div className="firma-cabeza">
        <span className="campo-etiqueta">{etiqueta}</span>
        <button type="button" className="boton-texto firma-borrar" onClick={borrar} disabled={vacia}>
          Borrar
        </button>
      </div>
      <div ref={caja} className="firma-caja" data-vacia={vacia || undefined}>
        <canvas ref={lienzo} className="firma-lienzo" role="img" aria-label={`${etiqueta}: firma aquí con el dedo, el lápiz o el ratón`} />
        {vacia && (
          <span className="firma-guia" aria-hidden="true">
            Firma aquí
          </span>
        )}
      </div>
    </div>
  );
});
