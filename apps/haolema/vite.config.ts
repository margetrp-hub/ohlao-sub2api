import { defineConfig } from "vite";

export default defineConfig({
  base: "/game/",
  publicDir: "public",
  build: {
    outDir: "dist",
    sourcemap: false,
    assetsDir: "assets",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("three") || id.includes("cannon-es")) return "vendor-gacha-3d";
          if (id.includes("pixi.js") || id.includes("@pixi")) return "vendor-pixi";
          if (id.includes("lucide")) return "vendor-icons";
          return "vendor";
        },
      },
    },
  },
});
