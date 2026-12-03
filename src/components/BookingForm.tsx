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
import { useAgentAction } from "../core/useAgentAction";
import { isValidIsoDate, isValidTime24, validateInput } from "../core/validate";
import { Button } from "../ui/Button";
import { joinClassNames } from "../ui/classes";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { StatusMessage, type StatusTone } from "../ui/StatusMessage";

export interface BookingService {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly available?: boolean;
  readonly unavailableReason?: string;
}

export type BookingSlot =
  | string
  | {
      readonly time: string;
      readonly available: boolean;
    };

export interface BookingDetails {
  readonly service: string;
  readonly date: string;
  readonly time: string;
  readonly name: string;
  readonly email: string;
}

export type BookingHandlerResult =
  | {
      readonly reference: string;
    }
  | HandlerFailure;

export interface BookingActionNames {
  readonly checkAvailability?: string;
  readonly book?: string;
}

export interface BookingFormProps {
  readonly services: readonly BookingService[];
  readonly getSlots: (
    date: string,
    serviceId: string,
  ) => readonly BookingSlot[] | Promise<readonly BookingSlot[]>;
  readonly onBook: (
    booking: BookingDetails,
  ) => BookingHandlerResult | Promise<BookingHandlerResult>;
  readonly label?: string;
  readonly defaultService?: string;
  readonly defaultDate?: string;
  readonly actionNames?: BookingActionNames;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onResult?: (result: ActionResult<Record<string, unknown>>) => void;
}

interface FocusRequest {
  readonly target: "status" | "field";
  readonly field: string | undefined;
}

interface ActiveRequest {
  readonly id: number;
  readonly caller: "person" | "agent";
  readonly phase: "check" | "book";
  readonly done: Promise<void>;
  readonly finish: () => void;
  superseded: boolean;
  onBookStarted: boolean;
}

interface CompletedBooking {
  readonly service: string;
  readonly date: string;
  readonly time: string;
  readonly name: string;
  readonly email: string;
  readonly reference: string;
}

type PreparedInput =
  | {
      readonly ok: true;
      readonly values: Record<string, string | boolean>;
    }
  | {
      readonly ok: false;
      readonly error: ActionError;
    };

type FreeTimeEntry = {
  readonly date: string;
  readonly time: string;
};

const CHECK_NAME = "check_availability";
const BOOK_NAME = "book_appointment";

const DATE_FIELD_BASE: Omit<FieldDefinition, "description"> = {
  name: "date",
  kind: "date",
  label: "Date",
  required: true,
  helpText: "Format: YYYY-MM-DD in local time.",
};

const TIME_FIELD_BASE: Omit<FieldDefinition, "description"> = {
  name: "time",
  kind: "time",
  label: "Time",
  required: true,
};

const NAME_FIELD_BASE: Omit<FieldDefinition, "description"> = {
  name: "name",
  kind: "name",
  label: "Your name",
  required: true,
};

const EMAIL_FIELD_BASE: Omit<FieldDefinition, "description"> = {
  name: "email",
  kind: "email",
  label: "Email address",
  required: true,
};

function isServiceAvailable(service: BookingService): boolean {
  return service.available !== false;
}

function buildServiceChoices(services: readonly BookingService[]): readonly {
  readonly value: string;
  readonly label: string;
  readonly available: boolean;
  readonly unavailableReason?: string;
}[] {
  return services.map((service) => ({
    value: service.id,
    label: service.label,
    available: isServiceAvailable(service),
    ...(service.unavailableReason !== undefined
      ? { unavailableReason: service.unavailableReason }
      : {}),
  }));
}

function availableServiceIds(services: readonly BookingService[]): string {
  return services
    .filter(isServiceAvailable)
    .map((service) => service.id)
    .join(", ");
}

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

function readStringArray(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function normalizeFreeTimes(rawSlots: unknown): readonly string[] {
  if (!Array.isArray(rawSlots)) {
    throw new Error("Slots must be a list.");
  }

  const times = new Set<string>();
  const taken = new Set<string>();

  for (const slot of rawSlots) {
    if (typeof slot === "string") {
      const time = slot.trim();
      if (isValidTime24(time)) {
        times.add(time);
      }
      continue;
    }

    if (typeof slot === "object" && slot !== null) {
      const rawTime = readStringProperty(slot, "time");
      const time = rawTime?.trim();
      const available = readProperty(slot, "available");

      if (time !== undefined && isValidTime24(time)) {
        if (available === false) {
          taken.add(time);
        } else {
          times.add(time);
        }
      }
    }
  }

  for (const time of taken) {
    times.delete(time);
  }

  return Array.from(times).sort();
}

function addOneDay(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const next = new Date(Date.UTC(year, month - 1, day + 1));

  return [
    String(next.getUTCFullYear()).padStart(4, "0"),
    String(next.getUTCMonth() + 1).padStart(2, "0"),
    String(next.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function collectNextFreeEntries(
  date: string,
  requestedTime: string,
  sameDayTimes: readonly string[],
  nextDate: string,
  nextDayTimes: readonly string[],
): readonly FreeTimeEntry[] {
  const laterToday = sameDayTimes
    .filter((time) => time > requestedTime)
    .slice(0, 3);
  const entries: FreeTimeEntry[] = laterToday.map((time) => ({
    date,
    time,
  }));

  for (const time of nextDayTimes) {
    if (entries.length >= 3) {
      break;
    }
    entries.push({ date: nextDate, time });
  }

  return entries;
}

function formatNextFreeTimesFix(
  date: string,
  entries: readonly FreeTimeEntry[],
  nextDate: string,
): string {
  if (entries.length === 0) {
    return `No free times remain on ${date} or ${nextDate}; pick a later date.`;
  }

  const listed = entries
    .map((entry) => `${entry.date} at ${entry.time}`)
    .join(", ");
  return `Next free times: ${listed}.`;
}

function humanProblemText(problem: FieldProblem): string {
  if (problem.field === "name") {
    return "Enter your name.";
  }
  if (problem.field === "email") {
    return "Enter an email address such as ada@example.com.";
  }
  if (problem.field === "date") {
    return "Pick a date as YYYY-MM-DD.";
  }
  if (problem.field === "time") {
    return "Choose a free time.";
  }
  return problem.fix;
}

function buildInvalidInputError(
  action: "check" | "book",
  checkName: string,
  bookName: string,
  problems: readonly FieldProblem[],
  problemCount: number,
): ActionError {
  if (action === "check") {
    return buildErrorResult("invalid_input", {
      what: "Check the date and service fields.",
      why: "One or more fields are missing or in the wrong format.",
      fix: "Send service as a text ID and date as YYYY-MM-DD, such as 2026-12-05.",
      next: `Fix the listed fields and call ${checkName} again.`,
      problems,
    });
  }

  const countNote =
    problemCount > 5
      ? ` ${String(problemCount)} fields need attention, showing the first 5.`
      : "";

  return buildErrorResult("invalid_input", {
    what: `Some booking details are missing or invalid.${countNote}`,
    why: "Every booking needs a valid service, YYYY-MM-DD date, HH:MM time, name, and email.",
    fix: "Correct each field listed in problems.",
    next: `Call ${bookName} again with the corrected fields.`,
    problems,
  });
}

function buildServiceNotFoundError(
  action: "check" | "book",
  services: readonly BookingService[],
  checkName: string,
): ActionError {
  const ids = availableServiceIds(services);
  const fix =
    ids.length > 0
      ? `${action === "check" ? "Choose" : "Use"} one of the available services: ${ids}.`
      : "No services are available to book right now.";

  if (action === "check") {
    return buildErrorResult("not_found", {
      what: "That service does not exist on this form.",
      why: "No service matches the ID you sent.",
      fix,
      next:
        ids.length > 0
          ? `Call ${checkName} with one of the listed service IDs.`
          : "Tell the person that no service is available right now.",
    });
  }

  return buildErrorResult("not_found", {
    what: "That service does not exist on this form.",
    why: "No service matches the ID you sent.",
    fix,
    next:
      ids.length > 0
        ? `Call ${checkName} for a listed service first.`
        : "Tell the person that no service is available right now.",
  });
}

function buildServiceUnavailableError(
  service: BookingService,
  services: readonly BookingService[],
  checkName: string,
): ActionError {
  const ids = availableServiceIds(services);
  const fix =
    ids.length > 0
      ? `Choose one of the available services: ${ids}.`
      : "No services are available to book right now.";
  const next =
    ids.length > 0
      ? `Call ${checkName} with an available service ID.`
      : "Tell the person that no service is available right now.";

  return buildErrorResult("unavailable", {
    what: `${service.label} is not available right now.`,
    why:
      service.unavailableReason ?? "This service cannot be booked right now.",
    fix,
    next,
  });
}

function buildCheckBusyError(checkName: string): ActionError {
  return buildErrorResult("busy", {
    what: "This booking form is already working on a request.",
    why: "Only one request can run at a time on this form.",
    fix: "Keep the same inputs and wait a moment.",
    next: `Wait a moment, then call ${checkName} again.`,
  });
}

function buildBookBusyError(checkName: string): ActionError {
  return buildErrorResult("busy", {
    what: "This booking form is already working on a request.",
    why: "Only one request can run at a time on this form.",
    fix: "Wait for the current request to finish.",
    next: `Wait a moment, then call ${checkName} before trying again.`,
  });
}

function buildCheckHandlerFailedError(
  checkName: string,
  message?: string,
): ActionError {
  return buildErrorResult("handler_failed", {
    what: message ?? "Could not load free times right now.",
    why: "The page could not finish looking up free times.",
    fix: "Try the same date again or pick another date.",
    next: `Call ${checkName} again in a moment.`,
  });
}

function buildBookHandlerFailedError(
  checkName: string,
  date: string,
  message?: string,
): ActionError {
  return buildErrorResult("handler_failed", {
    what: message ?? "Could not save your booking right now.",
    why: "The page could not finish saving the appointment.",
    fix: "Check free times again and retry the booking.",
    next: `Call ${checkName} for ${date} to confirm the time is still free, then retry.`,
  });
}

function buildBookNotFoundError(
  services: readonly BookingService[],
  checkName: string,
  message?: string,
): ActionError {
  const ids = availableServiceIds(services);

  return buildErrorResult("not_found", {
    what: message ?? "That service does not exist on this form.",
    why: "No service matches the ID you sent.",
    fix:
      ids.length > 0
        ? `Use one of the available service IDs: ${ids}.`
        : "No services are available to book right now.",
    next:
      ids.length > 0
        ? `Call ${checkName} for a listed service first.`
        : "Tell the person that no service is available right now.",
  });
}

function buildBookUnavailableError(
  serviceLabel: string,
  services: readonly BookingService[],
  checkName: string,
  message?: string,
): ActionError {
  const ids = availableServiceIds(services);

  return buildErrorResult("unavailable", {
    what: message ?? `${serviceLabel} is not available right now.`,
    why: "This service cannot be booked right now.",
    fix:
      ids.length > 0
        ? `Choose one of the available services: ${ids}.`
        : "No services are available to book right now.",
    next:
      ids.length > 0
        ? `Call ${checkName} with an available service ID.`
        : "Tell the person that no service is available right now.",
  });
}

function buildSlotTakenError(
  checkName: string,
  bookName: string,
  serviceLabel: string,
  date: string,
  time: string,
  entries: readonly FreeTimeEntry[],
  nextDate: string,
  message?: string,
): ActionError {
  return buildErrorResult("slot_taken", {
    what: message ?? `${time} on ${date} is no longer free.`,
    why: `That time is already taken or not offered for ${serviceLabel}.`,
    fix: formatNextFreeTimesFix(date, entries, nextDate),
    next: `Call ${bookName} with one of those free times, or call ${checkName} for another date.`,
  });
}

function buildAlreadyDoneError(reference: string): ActionError {
  return buildErrorResult("already_done", {
    what: `This appointment is already booked (Reference: ${reference}).`,
    why: "Repeating the same booking would create a duplicate appointment.",
    fix: `Keep reference ${reference}, or change the date or time if you want a second appointment.`,
    next: `Share booking reference ${reference} with the person.`,
  });
}

function inspectService(
  rawInput: unknown,
  services: readonly BookingService[],
):
  | { readonly kind: "ok" }
  | { readonly kind: "missing" }
  | { readonly kind: "not_found" }
  | { readonly kind: "unavailable"; readonly service: BookingService } {
  if (
    typeof rawInput !== "object" ||
    rawInput === null ||
    Array.isArray(rawInput)
  ) {
    return { kind: "missing" };
  }
  const serviceId = readStringProperty(rawInput, "service");
  if (serviceId === undefined || serviceId.length === 0) {
    return { kind: "missing" };
  }
  const service = services.find((item) => item.id === serviceId);
  if (service === undefined) {
    return { kind: "not_found" };
  }
  if (!isServiceAvailable(service)) {
    return { kind: "unavailable", service };
  }
  return { kind: "ok" };
}

function prepareInput(
  action: "check" | "book",
  fields: readonly FieldDefinition[],
  rawInput: unknown,
  services: readonly BookingService[],
  checkName: string,
  bookName: string,
): PreparedInput {
  const serviceCheck = inspectService(rawInput, services);

  if (serviceCheck.kind === "not_found") {
    return {
      ok: false,
      error: buildServiceNotFoundError(action, services, checkName),
    };
  }

  if (serviceCheck.kind === "unavailable") {
    return {
      ok: false,
      error: buildServiceUnavailableError(
        serviceCheck.service,
        services,
        checkName,
      ),
    };
  }

  const validation = validateInput(fields, rawInput);

  if (!validation.ok) {
    const problems = validation.error.problems ?? [];
    const countPrefix = /^(\d+) fields need attention/.exec(
      validation.error.what,
    );
    const totalText = countPrefix?.[1];
    const problemCount =
      totalText !== undefined ? Number(totalText) : problems.length;

    return {
      ok: false,
      error: buildInvalidInputError(
        action,
        checkName,
        bookName,
        problems,
        problemCount,
      ),
    };
  }

  return { ok: true, values: validation.values };
}

function createDeferred(): {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
} {
  let resolveFn: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    resolveFn = resolve;
  });

  return {
    promise,
    resolve: () => {
      resolveFn?.();
    },
  };
}

function readBookingValue(
  values: Readonly<Record<string, string | boolean>>,
  key: string,
): string | undefined {
  const value = values[key];
  return typeof value === "string" ? value : undefined;
}

export const BookingForm = React.forwardRef<HTMLFormElement, BookingFormProps>(
  function BookingForm(
    {
      services,
      getSlots,
      onBook,
      label = "Book an appointment",
      defaultService,
      defaultDate,
      actionNames,
      disabled = false,
      className,
      onResult,
    },
    ref,
  ) {
    const checkName = actionNames?.checkAvailability ?? CHECK_NAME;
    const bookName = actionNames?.book ?? BOOK_NAME;

    const availableServices = React.useMemo(
      () => services.filter(isServiceAvailable),
      [services],
    );
    const serviceChoices = React.useMemo(
      () => buildServiceChoices(services),
      [services],
    );
    const availableChoices = React.useMemo(
      () => serviceChoices.filter((choice) => choice.available),
      [serviceChoices],
    );
    const unavailableChoices = React.useMemo(
      () => serviceChoices.filter((choice) => !choice.available),
      [serviceChoices],
    );
    const serviceBase = React.useMemo<Omit<FieldDefinition, "description">>(
      () => ({
        name: "service",
        kind: "choice",
        label: "Service",
        required: true,
        choices: serviceChoices,
      }),
      [serviceChoices],
    );
    const checkFields = React.useMemo<readonly FieldDefinition[]>(
      () => [
        { ...serviceBase, description: "Service ID to check." },
        {
          ...DATE_FIELD_BASE,
          description: "Date to check as YYYY-MM-DD in the site's local time.",
        },
      ],
      [serviceBase],
    );
    const bookFields = React.useMemo<readonly FieldDefinition[]>(
      () => [
        { ...serviceBase, description: "Service ID to book." },
        {
          ...DATE_FIELD_BASE,
          description: "Appointment date as YYYY-MM-DD in local time.",
        },
        {
          ...TIME_FIELD_BASE,
          description: "Free 24-hour start time as HH:MM, such as 14:00.",
        },
        {
          ...NAME_FIELD_BASE,
          description: "Full name of the person attending.",
        },
        {
          ...EMAIL_FIELD_BASE,
          description: "Email address for the booking confirmation.",
        },
      ],
      [serviceBase],
    );

    const [service, setService] = React.useState(() => {
      if (
        defaultService !== undefined &&
        services.some(
          (item) => item.id === defaultService && isServiceAvailable(item),
        )
      ) {
        return defaultService;
      }
      return services.find(isServiceAvailable)?.id ?? "";
    });
    const [date, setDate] = React.useState(defaultDate ?? "");
    const [name, setName] = React.useState("");
    const [email, setEmail] = React.useState("");
    const [selectedTime, setSelectedTime] = React.useState("");
    const [freeTimes, setFreeTimes] = React.useState<readonly string[]>([]);
    const [slotsChecked, setSlotsChecked] = React.useState(false);
    const [checkState, setCheckState] =
      React.useState<ActionVisualState>("idle");
    const [bookingState, setBookingState] =
      React.useState<ActionVisualState>("idle");
    const [personCheckLoading, setPersonCheckLoading] = React.useState(false);
    const [personBookLoading, setPersonBookLoading] = React.useState(false);
    const [fieldErrors, setFieldErrors] = React.useState<
      Readonly<Record<string, string>>
    >({});
    const [statusText, setStatusText] = React.useState("");
    const [statusDetail, setStatusDetail] = React.useState("");
    const [statusProblems, setStatusProblems] = React.useState<
      readonly FieldProblem[]
    >([]);
    const [statusTone, setStatusTone] = React.useState<StatusTone>("neutral");
    const [statusSource, setStatusSource] = React.useState<
      "check" | "book" | "none"
    >("none");
    const [focusRequest, setFocusRequest] = React.useState<FocusRequest | null>(
      null,
    );

    const serviceRef = React.useRef<HTMLSelectElement>(null);
    const dateRef = React.useRef<HTMLInputElement>(null);
    const nameRef = React.useRef<HTMLInputElement>(null);
    const emailRef = React.useRef<HTMLInputElement>(null);
    const slotsRef = React.useRef<HTMLFieldSetElement>(null);
    const statusRef = React.useRef<HTMLDivElement>(null);
    const activeRequestRef = React.useRef<ActiveRequest | null>(null);
    const nextRequestIdRef = React.useRef(1);
    const personActionSeqRef = React.useRef(0);
    const agentStartSeqRef = React.useRef(0);
    const personCheckRunIdRef = React.useRef(0);
    const completedBookingRef = React.useRef<CompletedBooking | null>(null);
    const onResultRef = React.useRef(onResult);
    const formStateRef = React.useRef({ service: "", date: "" });
    const latestBookingInputRef = React.useRef<
      Readonly<Record<string, string>>
    >({
      service: "",
      date: "",
      time: "",
      name: "",
      email: "",
    });
    const runHumanCheckRef = React.useRef<
      (
        serviceId: string,
        dateValue: string,
        moveFocus: boolean,
      ) => Promise<void>
    >(async () => undefined);

    const firstAvailableId = availableServices[0]?.id ?? "";
    const effectiveServiceId = availableServices.some(
      (item) => item.id === service,
    )
      ? service
      : firstAvailableId;
    const noServicesAvailable = availableServices.length === 0;
    const canUse = !disabled && !noServicesAvailable;

    React.useEffect(() => {
      onResultRef.current = onResult;
    }, [onResult]);

    React.useEffect(() => {
      if (service !== effectiveServiceId) {
        setService(effectiveServiceId);
      }
    }, [service, effectiveServiceId]);

    React.useEffect(() => {
      formStateRef.current = { service: effectiveServiceId, date };
    }, [effectiveServiceId, date]);

    React.useEffect(() => {
      latestBookingInputRef.current = {
        service: effectiveServiceId,
        date,
        time: selectedTime,
        name,
        email,
      };
    }, [effectiveServiceId, date, name, email, selectedTime]);

    const requestFocus = React.useCallback(
      (target: "status" | "field", field?: string) => {
        setFocusRequest({ target, field });
      },
      [],
    );

    React.useEffect(() => {
      if (focusRequest === null) {
        return;
      }

      if (focusRequest.target === "status") {
        statusRef.current?.focus();
        setFocusRequest(null);
        return;
      }

      const field = focusRequest.field;

      if (field === "service") {
        serviceRef.current?.focus();
      } else if (field === "date") {
        dateRef.current?.focus();
      } else if (field === "name") {
        nameRef.current?.focus();
      } else if (field === "email") {
        emailRef.current?.focus();
      } else if (field === "time") {
        const firstRadio = slotsRef.current?.querySelector<HTMLInputElement>(
          'input[type="radio"]:not([disabled])',
        );
        if (firstRadio !== undefined && firstRadio !== null) {
          firstRadio.focus();
        } else {
          statusRef.current?.focus();
        }
      } else {
        statusRef.current?.focus();
      }

      setFocusRequest(null);
    }, [focusRequest]);

    const finishRequest = React.useCallback((request: ActiveRequest) => {
      if (activeRequestRef.current === request) {
        activeRequestRef.current = null;
      }
      request.finish();
    }, []);

    const beginRequest = React.useCallback(
      (caller: "person" | "agent", phase: "check" | "book"): ActiveRequest => {
        const deferred = createDeferred();
        const request: ActiveRequest = {
          id: nextRequestIdRef.current,
          caller,
          phase,
          done: deferred.promise,
          finish: deferred.resolve,
          superseded: false,
          onBookStarted: false,
        };
        nextRequestIdRef.current += 1;
        activeRequestRef.current = request;
        return request;
      },
      [],
    );

    const handleResult = React.useCallback(
      (
        kind: "check" | "book",
        result: ActionResult,
        caller: "person" | "agent",
        moveFocus: boolean,
      ) => {
        onResultRef.current?.(result);

        if (
          caller === "agent" &&
          personActionSeqRef.current > agentStartSeqRef.current
        ) {
          return;
        }

        if (kind === "check") {
          if (result.ok) {
            const serviceId = readStringProperty(result.data, "service");
            const resultDate = readStringProperty(result.data, "date");

            if (
              serviceId !== formStateRef.current.service ||
              resultDate !== formStateRef.current.date
            ) {
              return;
            }

            const times = readStringArray(result.data.freeTimes);
            setFreeTimes(times);
            setSlotsChecked(true);
            setCheckState("success");
            setSelectedTime((current) =>
              times.includes(current) ? current : "",
            );
            setFieldErrors((current) => {
              const next = { ...current };
              delete next.service;
              delete next.date;
              delete next.time;
              return next;
            });
            setStatusSource("check");
            setStatusTone("neutral");
            setStatusProblems([]);
            setStatusDetail("");

            if (times.length === 0) {
              setStatusText(
                `No free times on ${resultDate ?? "that date"}. Try another date.`,
              );
              if (caller === "person" && moveFocus) {
                requestFocus("status");
              }
              return;
            }

            setStatusText(
              `${String(times.length)} free ${times.length === 1 ? "time" : "times"} found on ${resultDate ?? "that date"}.`,
            );
            if (caller === "person" && moveFocus) {
              requestFocus("field", "time");
            }
            return;
          }

          setCheckState("error");
          setFreeTimes([]);
          setSlotsChecked(false);
          setSelectedTime("");
          setStatusSource("check");
          setStatusTone("error");
          setStatusText(result.what);
          setStatusProblems(result.problems ?? []);
          setStatusDetail(result.problems === undefined ? result.fix : "");
          setFieldErrors(
            result.problems !== undefined
              ? Object.fromEntries(
                  result.problems.map((problem) => [
                    problem.field,
                    humanProblemText(problem),
                  ]),
                )
              : {},
          );

          if (caller === "person" && moveFocus) {
            const firstProblem = result.problems?.[0]?.field;
            if (firstProblem !== undefined) {
              requestFocus("field", firstProblem);
            } else {
              requestFocus("status");
            }
          }
          return;
        }

        if (result.ok) {
          const serviceLabel =
            readStringProperty(result.data, "serviceLabel") ?? "the service";
          const resultDate = readStringProperty(result.data, "date") ?? date;
          const time = readStringProperty(result.data, "time") ?? selectedTime;
          const reference =
            readStringProperty(result.data, "reference") ?? "unknown";

          setBookingState("success");
          setFieldErrors({});
          setStatusSource("book");
          setStatusTone("success");
          setStatusText(
            `Appointment booked: ${serviceLabel} on ${resultDate} at ${time}. Reference: ${reference}.`,
          );
          setStatusDetail("");
          setStatusProblems([]);

          if (caller === "person" && moveFocus) {
            requestFocus("status");
          }
          return;
        }

        if (result.code === "already_done") {
          setBookingState("success");
          setStatusSource("book");
          setStatusTone("success");
          setStatusText(result.what);
          setStatusDetail("");
          setStatusProblems([]);
          if (caller === "person" && moveFocus) {
            requestFocus("status");
          }
          return;
        }

        setBookingState("error");
        setStatusSource("book");
        setStatusTone("error");
        setStatusText(result.what);
        setStatusProblems(result.problems ?? []);
        setStatusDetail(result.problems === undefined ? result.fix : "");
        setFieldErrors(
          result.problems !== undefined
            ? Object.fromEntries(
                result.problems.map((problem) => [
                  problem.field,
                  humanProblemText(problem),
                ]),
              )
            : {},
        );

        if (caller === "person" && moveFocus) {
          const firstProblem = result.problems?.[0]?.field;
          if (firstProblem !== undefined) {
            requestFocus("field", firstProblem);
          } else {
            requestFocus("status");
          }
        }
      },
      [date, requestFocus, selectedTime],
    );

    const runCheck = React.useCallback(
      async (
        rawValues: Readonly<Record<string, string | boolean>>,
        caller: "person" | "agent",
      ): Promise<ActionResult> => {
        if (caller === "agent" && activeRequestRef.current !== null) {
          return buildCheckBusyError(checkName);
        }

        if (caller === "agent") {
          agentStartSeqRef.current = personActionSeqRef.current;
        }

        if (caller === "person") {
          const active = activeRequestRef.current;

          if (active?.caller === "person") {
            if (active.phase === "book") {
              return buildCheckBusyError(checkName);
            }
            active.superseded = true;
          } else if (active?.caller === "agent") {
            if (active.phase === "book") {
              await active.done;
            } else {
              active.superseded = true;
            }
          }
        }

        setCheckState("loading");
        setStatusSource("check");
        setStatusTone("neutral");
        setStatusText(
          caller === "person" ? "Checking free times..." : "Working...",
        );
        setStatusDetail("");
        setStatusProblems([]);

        const prepared = prepareInput(
          "check",
          checkFields,
          rawValues,
          services,
          checkName,
          bookName,
        );

        if (!prepared.ok) {
          return prepared.error;
        }

        const serviceId = readBookingValue(prepared.values, "service");
        const dateValue = readBookingValue(prepared.values, "date");

        if (serviceId === undefined || dateValue === undefined) {
          return buildCheckHandlerFailedError(checkName);
        }

        const request = beginRequest(caller, "check");

        try {
          let rawSlots: unknown;

          try {
            rawSlots = await getSlots(dateValue, serviceId);
          } catch {
            return buildCheckHandlerFailedError(checkName);
          }

          if (request.superseded) {
            return buildCheckBusyError(checkName);
          }

          let times: readonly string[];

          try {
            times = normalizeFreeTimes(rawSlots);
          } catch {
            return buildCheckHandlerFailedError(checkName);
          }

          const serviceLabel =
            services.find((item) => item.id === serviceId)?.label ?? serviceId;
          const summary =
            times.length === 0
              ? `No free times for ${serviceLabel} on ${dateValue}.`
              : `Found ${String(times.length)} free times for ${serviceLabel} on ${dateValue}: ${times.join(", ")}.`;

          return buildSuccessResult(summary, {
            service: serviceId,
            serviceLabel,
            date: dateValue,
            freeTimes: times,
          });
        } finally {
          finishRequest(request);
        }
      },
      [
        beginRequest,
        bookName,
        checkFields,
        checkName,
        finishRequest,
        getSlots,
        services,
      ],
    );

    const runBook = React.useCallback(
      async (
        rawValues: Readonly<Record<string, string | boolean>>,
        caller: "person" | "agent",
      ): Promise<ActionResult> => {
        if (caller === "agent" && activeRequestRef.current !== null) {
          return buildBookBusyError(checkName);
        }

        if (caller === "agent") {
          agentStartSeqRef.current = personActionSeqRef.current;
        }

        if (caller === "person") {
          const active = activeRequestRef.current;

          if (active?.caller === "person") {
            return buildBookBusyError(checkName);
          }

          if (active?.caller === "agent") {
            // SPEC.md 2.6 and D32: a person's submit may replace a stale slot
            // lookup, but an onBook call that already started must finish first.
            if (active.phase === "book" && active.onBookStarted) {
              await active.done;
            } else {
              active.superseded = true;
            }
          }
        }

        setBookingState("loading");
        setStatusSource("book");
        setStatusTone("neutral");
        setStatusText(
          caller === "person" ? "Booking appointment..." : "Working...",
        );
        setStatusDetail("");
        setStatusProblems([]);

        const values =
          caller === "person" ? latestBookingInputRef.current : rawValues;

        const prepared = prepareInput(
          "book",
          bookFields,
          values,
          services,
          checkName,
          bookName,
        );

        if (!prepared.ok) {
          return prepared.error;
        }

        const serviceId = readBookingValue(prepared.values, "service");
        const dateValue = readBookingValue(prepared.values, "date");
        const time = readBookingValue(prepared.values, "time");
        const name = readBookingValue(prepared.values, "name");
        const email = readBookingValue(prepared.values, "email");

        if (
          serviceId === undefined ||
          dateValue === undefined ||
          time === undefined ||
          name === undefined ||
          email === undefined
        ) {
          return buildBookHandlerFailedError(checkName, date);
        }

        const completed = completedBookingRef.current;

        if (
          completed !== null &&
          completed.service === serviceId &&
          completed.date === dateValue &&
          completed.time === time &&
          completed.name === name &&
          completed.email === email
        ) {
          return buildAlreadyDoneError(completed.reference);
        }

        const request = beginRequest(caller, "book");

        try {
          let sameDayTimes: readonly string[];

          try {
            sameDayTimes = normalizeFreeTimes(
              await getSlots(dateValue, serviceId),
            );
          } catch {
            return buildBookHandlerFailedError(checkName, dateValue);
          }

          if (request.superseded) {
            return buildBookBusyError(checkName);
          }

          const nextDate = addOneDay(dateValue);
          const serviceLabel =
            services.find((item) => item.id === serviceId)?.label ?? serviceId;

          if (!sameDayTimes.includes(time)) {
            let nextDayTimes: readonly string[] = [];
            try {
              nextDayTimes = normalizeFreeTimes(
                await getSlots(nextDate, serviceId),
              );
            } catch {
              nextDayTimes = [];
            }

            return buildSlotTakenError(
              checkName,
              bookName,
              serviceLabel,
              dateValue,
              time,
              collectNextFreeEntries(
                dateValue,
                time,
                sameDayTimes,
                nextDate,
                nextDayTimes,
              ),
              nextDate,
            );
          }

          let bookingResult: unknown;

          request.onBookStarted = true;

          try {
            bookingResult = await onBook({
              service: serviceId,
              date: dateValue,
              time,
              name,
              email,
            });
          } catch {
            return buildBookHandlerFailedError(checkName, dateValue);
          }

          if (isHandlerFailure(bookingResult)) {
            if (bookingResult.code === "slot_taken") {
              let today: readonly string[] = [];
              let tomorrow: readonly string[] = [];

              try {
                today = normalizeFreeTimes(
                  await getSlots(dateValue, serviceId),
                );
              } catch {
                today = [];
              }

              try {
                tomorrow = normalizeFreeTimes(
                  await getSlots(nextDate, serviceId),
                );
              } catch {
                tomorrow = [];
              }

              return buildSlotTakenError(
                checkName,
                bookName,
                serviceLabel,
                dateValue,
                time,
                collectNextFreeEntries(
                  dateValue,
                  time,
                  today,
                  nextDate,
                  tomorrow,
                ),
                nextDate,
                bookingResult.message,
              );
            }

            if (bookingResult.code === "not_found") {
              return buildBookNotFoundError(
                services,
                checkName,
                bookingResult.message,
              );
            }

            if (bookingResult.code === "unavailable") {
              return buildBookUnavailableError(
                serviceLabel,
                services,
                checkName,
                bookingResult.message,
              );
            }

            return buildBookHandlerFailedError(
              checkName,
              dateValue,
              bookingResult.message,
            );
          }

          const reference = readStringProperty(
            bookingResult,
            "reference",
          )?.trim();

          if (reference === undefined || reference.length === 0) {
            return buildBookHandlerFailedError(checkName, dateValue);
          }

          completedBookingRef.current = {
            service: serviceId,
            date: dateValue,
            time,
            name,
            email,
            reference,
          };

          return buildSuccessResult(
            `Booked ${serviceLabel} on ${dateValue} at ${time} for ${name}. Reference: ${reference}.`,
            {
              reference,
              service: serviceId,
              serviceLabel,
              date: dateValue,
              time,
              name,
              email,
            },
          );
        } finally {
          finishRequest(request);
        }
      },
      [
        beginRequest,
        bookFields,
        bookName,
        checkName,
        date,
        finishRequest,
        getSlots,
        onBook,
        services,
      ],
    );

    const preValidateCheck = React.useCallback(
      (rawInput: unknown): ActionError | null => {
        if (activeRequestRef.current !== null) {
          return buildCheckBusyError(checkName);
        }
        const prepared = prepareInput(
          "check",
          checkFields,
          rawInput,
          services,
          checkName,
          bookName,
        );
        return prepared.ok ? null : prepared.error;
      },
      [bookName, checkFields, checkName, services],
    );

    const preValidateBook = React.useCallback(
      (rawInput: unknown): ActionError | null => {
        if (activeRequestRef.current !== null) {
          return buildBookBusyError(checkName);
        }
        const prepared = prepareInput(
          "book",
          bookFields,
          rawInput,
          services,
          checkName,
          bookName,
        );
        return prepared.ok ? null : prepared.error;
      },
      [bookFields, bookName, checkName, services],
    );

    useAgentAction({
      name: checkName,
      description: `Checks free appointment times on a date for ${label}. Changes nothing.`,
      risk: "read",
      fields: checkFields,
      available: !noServicesAvailable,
      disabled,
      handlerName: "getSlots",
      preValidate: preValidateCheck,
      handler: async (values, caller) => runCheck(values, caller),
      onResult: (result) => handleResult("check", result, "agent", false),
    });

    useAgentAction({
      name: bookName,
      description: `Books an appointment for ${label} on a chosen date and free time. Creates a booking for the named person.`,
      risk: "change",
      fields: bookFields,
      available: !noServicesAvailable,
      disabled,
      handlerName: "onBook",
      preValidate: preValidateBook,
      handler: async (values, caller) => runBook(values, caller),
      onResult: (result) => handleResult("book", result, "agent", false),
    });

    const handleServiceChange = (
      event: React.ChangeEvent<HTMLSelectElement>,
    ) => {
      setService(event.target.value);
      setSelectedTime("");
      setFreeTimes([]);
      setSlotsChecked(false);
      setCheckState("idle");
      setBookingState("idle");
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.service;
        delete next.time;
        return next;
      });
      if (statusSource === "book" || statusSource === "check") {
        setStatusText("");
        setStatusDetail("");
        setStatusProblems([]);
        setStatusTone("neutral");
        setStatusSource("none");
      }
    };

    const handleDateChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      setDate(event.target.value);
      setSelectedTime("");
      setFreeTimes([]);
      setSlotsChecked(false);
      setCheckState("idle");
      setBookingState("idle");
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.date;
        delete next.time;
        return next;
      });
      if (statusSource === "book" || statusSource === "check") {
        setStatusText("");
        setStatusDetail("");
        setStatusProblems([]);
        setStatusTone("neutral");
        setStatusSource("none");
      }
    };

    const handleTimeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      setSelectedTime(event.target.value);
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.time;
        return next;
      });
      if (statusSource === "book") {
        setStatusText("");
        setStatusDetail("");
        setStatusProblems([]);
        setStatusTone("neutral");
        setStatusSource("none");
      }
    };

    const handleNameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      setName(event.target.value);
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.name;
        return next;
      });
      if (statusSource === "book") {
        setStatusText("");
        setStatusDetail("");
        setStatusProblems([]);
        setStatusTone("neutral");
        setStatusSource("none");
      }
    };

    const handleEmailChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      setEmail(event.target.value);
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.email;
        return next;
      });
      if (statusSource === "book") {
        setStatusText("");
        setStatusDetail("");
        setStatusProblems([]);
        setStatusTone("neutral");
        setStatusSource("none");
      }
    };

    const runHumanCheck = React.useCallback(
      async (serviceId: string, dateValue: string, moveFocus: boolean) => {
        personActionSeqRef.current += 1;
        personCheckRunIdRef.current += 1;
        const runId = personCheckRunIdRef.current;
        setPersonCheckLoading(true);

        try {
          const result = await runCheck(
            { service: serviceId, date: dateValue },
            "person",
          );

          if (runId !== personCheckRunIdRef.current) {
            onResultRef.current?.(result);
            return;
          }

          handleResult("check", result, "person", moveFocus);
        } finally {
          if (runId === personCheckRunIdRef.current) {
            setPersonCheckLoading(false);
          }
        }
      },
      [handleResult, runCheck],
    );

    React.useEffect(() => {
      runHumanCheckRef.current = runHumanCheck;
    }, [runHumanCheck]);

    React.useEffect(() => {
      if (!canUse || effectiveServiceId === "" || !isValidIsoDate(date)) {
        return;
      }
      void runHumanCheckRef.current(effectiveServiceId, date, false);
    }, [canUse, date, effectiveServiceId]);

    const handleCheckClick = async () => {
      personActionSeqRef.current += 1;

      const prepared = prepareInput(
        "check",
        checkFields,
        { service: effectiveServiceId, date },
        services,
        checkName,
        bookName,
      );

      if (!prepared.ok) {
        handleResult("check", prepared.error, "person", true);
        return;
      }

      await runHumanCheck(effectiveServiceId, date, true);
    };

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();

      personActionSeqRef.current += 1;
      setPersonBookLoading(true);

      try {
        const result = await runBook(
          {
            service: effectiveServiceId,
            date,
            time: selectedTime,
            name,
            email,
          },
          "person",
        );
        handleResult("book", result, "person", true);
      } finally {
        setPersonBookLoading(false);
      }
    };

    const unavailableMessage = noServicesAvailable
      ? "No services are available to book right now."
      : "";
    const displayText =
      unavailableMessage.length > 0 ? unavailableMessage : statusText;
    const displayTone: StatusTone =
      unavailableMessage.length > 0 ? "unavailable" : statusTone;
    const displayDetail = unavailableMessage.length > 0 ? "" : statusDetail;
    const displayProblems = unavailableMessage.length > 0 ? [] : statusProblems;
    const checkVisualState: ActionVisualState = disabled
      ? "disabled"
      : noServicesAvailable
        ? "unavailable"
        : checkState;
    const bookVisualState: ActionVisualState = disabled
      ? "disabled"
      : noServicesAvailable
        ? "unavailable"
        : bookingState;
    const slotsGroupName = React.useId();
    const slotsErrorId = React.useId();

    return (
      <form
        ref={ref}
        noValidate
        className={joinClassNames("tf-booking-form", "tf-root", className)}
        {...getFallbackAttributes(bookName, "change", bookVisualState)}
        onSubmit={handleSubmit}
      >
        <h2 className="tf-heading">{label}</h2>

        <fieldset
          className="tf-booking-availability tf-fieldset"
          {...getFallbackAttributes(checkName, "read", checkVisualState)}
          disabled={!canUse || personBookLoading}
        >
          <legend className="tf-legend">Choose service and time</legend>

          <Select
            ref={serviceRef}
            label={serviceBase.label}
            options={availableChoices.map((choice) => ({
              value: choice.value,
              label: choice.label,
            }))}
            value={effectiveServiceId}
            onChange={handleServiceChange}
            disabled={!canUse}
            required
            errorText={fieldErrors.service}
          />

          {unavailableChoices.length > 0 ? (
            <ul className="tf-unavailable-note">
              {unavailableChoices.map((choice) => (
                <li className="tf-unavailable-item" key={choice.value}>
                  {choice.label}:{" "}
                  {choice.unavailableReason ?? "Unavailable right now"}
                </li>
              ))}
            </ul>
          ) : null}

          <Field
            ref={dateRef}
            label={DATE_FIELD_BASE.label}
            helpText={DATE_FIELD_BASE.helpText}
            type="date"
            value={date}
            onChange={handleDateChange}
            disabled={!canUse}
            required
            errorText={fieldErrors.date}
          />

          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              void handleCheckClick();
            }}
            disabled={!canUse || personCheckLoading || personBookLoading}
          >
            {personCheckLoading ? "Checking free times..." : "Check free times"}
          </Button>

          {slotsChecked ? (
            freeTimes.length > 0 ? (
              <fieldset
                ref={slotsRef}
                className="tf-booking-slots tf-fieldset"
                aria-describedby={
                  fieldErrors.time !== undefined ? slotsErrorId : undefined
                }
                aria-invalid={fieldErrors.time !== undefined ? true : undefined}
              >
                <legend className="tf-legend">Available times on {date}</legend>
                {freeTimes.map((time) => {
                  const radioId = `${slotsGroupName}-${time.replace(":", "-")}`;
                  return (
                    <div className="tf-radio-row" key={time}>
                      <input
                        className="tf-radio"
                        type="radio"
                        id={radioId}
                        name={slotsGroupName}
                        value={time}
                        checked={selectedTime === time}
                        onChange={handleTimeChange}
                        disabled={!canUse}
                        required
                      />
                      <label className="tf-radio-label" htmlFor={radioId}>
                        {time}
                      </label>
                    </div>
                  );
                })}
              </fieldset>
            ) : null
          ) : (
            <p className="tf-help">
              Pick a service and date, then check free times.
            </p>
          )}

          {fieldErrors.time !== undefined ? (
            <p className="tf-field-error" id={slotsErrorId}>
              {fieldErrors.time}
            </p>
          ) : null}
        </fieldset>

        <fieldset
          className="tf-booking-customer tf-fieldset"
          disabled={!canUse || personBookLoading}
        >
          <legend className="tf-legend">Your details</legend>

          <Field
            ref={nameRef}
            label={NAME_FIELD_BASE.label}
            type="text"
            autoComplete="name"
            value={name}
            onChange={handleNameChange}
            disabled={!canUse}
            required
            errorText={fieldErrors.name}
          />

          <Field
            ref={emailRef}
            label={EMAIL_FIELD_BASE.label}
            type="email"
            autoComplete="email"
            value={email}
            onChange={handleEmailChange}
            disabled={!canUse}
            required
            errorText={fieldErrors.email}
          />
        </fieldset>

        <Button
          type="submit"
          variant="primary"
          disabled={!canUse || personBookLoading || personCheckLoading}
        >
          {personBookLoading ? "Booking appointment..." : "Book appointment"}
        </Button>

        <StatusMessage ref={statusRef} tabIndex={-1} tone={displayTone}>
          {displayText}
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
      </form>
    );
  },
);
