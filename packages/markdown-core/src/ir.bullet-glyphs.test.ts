import { describe, expect, it } from "vitest";
import { markdownToIR } from "./ir.js";

describe("nested list bullet glyphs", () => {
  it("uses a distinct bullet glyph per nesting depth", () => {
    const result = markdownToIR("- one\n  - two\n    - three\n      - four");
    expect(result.text).toBe("• one\n  ◦ two\n    ▪ three\n      ▪ four");
  });
});
