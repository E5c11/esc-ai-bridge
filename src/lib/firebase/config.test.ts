import { describe, expect, it } from "vitest";
import { assertFirebaseConfigured, firebaseWebConfig, missingFirebaseConfig } from "./config";

describe("firebase web config", () => {
  it("targets the esc-ai-bridge project", () => {
    expect(firebaseWebConfig.projectId).toBe("esc-ai-bridge");
    expect(firebaseWebConfig.authDomain).toBe("esc-ai-bridge.firebaseapp.com");
    expect(missingFirebaseConfig()).toEqual([]);
  });

  it("refuses to start with an incomplete config", () => {
    const complete = { apiKey: "k", authDomain: "d", projectId: "p", appId: "a" };
    expect(missingFirebaseConfig(complete)).toEqual([]);
    expect(() => assertFirebaseConfigured({ ...complete, apiKey: "" })).toThrow(/apiKey/);
  });
});
