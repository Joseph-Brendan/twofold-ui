import { describe, expect, it } from "vitest";
import { BookingForm, CheckoutButton, VERSION } from "./index.js";

describe("S1 package skeleton", () => {
  it("S1.0 exports VERSION", () => {
    expect(VERSION).toBe("0.0.0");
  });

  it("S10 exports BookingForm and CheckoutButton from the package root", () => {
    expect(BookingForm).toBeDefined();
    expect(CheckoutButton).toBeDefined();
  });
});
