// Corre pnpm desde un script de pnpm aunque pnpm no esté en el PATH. En la PC de Diego llega por corepack
// (`corepack pnpm …`), sin instalarlo global; pnpm deja su propia ruta en npm_execpath.
// Uso, dentro de package.json: node scripts/pnpm.mjs -r run test
import { spawnSync } from "node:child_process";

const pnpm = process.env.npm_execpath;
if (!pnpm) {
  console.error("Falta npm_execpath: corre esto con pnpm (corepack pnpm run <script>).");
  process.exit(1);
}
const args = process.argv.slice(2);
// pnpm 12 trae un ejecutable nativo; las versiones viejas, un .cjs que se corre con node
const conNode = /\.[cm]?js$/.test(pnpm);
const r = spawnSync(conNode ? process.execPath : pnpm, conNode ? [pnpm, ...args] : args, { stdio: "inherit" });
process.exit(r.status ?? 1);
