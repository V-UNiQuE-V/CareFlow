import { describe, expect, it } from "vitest";
import { appendSpoken } from "../../../lib/speech-text";

describe("voice typing: appendSpoken (FR-03/FR-04 text entry, never auto-saved)", () => {
  it("adds spoken text after typed text with one space", () => {
    expect(appendSpoken("Admitted with chest infection.", "  treated and stable ")).toBe("Admitted with chest infection. treated and stable");
  });
  it("starts the box when it is empty", () => {
    expect(appendSpoken("", " hello  world ")).toBe("hello world");
  });
  it("ignores silence and keeps typed text", () => {
    expect(appendSpoken("keep me", "   ")).toBe("keep me");
  });
  it("does not add a space after a new line", () => {
    expect(appendSpoken("Line one.\n", "Line two.")).toBe("Line one.\nLine two.");
  });
});
