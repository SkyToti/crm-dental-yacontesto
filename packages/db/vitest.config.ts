import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["pruebas/**/*.test.ts"],
    // cada archivo de pgTAP arma su propia base: ~1-3 s cada una
    testTimeout: 60_000,
    // cada proceso levanta su PGlite: con un proceso por archivo (9 desde F2.0) y las pruebas de los otros paquetes a la
    // vez, en la PC de Diego (16 núcleos, 5.6 GB libres) se acabó la memoria («Fatal process out of memory: Zone», 16-oct)
    maxWorkers: 4,
  },
});
