import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["pruebas/**/*.test.ts"],
    // cada archivo de pgTAP arma su propia base: ~1-3 s cada una
    testTimeout: 60_000,
    // y los que la arman en su beforeAll también esperan: en la revisión automática de GitHub (4 procesos en una máquina
    // más chica) armarla pasó de los 10 s de fábrica y pacientes.test.ts se puso rojo sin fallar nada (push de F2.1, 16-oct)
    hookTimeout: 60_000,
    // cada proceso levanta su PGlite: con un proceso por archivo (9 desde F2.0) y las pruebas de los otros paquetes a la
    // vez, en la PC de Diego (16 núcleos, 5.6 GB libres) se acabó la memoria («Fatal process out of memory: Zone», 16-oct)
    maxWorkers: 4,
  },
});
