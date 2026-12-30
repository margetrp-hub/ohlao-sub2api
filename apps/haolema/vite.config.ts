import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/game/",
  publicDir: "public",
  plugins: [react()],
  build: {
    outDir: "dist",
    sourcemap: false,
    assetsDir: "assets",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("react-dom") || id.includes("/react/") || id.includes("\\react\\") || id.includes("scheduler")) return "vendor-react";
          if (id.includes("pixi") || id.includes("@pixi")) return "vendor-pixi";
          if (id.includes("three") || id.includes("cannon-es")) return "vendor-3d";
          if (id.includes("lucide")) return "vendor-icons";
          return "vendor";
        },
      },
    },
  },
});
