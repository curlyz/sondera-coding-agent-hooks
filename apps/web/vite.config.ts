import { defineConfig } from "vite";

const target = `http://127.0.0.1:${process.env.PORT ?? "7878"}`;

export default defineConfig({
  server: { host: "127.0.0.1", proxy: { "/api": target } },
  build: { outDir: "dist", target: "es2022" },
});
