import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// Default unit tests. The Firestore rules tests need the emulator; they run with `npm run test:rules`.
export default defineConfig({
  resolve: {
    // The same "@/*" → "src/*" alias as tsconfig.json.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    exclude: [...configDefaults.exclude, "tests/rules/**", ".esc-ai/**"],
  },
});
