import { describe, expect, it } from "vitest";
import { SITE_NAME } from "./site";

describe("site", () => {
  it("is named esc-ai-bridge", () => {
    expect(SITE_NAME).toBe("esc-ai-bridge");
  });
});
