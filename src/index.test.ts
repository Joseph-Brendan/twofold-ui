import { describe, expect, it } from "vitest";
import type {
  ActionError,
  ActionResult,
  ActionSuccess,
  BookingFormProps,
  CheckoutButtonProps,
  ConfirmActionProps,
  ErrorCode,
  FieldProblem,
  HandlerFailure,
  OptionPickerProps,
  SearchBoxProps,
  SignupFormProps,
} from "./index.js";
import * as publicApi from "./index.js";

type PublicTypeExports = [
  BookingFormProps,
  CheckoutButtonProps,
  ConfirmActionProps,
  OptionPickerProps,
  SearchBoxProps,
  SignupFormProps,
  ActionError,
  ActionResult,
  ActionSuccess,
  ErrorCode,
  FieldProblem,
  HandlerFailure,
];

const publicTypeExports: PublicTypeExports | null = null;

describe("S10 package exports", () => {
  it("S10 exports exactly the six components from the package root", () => {
    expect(Object.keys(publicApi).sort()).toEqual([
      "BookingForm",
      "CheckoutButton",
      "ConfirmAction",
      "OptionPicker",
      "SearchBox",
      "SignupForm",
    ]);
  });

  it("S10 exposes the designed prop, result and error types", () => {
    expect(publicTypeExports).toBeNull();
  });
});
