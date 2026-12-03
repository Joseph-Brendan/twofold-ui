import * as React from "react";
import type { ActionVisualState } from "../core/describe";
import { type HandlerFailure, isHandlerFailure } from "../core/errors";
import { getFallbackAttributes } from "../core/fallback";
import type { FieldDefinition } from "../core/fields";
import {
  type ActionError,
  type ActionResult,
  buildErrorResult,
  buildSuccessResult,
  type FieldProblem,
} from "../core/results";
import {
  type PreparedActionInput,
  useAgentAction,
} from "../core/useAgentAction";
import { Button } from "../ui/Button";
import { joinClassNames } from "../ui/classes";
import { StatusMessage, type StatusTone } from "../ui/StatusMessage";

export interface CheckoutPaymentData extends Record<string, unknown> {
  readonly reference: string;
  readonly formattedAmount: string;
  readonly amount: number;
  readonly currency: string;
}

export type CheckoutHandlerResult =
  | {
      readonly reference: string;
    }
  | HandlerFailure;

export interface CheckoutButtonProps {
  readonly amount: number;
  readonly currency: string;
  readonly onPay: () => CheckoutHandlerResult | Promise<CheckoutHandlerResult>;
  readonly locale?: string;
  readonly itemLabel?: string;
  readonly buttonLabel?: string;
  readonly actionName?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onResult?: (result: ActionResult<CheckoutPaymentData>) => void;
}

interface CurrencySetup {
  readonly formattedAmount: string;
  readonly currency: string;
}

interface ActivePayment {
  readonly caller: "person" | "agent";
  readonly promise: Promise<ActionResult>;
}

const DEFAULT_ACTION_NAME = "pay";
const DEFAULT_LOCALE = "en-NG";
const MAX_ITEM_LABEL_LENGTH = 100;
const PAY_FIELDS: readonly FieldDefinition[] = [
  {
    name: "confirm",
    kind: "checkbox",
    label: "Confirm payment",
    description: "The person approved this payment.",
    required: true,
  },
];
const SUPPORTED_CURRENCIES: ReadonlySet<string> = new Set(
  Intl.supportedValuesOf("currency"),
);

function readProperty(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  if (!(key in value)) {
    return undefined;
  }
  return Reflect.get(value, key);
}

function readStringProperty(value: unknown, key: string): string | undefined {
  const candidate = readProperty(value, key);
  return typeof candidate === "string" ? candidate : undefined;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function formatCurrencyAmount(
  amount: number,
  currency: string,
  locale: string,
): string {
  const base = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  });
  const digits = base.resolvedOptions().maximumFractionDigits ?? 2;
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const scale = 10 ** digits;
  const integerPart = Math.floor(amount / scale);
  const fractionPart = amount - integerPart * scale;

  const integerText = formatter
    .formatToParts(integerPart)
    .filter((part) => part.type === "integer" || part.type === "group")
    .map((part) => part.value)
    .join("");

  const fractionText =
    digits > 0
      ? new Intl.NumberFormat(locale, {
          useGrouping: false,
          minimumIntegerDigits: digits,
          maximumFractionDigits: 0,
        }).format(fractionPart)
      : "";

  const template = formatter.formatToParts(0);

  return template
    .map((part) => {
      if (part.type === "integer") {
        return integerText;
      }
      if (part.type === "fraction") {
        return fractionText;
      }
      if (part.type === "group") {
        return "";
      }
      return part.value;
    })
    .join("");
}

function createCurrencySetup(
  amount: number,
  currency: string,
  locale: string,
): CurrencySetup | null {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return null;
  }

  try {
    const formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    });
    const resolvedCurrency = formatter.resolvedOptions().currency;

    if (
      resolvedCurrency === undefined ||
      !SUPPORTED_CURRENCIES.has(resolvedCurrency)
    ) {
      return null;
    }

    return {
      formattedAmount: formatCurrencyAmount(amount, resolvedCurrency, locale),
      currency: resolvedCurrency,
    };
  } catch {
    return null;
  }
}

function buildBusyError(formattedAmount: string): ActionError {
  return buildErrorResult("busy", {
    what: `Payment of ${formattedAmount} is already in progress.`,
    why: "A payment is currently running on this button.",
    fix: "Do not send another payment while this one is running.",
    next: "Wait for the current payment to finish.",
  });
}

function buildAlreadyDoneError(
  formattedAmount: string,
  reference: string,
  actionName: string,
): ActionError {
  return buildErrorResult("already_done", {
    what: `Payment of ${formattedAmount} already succeeded (Reference: ${reference}).`,
    why: "Running pay again would charge the person twice.",
    fix: `Do not call ${actionName} again; keep reference ${reference}.`,
    next: `Share payment reference ${reference} with the person.`,
  });
}

function buildNeedsConfirmationError(
  formattedAmount: string,
  actionName: string,
): ActionError {
  return buildErrorResult("needs_confirmation", {
    what: `Payment of ${formattedAmount} needs confirmation.`,
    why: "The person has not approved this payment yet.",
    fix: "Send confirm set to true only after the person approves.",
    next: `Ask the person to approve the payment, then call ${actionName} with confirm set to true.`,
  });
}

function buildInvalidInputError(actionName: string): ActionError {
  return buildErrorResult("invalid_input", {
    what: "Pay takes only the confirm field.",
    why: "The payment amount is fixed on the page and cannot be changed.",
    fix: "Pass confirm set to true and no other fields.",
    next: `Call ${actionName} again with { confirm: true }.`,
    problems: [
      {
        field: "input",
        what: "Expected only the confirm field.",
        fix: "Pass { confirm: true }.",
      },
    ],
  });
}

function buildUnavailableError(message: string | undefined): ActionError {
  return buildErrorResult("unavailable", {
    what: message ?? "Payment is not available right now.",
    why: "Checkout cannot accept this payment at the moment.",
    fix: "Try again later when checkout is open.",
    next: "Tell the person that payment could not be taken right now.",
  });
}

function buildNotFoundError(message: string | undefined): ActionError {
  return buildErrorResult("not_found", {
    what: message ?? "The order for this payment could not be found.",
    why: "The item or order linked to this payment no longer exists.",
    fix: "Refresh the order on the page before paying.",
    next: "Tell the person that the order was not found.",
  });
}

function buildSlotTakenError(message: string | undefined): ActionError {
  return buildErrorResult("slot_taken", {
    what: message ?? "The slot for this payment was just taken.",
    why: "Someone else claimed the reservation before payment finished.",
    fix: "Pick another free time before paying.",
    next: "Tell the person no charge was made and choose another time.",
  });
}

function buildHandlerFailedError(
  formattedAmount: string,
  message: string | undefined,
): ActionError {
  return buildErrorResult("handler_failed", {
    what: message ?? `Payment of ${formattedAmount} did not go through.`,
    why: "The payment step failed before completing.",
    fix: "Try the payment again or check payment details with the person.",
    next: "Tell the person the payment failed and ask before retrying.",
  });
}

function toCheckoutResult(
  result: ActionResult,
  fallback: CheckoutPaymentData,
): ActionResult<CheckoutPaymentData> {
  if (!result.ok) {
    return result;
  }

  const amount = result.data.amount;

  return {
    ok: true,
    summary: result.summary,
    data: {
      reference:
        readStringProperty(result.data, "reference") ?? fallback.reference,
      formattedAmount:
        readStringProperty(result.data, "formattedAmount") ??
        fallback.formattedAmount,
      amount: typeof amount === "number" ? amount : fallback.amount,
      currency:
        readStringProperty(result.data, "currency") ?? fallback.currency,
    },
  };
}

export const CheckoutButton = React.forwardRef<
  HTMLDivElement,
  CheckoutButtonProps
>(function CheckoutButton(
  {
    amount,
    currency,
    onPay,
    locale = DEFAULT_LOCALE,
    itemLabel,
    buttonLabel,
    actionName = DEFAULT_ACTION_NAME,
    disabled = false,
    className,
    onResult,
  },
  ref,
) {
  const setup = React.useMemo(
    () => createCurrencySetup(amount, currency, locale),
    [amount, currency, locale],
  );
  const formattedAmount = setup?.formattedAmount ?? "";
  const resolvedCurrency = setup?.currency ?? currency;
  const itemLabelText = itemLabel?.trim();
  const hasItemLabel = itemLabelText !== undefined && itemLabelText.length > 0;
  const itemLabelTooLong =
    itemLabel !== undefined && itemLabel.length > MAX_ITEM_LABEL_LENGTH;
  const customButtonLabel =
    buttonLabel !== undefined && buttonLabel.trim().length > 0
      ? buttonLabel
      : undefined;
  const invalidSetupReason =
    setup === null
      ? "The amount or currency is not valid."
      : itemLabelTooLong
        ? `The item label is longer than ${String(MAX_ITEM_LABEL_LENGTH)} characters.`
        : undefined;

  const [paymentState, setPaymentState] =
    React.useState<ActionVisualState>("idle");
  const [personPaying, setPersonPaying] = React.useState(false);
  const [statusText, setStatusText] = React.useState("");
  const [statusDetail, setStatusDetail] = React.useState("");
  const [statusProblems, setStatusProblems] = React.useState<
    readonly FieldProblem[]
  >([]);
  const [statusTone, setStatusTone] = React.useState<StatusTone>("neutral");
  const [focusRequested, setFocusRequested] = React.useState(false);

  const statusRef = React.useRef<HTMLDivElement>(null);
  const activePaymentRef = React.useRef<ActivePayment | null>(null);
  const completedReferenceRef = React.useRef<string | null>(null);
  const onResultRef = React.useRef(onResult);

  React.useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const requestFocus = React.useCallback(() => {
    setFocusRequested(true);
  }, []);

  React.useEffect(() => {
    if (!focusRequested) {
      return;
    }
    statusRef.current?.focus();
    setFocusRequested(false);
  }, [focusRequested]);

  const handleResult = React.useCallback(
    (result: ActionResult, caller: "person" | "agent", moveFocus: boolean) => {
      const fallback: CheckoutPaymentData = {
        reference: "",
        formattedAmount,
        amount,
        currency: resolvedCurrency,
      };
      onResultRef.current?.(toCheckoutResult(result, fallback));

      if (caller === "agent") {
        if (
          !result.ok &&
          result.code === "busy" &&
          activePaymentRef.current !== null
        ) {
          return;
        }
        if (
          !result.ok &&
          result.code === "already_done" &&
          completedReferenceRef.current !== null
        ) {
          return;
        }
      }

      if (result.ok) {
        const reference =
          readStringProperty(result.data, "reference") ?? "unknown";
        const paidAmount =
          readStringProperty(result.data, "formattedAmount") ?? formattedAmount;

        setPaymentState("success");
        setStatusTone("success");
        setStatusText(
          `Payment of ${paidAmount} complete. Reference: ${reference}.`,
        );
        setStatusDetail("");
        setStatusProblems([]);

        if (caller === "person" && moveFocus) {
          requestFocus();
        }
        return;
      }

      setPaymentState("error");
      setStatusTone("error");
      setStatusText(result.what);
      setStatusDetail(result.fix);
      setStatusProblems(result.problems ?? []);

      if (caller === "person" && moveFocus) {
        requestFocus();
      }
    },
    [amount, formattedAmount, requestFocus, resolvedCurrency],
  );

  const performPayment = React.useCallback(async (): Promise<ActionResult> => {
    if (setup === null) {
      return buildUnavailableError(undefined);
    }

    let outcome: unknown;

    try {
      outcome = await onPay();
    } catch {
      return buildHandlerFailedError(formattedAmount, undefined);
    }

    if (isHandlerFailure(outcome)) {
      if (outcome.code === "unavailable") {
        return buildUnavailableError(outcome.message);
      }
      if (outcome.code === "not_found") {
        return buildNotFoundError(outcome.message);
      }
      if (outcome.code === "slot_taken") {
        return buildSlotTakenError(outcome.message);
      }
      return buildHandlerFailedError(formattedAmount, outcome.message);
    }

    const reference = readStringProperty(outcome, "reference")?.trim();

    if (reference === undefined || reference.length === 0) {
      return buildHandlerFailedError(formattedAmount, undefined);
    }

    completedReferenceRef.current = reference;

    return buildSuccessResult(
      `Paid ${formattedAmount}. Reference: ${reference}.`,
      {
        reference,
        formattedAmount,
        amount,
        currency: setup.currency,
      },
    );
  }, [amount, formattedAmount, onPay, setup]);

  const runPayment = React.useCallback(
    async (caller: "person" | "agent"): Promise<ActionResult> => {
      const active = activePaymentRef.current;

      if (active !== null) {
        return active.promise;
      }

      const completedReference = completedReferenceRef.current;

      if (completedReference !== null) {
        return buildAlreadyDoneError(
          formattedAmount,
          completedReference,
          actionName,
        );
      }

      const promise = performPayment();
      activePaymentRef.current = { caller, promise };

      try {
        return await promise;
      } finally {
        if (activePaymentRef.current?.promise === promise) {
          activePaymentRef.current = null;
        }
      }
    },
    [actionName, formattedAmount, performPayment],
  );

  const handleAgentPayment =
    React.useCallback(async (): Promise<ActionResult> => {
      if (disabled || setup === null || invalidSetupReason !== undefined) {
        return buildUnavailableError(undefined);
      }

      const completedReference = completedReferenceRef.current;

      if (completedReference !== null) {
        return buildAlreadyDoneError(
          formattedAmount,
          completedReference,
          actionName,
        );
      }

      if (activePaymentRef.current !== null) {
        return buildBusyError(formattedAmount);
      }

      setPaymentState("loading");
      setStatusTone("neutral");
      setStatusText(`Processing payment of ${formattedAmount}...`);
      setStatusDetail("");
      setStatusProblems([]);

      return runPayment("agent");
    }, [
      actionName,
      disabled,
      formattedAmount,
      invalidSetupReason,
      runPayment,
      setup,
    ]);

  const preValidate = React.useCallback(
    (_rawInput: unknown): ActionError | null => {
      const completedReference = completedReferenceRef.current;

      if (completedReference !== null) {
        return buildAlreadyDoneError(
          formattedAmount,
          completedReference,
          actionName,
        );
      }

      if (activePaymentRef.current !== null) {
        return buildBusyError(formattedAmount);
      }

      return null;
    },
    [actionName, formattedAmount],
  );

  const prepareInput = React.useCallback(
    (rawInput: unknown): PreparedActionInput => {
      if (!isPlainRecord(rawInput)) {
        return { ok: false, error: buildInvalidInputError(actionName) };
      }

      const keys = Object.keys(rawInput);
      if (keys.some((key) => key !== "confirm")) {
        return { ok: false, error: buildInvalidInputError(actionName) };
      }

      if (rawInput.confirm !== true) {
        return {
          ok: false,
          error: buildNeedsConfirmationError(formattedAmount, actionName),
        };
      }

      return { ok: true, values: { confirm: true } };
    },
    [actionName, formattedAmount],
  );

  const description =
    setup !== null
      ? `Pays ${setup.formattedAmount} (${setup.currency})${hasItemLabel ? ` for ${itemLabelText}` : ""}. Moves real money.`
      : "Pays a fixed amount on the page. Moves real money.";

  useAgentAction({
    name: actionName,
    description,
    risk: "money",
    fields: PAY_FIELDS,
    available: setup !== null,
    disabled,
    handlerName: "onPay",
    preValidate,
    prepareInput,
    busyError: () => buildBusyError(formattedAmount),
    handler: async () => handleAgentPayment(),
    onResult: (result) => handleResult(result, "agent", false),
    ...(setup !== null ? { formattedAmount: setup.formattedAmount } : {}),
    ...(invalidSetupReason !== undefined ? { invalidSetupReason } : {}),
  });

  const visualState: ActionVisualState = disabled
    ? "disabled"
    : setup === null
      ? "unavailable"
      : paymentState;

  const canPay =
    setup !== null && !disabled && paymentState !== "success" && !personPaying;

  const handleClick = async () => {
    if (!canPay || completedReferenceRef.current !== null) {
      return;
    }

    setPersonPaying(true);

    try {
      const active = activePaymentRef.current;

      if (active !== null) {
        await active.promise;
        requestFocus();
        return;
      }

      setPaymentState("loading");
      setStatusTone("neutral");
      setStatusText(`Processing payment of ${formattedAmount}...`);
      setStatusDetail("");
      setStatusProblems([]);

      const result = await runPayment("person");
      handleResult(result, "person", true);
    } finally {
      setPersonPaying(false);
    }
  };

  const amountId = React.useId();
  const unavailableMessage =
    setup === null ? "Payment is unavailable right now." : "";
  const displayStatusText =
    unavailableMessage.length > 0 ? unavailableMessage : statusText;
  const displayTone: StatusTone =
    unavailableMessage.length > 0 ? "unavailable" : statusTone;
  const displayDetail = unavailableMessage.length > 0 ? "" : statusDetail;
  const displayProblems = unavailableMessage.length > 0 ? [] : statusProblems;

  let buttonText: string;

  if (setup === null) {
    buttonText = "Payment is unavailable right now.";
  } else if (personPaying) {
    buttonText = `Paying ${formattedAmount}...`;
  } else if (paymentState === "success") {
    buttonText = `Paid ${formattedAmount}`;
  } else {
    buttonText = customButtonLabel ?? `Pay ${formattedAmount}`;
  }

  return (
    <div
      ref={ref}
      className={joinClassNames("tf-checkout", "tf-root", className)}
    >
      {setup !== null ? (
        <p className="tf-checkout-amount" id={amountId}>
          {hasItemLabel
            ? `${itemLabelText} - ${setup.formattedAmount}`
            : `Amount due: ${setup.formattedAmount}`}
        </p>
      ) : null}

      <Button
        type="button"
        variant="primary"
        disabled={!canPay}
        aria-describedby={
          customButtonLabel !== undefined && setup !== null
            ? amountId
            : undefined
        }
        {...getFallbackAttributes(actionName, "money", visualState)}
        onClick={() => {
          void handleClick();
        }}
      >
        {buttonText}
      </Button>

      <StatusMessage ref={statusRef} tabIndex={-1} tone={displayTone}>
        {displayStatusText}
        {displayDetail.length > 0 ? (
          <p className="tf-help">{displayDetail}</p>
        ) : null}
        {displayProblems.length > 0 ? (
          <ul className="tf-error-list">
            {displayProblems.map((problem, index) => (
              <li
                className="tf-error-item"
                key={`${problem.field}-${String(index)}`}
              >
                {problem.what} {problem.fix}
              </li>
            ))}
          </ul>
        ) : null}
      </StatusMessage>
    </div>
  );
});
