import { describe, expect, it } from "vitest";
import {
  BookingForm,
  CheckoutButton,
  ConfirmAction,
  OptionPicker,
  SearchBox,
  SignupForm,
  VERSION,
} from "./index.js";

describe("S1 package skeleton", () => {
  it("S1.0 exports VERSION", () => {
    expect(VERSION).toBe("0.0.0");
  });

  it("S10 exports the built components from the package root", () => {
    expect(BookingForm).toBeDefined();
    expect(CheckoutButton).toBeDefined();
    expect(ConfirmAction).toBeDefined();
    expect(OptionPicker).toBeDefined();
    expect(SearchBox).toBeDefined();
    expect(SignupForm).toBeDefined();
  });
});
