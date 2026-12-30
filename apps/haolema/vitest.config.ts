import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/bunker/**/*.test.{ts,tsx}"],
  },
});
