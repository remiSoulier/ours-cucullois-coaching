import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next fournit « server-only » à la compilation ; hors de Next, c'est un module vide.
      "server-only": fileURLToPath(new URL("./tests/support/vide.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Les tests de base partagent la stack locale : on les joue l'un après l'autre.
    fileParallelism: false,
  },
});
