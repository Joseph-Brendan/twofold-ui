import {
  DEFAULT_PHONE_COUNTRY,
  type FieldDefinition,
  type PhoneCountry,
} from "./fields";
import {
  type ActionError,
  buildErrorResult,
  type FieldProblem,
} from "./results";

export const MAX_INPUT_STRING_LENGTH = 1000;

export interface ValidateOptions {
  readonly consentState?: Readonly<Record<string, boolean>>;
}

export type ValidationOutcome =
  | {
      readonly ok: true;
      readonly values: Record<string, string | boolean>;
    }
  | {
      readonly ok: false;
      readonly error: ActionError;
    };

export function isValidEmail(value: string): boolean {
  if (/\s/.test(value)) {
    return false;
  }
  const atIndex = value.indexOf("@");
  if (atIndex <= 0 || value.indexOf("@", atIndex + 1) !== -1) {
    return false;
  }
  const domain = value.slice(atIndex + 1);
  return (
    domain.includes(".") &&
    !domain.startsWith(".") &&
    !domain.endsWith(".") &&
    !domain.includes("..")
  );
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (month < 1 || month > 12) {
    return false;
  }
  const maxDay = daysInMonth(year, month);
  return day >= 1 && day <= maxDay;
}

export function isValidTime24(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function normalizePhone(
  value: string,
  country: PhoneCountry = DEFAULT_PHONE_COUNTRY,
): string | null {
  const cleaned = value.replace(/[ \-()]/g, "");
  if (!/^\+?[0-9]+$/.test(cleaned)) {
    return null;
  }

  if (cleaned.startsWith("+")) {
    const digits = cleaned.slice(1);
    if (digits.startsWith(country.dialCode)) {
      const national = digits.slice(country.dialCode.length);
      const hasValidTrunk =
        country.trunkPrefix === "" || !national.startsWith(country.trunkPrefix);
      if (national.length === country.nationalDigits && hasValidTrunk) {
        return `+${country.dialCode}${national}`;
      }
      return null;
    }

    if (digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0")) {
      return `+${digits}`;
    }
    return null;
  }

  if (cleaned.startsWith(country.trunkPrefix)) {
    const national = cleaned.slice(country.trunkPrefix.length);
    if (national.length === country.nationalDigits) {
      return `+${country.dialCode}${national}`;
    }
  }

  return null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateInput(
  fields: readonly FieldDefinition[],
  rawInput: unknown,
  options?: ValidateOptions,
): ValidationOutcome {
  if (!isPlainRecord(rawInput)) {
    return {
      ok: false,
      error: buildErrorResult("invalid_input", {
        what: "Input must be a set of named fields.",
        why: "The input was not an object of field names and values.",
        fix: "Pass an object with the expected field names.",
        next: "Call the action again with a valid input object.",
        problems: [
          {
            field: "input",
            what: "Expected an object of named fields.",
            fix: "Pass an object such as {}.",
          },
        ],
      }),
    };
  }

  const values: Record<string, string | boolean> = {};

  for (const field of fields) {
    if (field.kind === "checkbox" && field.consent === true) {
      if (Object.hasOwn(rawInput, field.name)) {
        const what = field.required
          ? `A person must tick '${field.label}' on the page.`
          : `An agent cannot set '${field.label}'.`;
        return {
          ok: false,
          error: buildErrorResult("needs_person", {
            what,
            why: "Only the person using the page is allowed to give consent.",
            fix: `Do not send '${field.name}'; let the person tick '${field.label}' themselves.`,
            next: `Ask the person to tick '${field.label}' on the page, or call again without '${field.name}'.`,
          }),
        };
      }

      const personTicked = options?.consentState?.[field.name] === true;
      if (field.required && !personTicked) {
        return {
          ok: false,
          error: buildErrorResult("needs_person", {
            what: `A person must tick '${field.label}' on the page.`,
            why: "Only the person using the page is allowed to give consent.",
            fix: `Let the person tick '${field.label}' on the page first.`,
            next: `Ask the person to tick '${field.label}' on the page and submit.`,
          }),
        };
      }

      values[field.name] = personTicked;
    }
  }

  const allowedFieldNames = fields
    .filter((f) => !(f.kind === "checkbox" && f.consent === true))
    .map((f) => f.name);
  const allowedNameSet = new Set(allowedFieldNames);
  const problems: FieldProblem[] = [];

  for (const key of Object.keys(rawInput)) {
    if (!allowedNameSet.has(key)) {
      const fix =
        allowedFieldNames.length > 0
          ? `Remove '${key}'. Allowed fields: ${allowedFieldNames.join(", ")}.`
          : `Remove '${key}'; this action takes no fields.`;
      problems.push({
        field: key,
        what: `Unknown field '${key}'.`,
        fix,
      });
    }
  }

  for (const field of fields) {
    if (field.kind === "checkbox" && field.consent === true) {
      continue;
    }

    const hasValue =
      Object.hasOwn(rawInput, field.name) && rawInput[field.name] !== undefined;
    const rawValue = rawInput[field.name];

    if (field.kind === "checkbox") {
      if (!hasValue) {
        if (field.required) {
          problems.push({
            field: field.name,
            what: `'${field.label}' is required.`,
            fix: `Set '${field.name}' to true.`,
          });
        } else {
          values[field.name] = false;
        }
        continue;
      }

      if (typeof rawValue !== "boolean") {
        problems.push({
          field: field.name,
          what: `'${field.label}' must be true or false.`,
          fix: `Send true or false for '${field.name}'.`,
        });
        continue;
      }

      if (field.required && rawValue !== true) {
        problems.push({
          field: field.name,
          what: `Tick '${field.label}' to continue.`,
          fix: `Set '${field.name}' to true.`,
        });
        continue;
      }

      values[field.name] = rawValue;
      continue;
    }

    if (!hasValue) {
      if (field.required) {
        problems.push({
          field: field.name,
          what: `'${field.label}' is required.`,
          fix: `Provide a value for '${field.name}'.`,
        });
      }
      continue;
    }

    if (typeof rawValue !== "string") {
      problems.push({
        field: field.name,
        what: `'${field.label}' must be text.`,
        fix: `Send '${field.name}' as text.`,
      });
      continue;
    }

    const maxLen =
      field.maxLength !== undefined && field.maxLength < MAX_INPUT_STRING_LENGTH
        ? field.maxLength
        : MAX_INPUT_STRING_LENGTH;

    if (rawValue.length > maxLen) {
      problems.push({
        field: field.name,
        what: `'${field.label}' is longer than ${String(maxLen)} characters.`,
        fix: `Shorten '${field.name}' to ${String(maxLen)} characters or fewer.`,
      });
      continue;
    }

    const trimmed = rawValue.trim();
    if (trimmed.length === 0) {
      if (field.required) {
        problems.push({
          field: field.name,
          what: `'${field.label}' cannot be blank.`,
          fix: `Enter a non-empty value for '${field.name}'.`,
        });
      }
      continue;
    }

    switch (field.kind) {
      case "name":
      case "message":
      case "query": {
        values[field.name] = trimmed;
        break;
      }
      case "email": {
        if (!isValidEmail(trimmed)) {
          problems.push({
            field: field.name,
            what: `'${field.label}' is not a valid email address.`,
            fix: "Enter an email address such as ada@example.com.",
          });
        } else {
          values[field.name] = trimmed;
        }
        break;
      }
      case "phone": {
        const country = field.phoneCountry ?? DEFAULT_PHONE_COUNTRY;
        const normalized = normalizePhone(trimmed, country);
        if (normalized === null) {
          problems.push({
            field: field.name,
            what: `'${field.label}' is not a valid phone number.`,
            fix: `Enter a phone number such as ${country.example} or +${country.dialCode}.`,
          });
        } else {
          values[field.name] = normalized;
        }
        break;
      }
      case "date": {
        if (!isValidIsoDate(trimmed)) {
          problems.push({
            field: field.name,
            what: `'${field.label}' must be a real date as YYYY-MM-DD.`,
            fix: "Enter a real calendar date as YYYY-MM-DD, such as 2026-12-05.",
          });
        } else {
          values[field.name] = trimmed;
        }
        break;
      }
      case "time": {
        if (!isValidTime24(trimmed)) {
          problems.push({
            field: field.name,
            what: `'${field.label}' must be a 24-hour time as HH:MM.`,
            fix: "Enter a 24-hour time from 00:00 to 23:59, such as 14:30.",
          });
        } else {
          values[field.name] = trimmed;
        }
        break;
      }
      case "choice": {
        const availableValues = (field.choices ?? [])
          .filter((c) => c.available !== false)
          .map((c) => c.value);
        if (!availableValues.includes(rawValue)) {
          const fix =
            availableValues.length > 0
              ? `Choose one of: ${availableValues.join(", ")}.`
              : "No choices are available right now.";
          problems.push({
            field: field.name,
            what: `'${rawValue}' is not an allowed choice for '${field.label}'.`,
            fix,
          });
        } else {
          values[field.name] = rawValue;
        }
        break;
      }
    }
  }

  if (problems.length > 0) {
    const firstProblem = problems[0];
    let what = "Some fields need attention.";
    if (problems.length === 1 && firstProblem !== undefined) {
      what = firstProblem.what;
    } else if (problems.length <= 5) {
      what = `${String(problems.length)} fields need attention.`;
    } else {
      what = `${String(problems.length)} fields need attention (showing the first 5).`;
    }

    return {
      ok: false,
      error: buildErrorResult("invalid_input", {
        what,
        why: "One or more input fields are missing or invalid.",
        fix: "Update each listed field and try again.",
        next: "Call the action again with the corrected fields.",
        problems,
      }),
    };
  }

  return {
    ok: true,
    values,
  };
}
