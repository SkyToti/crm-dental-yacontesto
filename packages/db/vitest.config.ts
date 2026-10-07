import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["pruebas/**/*.test.ts"],
    // cada archivo de pgTAP arma su propia base: ~1-3 s cada una
    testTimeout: 60_000,
  },
});
