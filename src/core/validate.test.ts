import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DEFAULT_PHONE_COUNTRY, type FieldDefinition } from "./fields";
import {
  isValidEmail,
  isValidIsoDate,
  isValidTime24,
  MAX_INPUT_STRING_LENGTH,
  normalizePhone,
  validateInput,
} from "./validate";

const sampleFields: readonly FieldDefinition[] = [
  {
    name: "name",
    kind: "name",
    label: "Your name",
    description: "Full name.",
    required: true,
  },
  {
    name: "email",
    kind: "email",
    label: "Email address",
    description: "Email.",
    required: true,
  },
  {
    name: "phone",
    kind: "phone",
    label: "Phone number",
    description: "Phone.",
    required: true,
  },
  {
    name: "date",
    kind: "date",
    label: "Appointment date",
    description: "Date.",
    required: true,
  },
  {
    name: "time",
    kind: "time",
    label: "Appointment time",
    description: "Time.",
    required: true,
  },
  {
    name: "service",
    kind: "choice",
    label: "Service",
    description: "Service ID.",
    required: true,
    choices: [
      { value: "box-braids", label: "Box braids" },
      { value: "cornrows", label: "Cornrows", available: false },
    ],
  },
  {
    name: "notes",
    kind: "message",
    label: "Notes",
    description: "Notes.",
    required: false,
  },
  {
    name: "updates",
    kind: "checkbox",
    label: "Email updates",
    description: "Updates.",
    required: false,
  },
];

describe("S5.2, S5.3, S5.4 and S6.5 input validation", () => {
  it("S5.3 accepts valid input, trims strings, and normalizes phone numbers", () => {
    const res = validateInput(sampleFields, {
      name: "  Ada Obi  ",
      email: "  ada@example.com ",
      phone: "0803 123 4567",
      date: "2026-12-05",
      time: "14:30",
      service: "box-braids",
      notes: "   ",
    });

    expect(res).toEqual({
      ok: true,
      values: {
        name: "Ada Obi",
        email: "ada@example.com",
        phone: "+2348031234567",
        date: "2026-12-05",
        time: "14:30",
        service: "box-braids",
        updates: false,
      },
    });
  });

  it("S6.5 normalizes Nigerian, custom phoneCountry, and international phone formats", () => {
    expect(normalizePhone("08031234567")).toBe("+2348031234567");
    expect(normalizePhone("0803 123 4567")).toBe("+2348031234567");
    expect(normalizePhone("+234 803 123 4567")).toBe("+2348031234567");
    expect(normalizePhone("+2348031234567")).toBe("+2348031234567");
    expect(normalizePhone("+44 (7700) 900-123")).toBe("+447700900123");

    const usCountry = {
      dialCode: "1",
      trunkPrefix: "",
      nationalDigits: 10,
      example: "202 555 0147",
    };
    expect(normalizePhone("(202) 555-0147", usCountry)).toBe("+12025550147");
    expect(normalizePhone("+1 202 555 0147", usCountry)).toBe("+12025550147");

    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("+23408031234567")).toBeNull();
    expect(normalizePhone("+012345678")).toBeNull();
    expect(normalizePhone("+44123")).toBeNull();
    expect(normalizePhone("0803")).toBeNull();
    expect(normalizePhone("8031234567", DEFAULT_PHONE_COUNTRY)).toBeNull();
  });

  it("S6.1 and S6.5 validate calendar dates (including leap years), 24-hour times, and emails", () => {
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2000-02-29")).toBe(true);
    expect(isValidIsoDate("1900-02-29")).toBe(false);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("2026-00-10")).toBe(false);
    expect(isValidIsoDate("2026-04-31")).toBe(false);
    expect(isValidIsoDate("2026-04-00")).toBe(false);
    expect(isValidIsoDate("05-12-2026")).toBe(false);

    expect(isValidTime24("00:00")).toBe(true);
    expect(isValidTime24("23:59")).toBe(true);
    expect(isValidTime24("24:00")).toBe(false);
    expect(isValidTime24("9:30")).toBe(false);

    expect(isValidEmail("ada@example.com")).toBe(true);
    expect(isValidEmail("ada@sub.example.co.ng")).toBe(true);
    expect(isValidEmail("ada example@example.com")).toBe(false);
    expect(isValidEmail("@example.com")).toBe(false);
    expect(isValidEmail("ada@localhost")).toBe(false);
    expect(isValidEmail("ada@.example.com")).toBe(false);
    expect(isValidEmail("ada@example.com.")).toBe(false);
    expect(isValidEmail("ada@ex..ample.com")).toBe(false);
    expect(isValidEmail("a@b@example.com")).toBe(false);
  });

  it("S5.2 rejects non-object containers, unknown fields, wrong types, bad enum values, and long strings all at once", () => {
    const nonObj = validateInput(sampleFields, null);
    expect(nonObj.ok).toBe(false);
    if (!nonObj.ok) {
      expect(nonObj.error.code).toBe("invalid_input");
      expect(nonObj.error.problems?.[0]?.field).toBe("input");
    }

    const arrayInput = validateInput([], ["not-an-object"]);
    expect(arrayInput.ok).toBe(false);

    const noFieldsExtra = validateInput([], { unexpected: "x" });
    expect(noFieldsExtra.ok).toBe(false);
    if (!noFieldsExtra.ok) {
      expect(noFieldsExtra.error.problems?.[0]?.fix).toContain("no fields");
    }

    const multi = validateInput(sampleFields, {
      extraField: "surprise",
      name: "   ",
      email: "not-an-email",
      phone: "123",
      date: "2026-02-30",
      time: "25:00",
      service: "cornrows",
      notes: "N".repeat(MAX_INPUT_STRING_LENGTH + 1),
      updates: "yes",
    });

    expect(multi.ok).toBe(false);
    if (!multi.ok) {
      expect(multi.error.code).toBe("invalid_input");
      expect(multi.error.problems).toHaveLength(5);
      expect(multi.error.what).toContain("9 fields need attention");
    }
  });

  it("S5.2 checks required checkboxes, custom maxLength, and choice fields with no available choices", () => {
    const fields: readonly FieldDefinition[] = [
      {
        name: "reason",
        kind: "message",
        label: "Reason",
        description: "Short reason.",
        required: true,
        maxLength: 20,
      },
      {
        name: "confirm",
        kind: "checkbox",
        label: "Confirm permanent action",
        description: "Confirm.",
        required: true,
      },
      {
        name: "soldOutChoice",
        kind: "choice",
        label: "Style",
        description: "Style.",
        required: false,
        choices: [{ value: "twist", label: "Twist", available: false }],
      },
    ];

    const missingConfirm = validateInput(fields, {
      reason: "A".repeat(25),
      soldOutChoice: "twist",
    });
    expect(missingConfirm.ok).toBe(false);
    if (!missingConfirm.ok) {
      expect(missingConfirm.error.problems).toHaveLength(3);
    }

    const falseConfirm = validateInput(fields, {
      reason: "Customer asked",
      confirm: false,
    });
    expect(falseConfirm.ok).toBe(false);
    if (!falseConfirm.ok) {
      expect(falseConfirm.error.problems).toHaveLength(1);
      expect(falseConfirm.error.problems?.[0]?.field).toBe("confirm");
    }

    const okConfirm = validateInput(fields, {
      reason: "Customer asked",
      confirm: true,
    });
    expect(okConfirm).toEqual({
      ok: true,
      values: {
        reason: "Customer asked",
        confirm: true,
      },
    });

    const missingRequiredAndEmptyChoices = validateInput(
      [
        {
          name: "title",
          kind: "name",
          label: "Title",
          description: "Title.",
          required: true,
        },
        {
          name: "category",
          kind: "choice",
          label: "Category",
          description: "Category.",
          required: false,
        },
      ],
      { category: "any" },
    );
    expect(missingRequiredAndEmptyChoices.ok).toBe(false);
    if (!missingRequiredAndEmptyChoices.ok) {
      expect(missingRequiredAndEmptyChoices.error.problems).toHaveLength(2);
    }
  });

  it("S6.5 enforces D23 consent checkbox rules for required and optional consent fields", () => {
    const consentFields: readonly FieldDefinition[] = [
      {
        name: "email",
        kind: "email",
        label: "Email",
        description: "Email.",
        required: true,
      },
      {
        name: "terms",
        kind: "checkbox",
        label: "Agree to booking policy",
        description: "Policy.",
        required: true,
        consent: true,
      },
      {
        name: "marketing",
        kind: "checkbox",
        label: "Send salon offers",
        description: "Offers.",
        required: false,
        consent: true,
      },
    ];

    const agentSetsRequired = validateInput(consentFields, {
      email: "ada@example.com",
      terms: true,
    });
    expect(agentSetsRequired.ok).toBe(false);
    if (!agentSetsRequired.ok) {
      expect(agentSetsRequired.error.code).toBe("needs_person");
    }

    const agentSetsOptional = validateInput(
      consentFields,
      { email: "ada@example.com", marketing: false },
      { consentState: { terms: true, marketing: true } },
    );
    expect(agentSetsOptional.ok).toBe(false);
    if (!agentSetsOptional.ok) {
      expect(agentSetsOptional.error.code).toBe("needs_person");
    }

    const untickedRequired = validateInput(consentFields, {
      email: "ada@example.com",
    });
    expect(untickedRequired.ok).toBe(false);
    if (!untickedRequired.ok) {
      expect(untickedRequired.error.code).toBe("needs_person");
    }

    const personTickedTermsLeftMarketingOff = validateInput(
      consentFields,
      { email: "ada@example.com" },
      { consentState: { terms: true, marketing: false } },
    );
    expect(personTickedTermsLeftMarketingOff).toEqual({
      ok: true,
      values: {
        email: "ada@example.com",
        terms: true,
        marketing: false,
      },
    });

    const personTickedBoth = validateInput(
      consentFields,
      { email: "ada@example.com" },
      { consentState: { terms: true, marketing: true } },
    );
    expect(personTickedBoth).toEqual({
      ok: true,
      values: {
        email: "ada@example.com",
        terms: true,
        marketing: true,
      },
    });
  });

  it("S5.3 property: any valid input built from a field list passes validation, and changing one field to a wrong type fails it", () => {
    const fieldNameArb = fc.stringMatching(/^[a-z][a-zA-Z0-9_]{0,12}$/);
    const nonConsentKindArb = fc.constantFrom(
      "name",
      "email",
      "phone",
      "message",
      "query",
      "date",
      "time",
      "checkbox",
      "choice",
    );

    const fieldListArb = fc
      .uniqueArray(fieldNameArb, { minLength: 1, maxLength: 6 })
      .chain((names) =>
        fc.tuple(
          ...names.map((name) =>
            fc
              .record({
                kind: nonConsentKindArb,
                required: fc.boolean(),
              })
              .map(
                ({ kind, required }): FieldDefinition =>
                  kind === "choice"
                    ? {
                        name,
                        kind,
                        label: `Label ${name}`,
                        description: `Description for ${name}.`,
                        required,
                        choices: [
                          { value: "opt_a", label: "Option A" },
                          { value: "opt_b", label: "Option B" },
                        ],
                      }
                    : {
                        name,
                        kind,
                        label: `Label ${name}`,
                        description: `Description for ${name}.`,
                        required,
                      },
              ),
          ),
        ),
      );

    const validValueForField = (
      field: FieldDefinition,
    ): fc.Arbitrary<string | boolean> => {
      switch (field.kind) {
        case "name":
        case "message":
        case "query":
          return fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 .,!?-]{0,40}$/);
        case "email":
          return fc
            .tuple(
              fc.stringMatching(/^[a-z0-9]{1,10}$/),
              fc.stringMatching(/^[a-z0-9]{1,10}$/),
              fc.constantFrom("com", "org", "ng"),
            )
            .map(([user, host, tld]) => `${user}@${host}.${tld}`);
        case "phone":
          return fc
            .stringMatching(/^[0-9]{10}$/)
            .map((tenDigits) => `0${tenDigits}`);
        case "date":
          return fc
            .tuple(
              fc.integer({ min: 2024, max: 2030 }),
              fc.integer({ min: 1, max: 12 }),
              fc.integer({ min: 1, max: 28 }),
            )
            .map(
              ([y, m, d]) =>
                `${String(y)}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
            );
        case "time":
          return fc
            .tuple(
              fc.integer({ min: 0, max: 23 }),
              fc.integer({ min: 0, max: 59 }),
            )
            .map(
              ([h, m]) =>
                `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
            );
        case "checkbox":
          return field.required ? fc.constant(true) : fc.boolean();
        case "choice":
          return fc.constantFrom("opt_a", "opt_b");
      }
    };

    const wrongTypeForField = (
      field: FieldDefinition,
    ): fc.Arbitrary<unknown> =>
      field.kind === "checkbox"
        ? fc.oneof(
            fc.constant("true"),
            fc.integer(),
            fc.constant(null),
            fc.array(fc.boolean()),
          )
        : fc.oneof(
            fc.integer(),
            fc.boolean(),
            fc.constant(null),
            fc.array(fc.string()),
          );

    const scenarioArb = fieldListArb.chain((fields) => {
      const entryArbs = fields.map((field) =>
        field.required
          ? validValueForField(field).map((val) => [field.name, val] as const)
          : fc
              .tuple(fc.boolean(), validValueForField(field))
              .map(([include, val]) =>
                include
                  ? ([field.name, val] as const)
                  : ([field.name, undefined] as const),
              ),
      );

      return fc
        .tuple(
          fc.tuple(...entryArbs),
          fc.integer({ min: 0, max: fields.length - 1 }),
        )
        .chain(([entries, wrongIdx]) => {
          const target = fields[wrongIdx];
          const wrongArb = target
            ? wrongTypeForField(target)
            : fc.constant(123);
          return wrongArb.map((wrongVal) => ({
            fields,
            entries,
            wrongIdx,
            wrongVal,
          }));
        });
    });

    fc.assert(
      fc.property(scenarioArb, ({ fields, entries, wrongIdx, wrongVal }) => {
        const validInput: Record<string, unknown> = {};
        for (const [k, v] of entries) {
          if (v !== undefined) {
            validInput[k] = v;
          }
        }

        const validOutcome = validateInput(fields, validInput);
        expect(validOutcome.ok).toBe(true);

        const targetField = fields[wrongIdx];
        if (targetField !== undefined) {
          const brokenInput: Record<string, unknown> = {
            ...validInput,
            [targetField.name]: wrongVal,
          };
          const brokenOutcome = validateInput(fields, brokenInput);
          expect(brokenOutcome.ok).toBe(false);
          if (!brokenOutcome.ok) {
            expect(brokenOutcome.error.code).toBe("invalid_input");
          }
        }
      }),
    );
  });
});
