import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Mesma origem da producao, para o cookie de sessao. changeOrigin falso mantem o Host que a
    // API compara com o cabecalho Origin.
    proxy: { "/api": { target: process.env.API_PROXY ?? "http://localhost:3000", changeOrigin: false } }
  },
  test: {
    environment: "jsdom",
    setupFiles: "./vitest.setup.ts",
    globals: true,
    css: true
  }
});
