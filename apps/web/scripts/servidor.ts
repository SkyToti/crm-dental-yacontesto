/**
 * Un servidor mínimo del build (dist/) para las revisiones de 1.7, que se porta como Vercel en lo que importa a lo que
 * se mide: comprime (gzip) lo que es texto, contesta index.html a cualquier ruta de la app (la app es de una sola página)
 * y no guarda caché del navegador salvo en assets/, cuyos nombres llevan su huella. No corre las funciones de api/: para
 * eso está `vite dev` (las e2e) o la vista previa.
 *
 *   node scripts/servidor.ts [carpeta] [puerto]      → por omisión, dist/ en el 5194
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
const COMPRIMIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg", ".txt"]);

export function servir(carpeta: string, puerto = 0): Promise<{ servidor: Server; puerto: number; url: string }> {
  const raiz = resolve(carpeta);
  if (!existsSync(join(raiz, "index.html"))) throw new Error(`No hay ${join(raiz, "index.html")}: corre primero el build`);
  const servidor = createServer((req, res) => {
    const ruta = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    if (ruta.startsWith("/api/")) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Las funciones no corren en este servidor");
      return;
    }
    let archivo = resolve(raiz, `.${ruta}`);
    if (archivo !== raiz && !archivo.startsWith(raiz + sep)) {
      res.writeHead(403).end();
      return;
    }
    // Lo que no es un archivo es una ruta de la app: index.html (como el «rewrite» de la vista previa)
    if (!existsSync(archivo) || statSync(archivo).isDirectory()) archivo = join(raiz, "index.html");
    const ext = extname(archivo);
    const encabezados: Record<string, string> = {
      "content-type": TIPOS[ext] ?? "application/octet-stream",
      "cache-control": archivo.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
    };
    const gzip = COMPRIMIBLE.has(ext) && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    if (gzip) encabezados["content-encoding"] = "gzip";
    res.writeHead(200, encabezados);
    const lectura = createReadStream(archivo);
    if (gzip) lectura.pipe(createGzip({ level: 9 })).pipe(res);
    else lectura.pipe(res);
  });
  return new Promise((listo) =>
    servidor.listen(puerto, "127.0.0.1", () => {
      const direccion = servidor.address();
      const p = typeof direccion === "object" && direccion ? direccion.port : puerto;
      listo({ servidor, puerto: p, url: `http://localhost:${p}/` });
    }),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const carpeta = process.argv[2] ?? fileURLToPath(new URL("../dist", import.meta.url));
  const { url } = await servir(carpeta, Number(process.argv[3] ?? 5194));
  console.log(`Sirviendo ${resolve(carpeta)} en ${url}`);
}
