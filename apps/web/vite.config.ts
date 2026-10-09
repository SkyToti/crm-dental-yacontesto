/// <reference types="vitest/config" />
import { existsSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Las variables viven en un solo .env.local, en la raíz del repo (CRM-DENTAL/.env.local): ahí las leen también
// los scripts. A la app solo le llegan las que empiezan con VITE_ (las públicas); la llave secreta no.
const RAIZ_DEL_REPO = fileURLToPath(new URL("../..", import.meta.url));
const API = fileURLToPath(new URL("./api/", import.meta.url));

/**
 * Las funciones de Vercel (api/, con sus carpetas) dentro del servidor de desarrollo, con el mismo código que irá a
 * Vercel: cada petición a /api/<nombre> se vuelve un Request web y la contesta el `fetch` de api/<nombre>.ts. Solo en
 * `vite dev` (nunca en el build ni en las pruebas): Vercel las compila aparte (subfase 1.7).
 */
function funcionesDeVercel(): Plugin {
  return {
    name: "funciones-de-vercel",
    apply: (_config, { command }) => command === "serve" && process.env.VITEST === undefined,
    configureServer(server) {
      // Al proceso del servidor, no a la app: solo lo que necesitan las funciones
      const variables = loadEnv(server.config.mode, server.config.envDir || RAIZ_DEL_REPO, "");
      for (const nombre of ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "VITE_SUPABASE_PUBLISHABLE_KEY"]) {
        if (variables[nombre] && !process.env[nombre]) process.env[nombre] = variables[nombre];
      }
      server.middlewares.use(async (req, res, next) => {
        // También con carpetas, como Vercel: /api/asistente/v1/ocupados → api/asistente/v1/ocupados.ts (1.5). Sin puntos:
        // ningún «..» sale de api/
        const nombre = req.url?.match(/^\/api\/([a-z0-9-]+(?:\/[a-z0-9-]+)*)\/?(?:\?|$)/)?.[1];
        if (!nombre) return next();
        if (!existsSync(`${API}${nombre}.ts`)) {
          res.statusCode = 404;
          return res.end();
        }
        try {
          const modulo = (await server.ssrLoadModule(`/api/${nombre}.ts`)) as {
            default: { fetch(r: Request): Promise<Response> };
          };
          const respuesta = await modulo.default.fetch(comoRequest(req));
          res.statusCode = respuesta.status;
          respuesta.headers.forEach((valor, clave) => res.setHeader(clave, valor));
          res.end(Buffer.from(await respuesta.arrayBuffer()));
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

/** La petición de Node, como Request web (lo que recibe una función de Vercel) */
function comoRequest(req: IncomingMessage): Request {
  const encabezados = new Headers();
  for (const [clave, valor] of Object.entries(req.headers)) {
    if (valor !== undefined) encabezados.set(clave, Array.isArray(valor) ? valor.join(", ") : valor);
  }
  const conCuerpo = req.method !== "GET" && req.method !== "HEAD";
  return new Request(new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`), {
    method: req.method,
    headers: encabezados,
    ...(conCuerpo && { body: Readable.toWeb(req) as ReadableStream, duplex: "half" }),
  } as RequestInit);
}

// Producción son solo archivos estáticos: el servidor de desarrollo nunca se expone (REVISION-STACK §3, Vite)
export default defineConfig({
  plugins: [react(), tailwindcss(), funcionesDeVercel()],
  envDir: RAIZ_DEL_REPO,
  build: {
    target: "es2022",
    reportCompressedSize: false,
    rolldownOptions: {
      output: {
        // React y Supabase van en piezas propias (1.7): las dos bajan al abrir, pero no cambian de una versión a otra
        // de la app, así que el navegador y el service worker las conservan. Solo lo que baja al abrir: un grupo que
        // atrapara módulos de una pantalla diferida los traería al principio.
        codeSplitting: {
          groups: [
            { name: "react", test: /[\\/]node_modules[\\/](?:\.pnpm[\\/])?(?:react|react-dom|scheduler)[@\\/]/ },
            { name: "supabase", test: /[\\/]node_modules[\\/](?:\.pnpm[\\/])?(?:@supabase|iceberg-js|tslib)[+@\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    include: ["src/**/*.test.ts", "servidor/**/*.test.ts", "e2e/**/*.test.ts"],
  },
});
