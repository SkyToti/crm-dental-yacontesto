/**
 * Pone la llave secreta de Supabase en las variables del proyecto de Vercel de la vista previa (subfase 1.7). La usan
 * solo dos funciones: el alta de personal y el cambio de la contraseña temporal. Lo corre Diego, no Claude: es subir una
 * llave a una consola externa (CLAUDE.md §1, los clics sensibles son suyos).
 *
 *   node apps/web/scripts/llave-en-vercel.ts        (desde CRM-DENTAL, después de la primera vista-previa.ts)
 *
 * La lee de CRM-DENTAL/.env.local y se la pasa a la CLI de Vercel por la entrada estándar: no queda en la línea de
 * comandos, ni en el historial, ni en la pantalla. Se guarda como «sensitive» (Vercel no la vuelve a enseñar) y solo
 * para producción, que es el alias https://crm-yacontesto.vercel.app. Vale desde la siguiente publicación.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));
const CARPETA = join(REPO, ".vista-previa", "crm-yacontesto");
if (!existsSync(join(CARPETA, ".vercel", "project.json"))) {
  throw new Error("Primero publica la vista previa: node apps/web/scripts/vista-previa.ts (liga el proyecto de Vercel)");
}
process.loadEnvFile(join(REPO, ".env.local"));
const llave = process.env.SUPABASE_SECRET_KEY?.trim();
if (!llave?.startsWith("sb_secret_")) throw new Error("No encontré SUPABASE_SECRET_KEY (sb_secret_…) en CRM-DENTAL/.env.local");

const r = spawnSync("npx", ["--yes", "vercel@63", "env", "add", "SUPABASE_SECRET_KEY", "production", "--sensitive", "--force", "--yes"], {
  cwd: CARPETA,
  input: llave,
  stdio: ["pipe", "inherit", "inherit"],
  shell: true,
});
if (r.status !== 0) process.exit(r.status ?? 1);
console.log("\nListo: la llave secreta ya está en el proyecto crm-yacontesto de Vercel (como secreto). Avísale a Claude para que vuelva a publicar.");
