export const RISK_LEVELS = ["read", "change", "money", "irreversible"] as const;

export type RiskLevel = (typeof RISK_LEVELS)[number];

export interface ToolAnnotations {
  readonly readOnlyHint: boolean;
  readonly consequentialHint?: boolean;
  readonly untrustedContentHint?: boolean;
}

export interface RiskAnnotationOptions {
  readonly untrustedContent?: boolean;
}

export function riskToAnnotations(
  risk: RiskLevel,
  options?: RiskAnnotationOptions,
): ToolAnnotations {
  const readOnlyHint = risk === "read";
  const isConsequential = risk === "money" || risk === "irreversible";
  const isUntrusted = options?.untrustedContent === true;

  if (isConsequential && isUntrusted) {
    return {
      readOnlyHint,
      consequentialHint: true,
      untrustedContentHint: true,
    };
  }
  if (isConsequential) {
    return {
      readOnlyHint,
      consequentialHint: true,
    };
  }
  if (isUntrusted) {
    return {
      readOnlyHint,
      untrustedContentHint: true,
    };
  }
  return {
    readOnlyHint,
  };
}
