/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Producción son solo archivos estáticos: el servidor de desarrollo nunca se expone (REVISION-STACK §3, Vite)
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: "es2022",
    reportCompressedSize: false,
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
