import { describe, expect, it } from "vitest";
import { VERSION } from "./index.js";

describe("S1 package skeleton", () => {
  it("S1.0 exports VERSION", () => {
    expect(VERSION).toBe("0.0.0");
  });
});
