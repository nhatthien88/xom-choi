import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "client",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: {
    host: true,
    allowedHosts: true,
    proxy: { "/ws": { target: "ws://localhost:3000", ws: true }, "/api": "http://localhost:3000" },
  },
});
