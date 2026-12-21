import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    react(),
    {
      // The same sponsor route Vercel runs, for local development.
      name: "api",
      configureServer(server) {
        server.middlewares.use("/api", async (req, res) => {
          const { default: handler } = await server.ssrLoadModule("/server/api.ts");
          await handler(req, res);
        });
      },
    },
  ],
  define: { global: "globalThis" },
  build: { target: "es2022" },
});
