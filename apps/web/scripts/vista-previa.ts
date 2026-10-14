/**
 * La vista previa del CRM en Vercel, desde la PC y sin push (subfase 1.7; con el OK de Diego, D6, 9-oct-2026):
 * https://crm-yacontesto.vercel.app, con noindex. Es la que se instala en el iPad.
 *
 *   corepack pnpm --filter @crm/web build && node scripts/vista-previa.ts            → prepara y publica
 *   node scripts/vista-previa.ts --solo-preparar                                       → solo arma el paquete
 *
 * Arma el paquete ya compilado de Vercel (Build Output API v3) en CRM-DENTAL/.vista-previa/, que git ignora:
 *  - static/: el build de la app (dist/, con su service worker) y un robots.txt que no deja indexar;
 *  - functions/api/…: cada función de api/ empaquetada con todo lo suyo en un solo archivo, detrás de un adaptador que le
 *    da el Request web que espera (la misma firma que en la PC: export default { fetch });
 *  - config.json: noindex en todo, el service worker sin caché, assets/ con caché larga y la app de una sola página.
 * Las dos variables públicas que leen las funciones (SUPABASE_URL y la llave publicable) van en su configuración; la
 * llave secreta NUNCA va en el paquete: vive en las variables del proyecto de Vercel y la pone Diego con
 * scripts/llave-en-vercel.ts. Sin ella, la vista previa funciona igual salvo el alta de personal, el cambio de la
 * contraseña temporal y restablecer el acceso de alguien (la holgura, CRM-H1). Publica con la CLI de Vercel
 * (`vercel deploy --prebuilt --prod`), que ya tiene la sesión de
 * Diego en esta PC; si caducó, él corre `npx.cmd vercel login`.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

export const PROYECTO = "crm-yacontesto";
const WEB = fileURLToPath(new URL("..", import.meta.url));
const REPO = fileURLToPath(new URL("../../..", import.meta.url));
export const CARPETA = join(REPO, ".vista-previa", PROYECTO);
const SALIDA = join(CARPETA, ".vercel", "output");
const DIST = join(WEB, "dist");

if (!existsSync(join(DIST, "index.html")) || !existsSync(join(DIST, "sw.js"))) {
  throw new Error("No hay build con service worker en apps/web/dist: corre primero corepack pnpm --filter @crm/web build");
}
process.loadEnvFile(join(REPO, ".env.local"));
const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const publicable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !publicable) throw new Error("Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY en CRM-DENTAL/.env.local");

// ── El paquete ────────────────────────────────────────────────────────────────────────────────────

rmSync(SALIDA, { recursive: true, force: true });
mkdirSync(join(SALIDA, "static"), { recursive: true });
cpSync(DIST, join(SALIDA, "static"), { recursive: true });
writeFileSync(join(SALIDA, "static", "robots.txt"), "User-Agent: *\nDisallow: /\n");

/** Las funciones: api/personal.ts → personal; api/asistente/v1/crear.ts → asistente/v1/crear */
function funciones(carpeta = join(WEB, "api")): string[] {
  return readdirSync(carpeta).flatMap((n) => {
    const ruta = join(carpeta, n);
    if (statSync(ruta).isDirectory()) return funciones(ruta);
    return n.endsWith(".ts") ? [relative(join(WEB, "api"), ruta).replaceAll("\\", "/").replace(/\.ts$/, "")] : [];
  });
}

const entradas = join(CARPETA, ".entradas");
rmSync(entradas, { recursive: true, force: true });
mkdirSync(entradas, { recursive: true });
for (const nombre of funciones()) {
  // El adaptador: Vercel le da (req, res) de Node; la función espera un Request web y devuelve un Response
  const entrada = join(entradas, `${nombre.replaceAll("/", "__")}.ts`);
  writeFileSync(
    entrada,
    `import funcion from ${JSON.stringify(join(WEB, "api", `${nombre}.ts`).replaceAll("\\", "/"))};
import type { IncomingMessage, ServerResponse } from "node:http";

export default async function manejador(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", \`https://\${req.headers.host ?? "localhost"}\`);
  const encabezados = new Headers();
  for (const [clave, valor] of Object.entries(req.headers)) {
    if (valor !== undefined) encabezados.set(clave, Array.isArray(valor) ? valor.join(", ") : valor);
  }
  const conCuerpo = req.method !== "GET" && req.method !== "HEAD";
  const cuerpo = conCuerpo
    ? await new Promise<Buffer>((listo, mal) => {
        const partes: Buffer[] = [];
        req.on("data", (p: Buffer) => partes.push(p));
        req.on("end", () => listo(Buffer.concat(partes)));
        req.on("error", mal);
      })
    : undefined;
  const respuesta = await funcion.fetch(new Request(url, { method: req.method, headers: encabezados, body: cuerpo }));
  res.statusCode = respuesta.status;
  respuesta.headers.forEach((valor, clave) => res.setHeader(clave, valor));
  res.end(Buffer.from(await respuesta.arrayBuffer()));
}
`,
  );
  const destino = join(SALIDA, "functions", "api", `${nombre}.func`);
  await build({
    configFile: false,
    root: WEB,
    publicDir: false,
    logLevel: "warn",
    ssr: { noExternal: true, target: "node" },
    build: {
      ssr: entrada,
      outDir: destino,
      emptyOutDir: true,
      target: "node22",
      minify: false,
      rolldownOptions: { output: { format: "es", entryFileNames: "index.mjs", codeSplitting: false } },
    },
  });
  writeFileSync(
    join(destino, ".vc-config.json"),
    JSON.stringify(
      {
        runtime: "nodejs22.x",
        handler: "index.mjs",
        launcherType: "Nodejs",
        shouldAddHelpers: false,
        supportsResponseStreaming: false,
        // públicas: también van dentro de la app. La secreta, nunca aquí: en las variables del proyecto de Vercel
        environment: { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publicable },
      },
      null,
      2,
    ),
  );
  console.log(`   función /api/${nombre}`);
}
rmSync(entradas, { recursive: true, force: true });

writeFileSync(
  join(SALIDA, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "/sw\\.js", headers: { "cache-control": "no-cache" }, continue: true },
        { src: "/assets/(.*)", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        { src: "/(.*)", headers: { "x-robots-tag": "noindex, nofollow" }, continue: true },
        { handle: "filesystem" },
        // lo que no es archivo ni función: las funciones que no existen dicen 404; lo demás es la app de una sola página
        { src: "/api/.*", status: 404 },
        { src: "/(.*)", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log(`Paquete listo: ${SALIDA}`);

// ── Publicar ───────────────────────────────────────────────────────────────────────────────────────

if (!process.argv.includes("--solo-preparar")) {
  const vercel = (...args: string[]) => {
    const r = spawnSync("npx", ["--yes", "vercel@63", ...args], { cwd: CARPETA, stdio: "inherit", shell: true });
    if (r.status !== 0) process.exit(r.status ?? 1);
  };
  if (!existsSync(join(CARPETA, ".vercel", "project.json"))) vercel("link", "--yes", "--project", PROYECTO);
  vercel("deploy", "--prebuilt", "--prod", "--yes");
  console.log(`\nPublicada: https://${PROYECTO}.vercel.app (compartir solo esta; la del hash pide entrar a Vercel)`);
}
