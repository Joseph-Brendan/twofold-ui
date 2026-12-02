import { truncateText } from "./results";

export const MAX_FIELD_DESCRIPTION_LENGTH = 150;

export interface ChoiceItem {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly available?: boolean;
  readonly unavailableReason?: string;
}

export interface PhoneCountry {
  readonly dialCode: string;
  readonly trunkPrefix: string;
  readonly nationalDigits: number;
  readonly example: string;
}

export const DEFAULT_PHONE_COUNTRY: PhoneCountry = {
  dialCode: "234",
  trunkPrefix: "0",
  nationalDigits: 10,
  example: "0803 123 4567",
};

export const FIELD_KINDS = [
  "name",
  "email",
  "phone",
  "message",
  "query",
  "date",
  "time",
  "checkbox",
  "choice",
] as const;

export type FieldKind = (typeof FIELD_KINDS)[number];

export interface FieldDefinition {
  readonly name: string;
  readonly kind: FieldKind;
  readonly label: string;
  readonly description: string;
  readonly required: boolean;
  readonly helpText?: string;
  readonly choices?: readonly ChoiceItem[];
  readonly phoneCountry?: PhoneCountry;
  readonly consent?: boolean;
  readonly maxLength?: number;
}

export interface JsonSchemaProperty {
  readonly type: "string" | "boolean" | "object";
  readonly description: string;
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchemaProperty>>;
}

export interface JsonObjectSchema {
  readonly type: "object";
  readonly properties: Readonly<Record<string, JsonSchemaProperty>>;
  readonly required?: readonly string[];
}

export function buildFieldDescription(
  description: string,
  fallbackLabel = "",
): string {
  const primary = description.trim();
  if (primary.length > 0) {
    return truncateText(primary, MAX_FIELD_DESCRIPTION_LENGTH);
  }
  const fallback = fallbackLabel.trim();
  if (fallback.length > 0) {
    return truncateText(fallback, MAX_FIELD_DESCRIPTION_LENGTH);
  }
  return "Input value.";
}

export function fieldsToJsonSchema(
  fields: readonly FieldDefinition[],
): JsonObjectSchema {
  const properties: Record<string, JsonSchemaProperty> = {};
  const required: string[] = [];

  for (const field of fields) {
    if (field.kind === "checkbox" && field.consent === true) {
      continue;
    }

    const description = buildFieldDescription(field.description, field.label);

    if (field.kind === "checkbox") {
      properties[field.name] = {
        type: "boolean",
        description,
      };
    } else if (field.kind === "choice") {
      const availableValues = (field.choices ?? [])
        .filter((choice) => choice.available !== false)
        .map((choice) => choice.value);
      properties[field.name] = {
        type: "string",
        description,
        enum: availableValues,
      };
    } else {
      properties[field.name] = {
        type: "string",
        description,
      };
    }

    if (field.required) {
      required.push(field.name);
    }
  }

  if (required.length > 0) {
    return {
      type: "object",
      properties,
      required,
    };
  }

  return {
    type: "object",
    properties,
  };
}
