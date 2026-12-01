import type { ActionVisualState } from "./describe";
import type { RiskLevel } from "./risk";

export interface FallbackAttributes {
  readonly "data-tf-action": string;
  readonly "data-tf-risk": RiskLevel;
  readonly "data-tf-state": ActionVisualState;
}

export function getFallbackAttributes(
  actionName: string,
  risk: RiskLevel,
  state: ActionVisualState,
): FallbackAttributes {
  return {
    "data-tf-action": actionName,
    "data-tf-risk": risk,
    "data-tf-state": state,
  };
}
