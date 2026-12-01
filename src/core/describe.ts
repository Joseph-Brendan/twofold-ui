import type { FieldDefinition } from "./fields";
import { type ActionResult, truncateText } from "./results";
import type { RiskLevel } from "./risk";

export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_ACTION_NAME_LENGTH = 30;
export const ACTION_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,30}$/;

export type ActionVisualState =
  | "idle"
  | "loading"
  | "success"
  | "error"
  | "disabled"
  | "unavailable";

export type RegistryActionStatus =
  | "registered"
  | "not supported"
  | "unavailable"
  | "disabled"
  | "name already used"
  | "invalid name"
  | "invalid setup";

export interface ActionDefinition<
  TInput = Record<string, string | boolean>,
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly name: string;
  readonly description: string;
  readonly risk: RiskLevel;
  readonly untrustedContent?: boolean;
  readonly formattedAmount?: string;
  readonly fields: readonly FieldDefinition[];
  readonly available: boolean;
  readonly unavailableReason?: string;
  readonly disabled: boolean;
  readonly execute: (
    input: TInput,
    caller: "person" | "agent",
  ) => Promise<ActionResult<TData>> | ActionResult<TData>;
}

export interface DescriptionInput {
  readonly description: string;
  readonly risk: RiskLevel;
  readonly formattedAmount?: string;
}

export function isValidActionName(name: string): boolean {
  return ACTION_NAME_PATTERN.test(name);
}

function ensureSentenceEnd(text: string): string {
  if (text.endsWith(".") || text.endsWith("!") || text.endsWith("?")) {
    return text;
  }
  return `${text}.`;
}

export function buildActionDescription(input: DescriptionInput): string {
  const trimmed = input.description.trim();
  const base = ensureSentenceEnd(
    trimmed.length > 0 ? trimmed : "Runs this action on the page.",
  );

  let suffix = "";
  if (input.risk === "read") {
    if (!/changes nothing/i.test(base)) {
      suffix = " Changes nothing.";
    }
  } else if (input.risk === "money") {
    const cleanAmount = input.formattedAmount?.trim();
    const amountPart =
      cleanAmount !== undefined &&
      cleanAmount.length > 0 &&
      !base.includes(cleanAmount)
        ? ` Amount: ${cleanAmount}.`
        : "";
    const moneyPart = !/moves (?:real )?money|money will move/i.test(base)
      ? " Moves real money."
      : "";
    suffix = `${amountPart}${moneyPart}`;
  } else if (input.risk === "irreversible") {
    if (!/cannot be undone/i.test(base)) {
      suffix = " This action cannot be undone.";
    }
  }

  const maxBaseLength = MAX_DESCRIPTION_LENGTH - suffix.length;
  const cappedBase = truncateText(base, maxBaseLength);
  return `${cappedBase}${suffix}`;
}
