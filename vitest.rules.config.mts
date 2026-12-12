import { defineConfig } from "vitest/config";

// Firestore security rules tests. Run through `npm run test:rules`, which starts the emulator.
export default defineConfig({
  test: {
    include: ["tests/rules/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
