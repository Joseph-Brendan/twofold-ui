import { describe, expect, it } from "vitest";
import {
  buildFieldDescription,
  DEFAULT_PHONE_COUNTRY,
  FIELD_KINDS,
  type FieldDefinition,
  fieldsToJsonSchema,
  MAX_FIELD_DESCRIPTION_LENGTH,
} from "./fields";

const ALLOWED_SCHEMA_KEYS = new Set([
  "type",
  "properties",
  "required",
  "description",
  "enum",
  "const",
  "oneOf",
  "anyOf",
  "title",
  "default",
  "minimum",
  "maximum",
  "items",
]);

describe("S4.3 and S6 field definitions and JSON Schema conversion", () => {
  it("S6 defines all nine FieldKind values and Nigeria default phone country", () => {
    expect(FIELD_KINDS).toEqual([
      "name",
      "email",
      "phone",
      "message",
      "query",
      "date",
      "time",
      "checkbox",
      "choice",
    ]);
    expect(DEFAULT_PHONE_COUNTRY).toEqual({
      dialCode: "234",
      trunkPrefix: "0",
      nationalDigits: 10,
      example: "0803 123 4567",
    });
  });

  it("S4.3 converts every field type using only supported WebMCP schema features and caps descriptions at 150 chars", () => {
    const allFields: readonly FieldDefinition[] = [
      {
        name: "fullName",
        kind: "name",
        label: "Full name",
        description: "Customer full name.",
        required: true,
      },
      {
        name: "email",
        kind: "email",
        label: "Email address",
        description: "",
        required: true,
      },
      {
        name: "phone",
        kind: "phone",
        label: "Phone number",
        description: "D".repeat(200),
        required: false,
      },
      {
        name: "notes",
        kind: "message",
        label: "Notes",
        description: "Special styling notes.",
        required: false,
      },
      {
        name: "query",
        kind: "query",
        label: "Search query",
        description: "Search words.",
        required: true,
      },
      {
        name: "date",
        kind: "date",
        label: "Date",
        description: "Date as YYYY-MM-DD.",
        required: true,
      },
      {
        name: "time",
        kind: "time",
        label: "Time",
        description: "Time as HH:MM.",
        required: true,
      },
      {
        name: "newsletter",
        kind: "checkbox",
        label: "Send updates",
        description: "Subscribe to updates.",
        required: false,
      },
      {
        name: "policyConsent",
        kind: "checkbox",
        label: "I agree to the policy",
        description: "Consent checkbox.",
        required: true,
        consent: true,
      },
      {
        name: "length",
        kind: "choice",
        label: "Braids length",
        description: "Option value to select.",
        required: true,
        choices: [
          { value: "shoulder", label: "Shoulder", available: true },
          {
            value: "waist",
            label: "Waist",
            available: false,
            unavailableReason: "Sold out",
          },
          { value: "mid-back", label: "Mid-back" },
        ],
      },
    ];

    const schema = fieldsToJsonSchema(allFields);

    expect(Object.keys(schema).every((k) => ALLOWED_SCHEMA_KEYS.has(k))).toBe(
      true,
    );
    expect(schema.type).toBe("object");
    expect(schema.required).toEqual([
      "fullName",
      "email",
      "query",
      "date",
      "time",
      "length",
    ]);

    expect("policyConsent" in schema.properties).toBe(false);
    expect(schema.properties.fullName).toEqual({
      type: "string",
      description: "Customer full name.",
    });
    expect(schema.properties.email).toEqual({
      type: "string",
      description: "Email address",
    });
    expect(schema.properties.phone?.description.length).toBe(
      MAX_FIELD_DESCRIPTION_LENGTH,
    );
    expect(schema.properties.newsletter).toEqual({
      type: "boolean",
      description: "Subscribe to updates.",
    });
    expect(schema.properties.length).toEqual({
      type: "string",
      description: "Option value to select.",
      enum: ["shoulder", "mid-back"],
    });

    for (const prop of Object.values(schema.properties)) {
      expect(Object.keys(prop).every((k) => ALLOWED_SCHEMA_KEYS.has(k))).toBe(
        true,
      );
      expect(prop.description.length).toBeLessThanOrEqual(
        MAX_FIELD_DESCRIPTION_LENGTH,
      );
    }
  });

  it("S6.2 omits required array when no field is required and handles choice without choices list", () => {
    const emptySchema = fieldsToJsonSchema([]);
    expect(emptySchema).toEqual({
      type: "object",
      properties: {},
    });
    expect("required" in emptySchema).toBe(false);

    const choiceNoItems = fieldsToJsonSchema([
      {
        name: "plan",
        kind: "choice",
        label: "Plan",
        description: "Pick plan.",
        required: false,
      },
    ]);
    expect(choiceNoItems.properties.plan).toEqual({
      type: "string",
      description: "Pick plan.",
      enum: [],
    });

    expect(buildFieldDescription("   ", "   ")).toBe("Input value.");
  });
});
