import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["lib/**/*.test.ts", "supabase/tests/**/*.test.ts"],
    environment: "node",
    // Pin the time zone so date math behaves the same on every machine and in CI.
    env: { TZ: "America/Chicago" },
  },
});
