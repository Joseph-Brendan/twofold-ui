import * as React from "react";
import type { ActionVisualState } from "../core/describe";
import { type HandlerFailure, isHandlerFailure } from "../core/errors";
import { getFallbackAttributes } from "../core/fallback";
import type {
  FieldDefinition,
  JsonObjectSchema,
  JsonSchemaProperty,
} from "../core/fields";
import {
  type ActionError,
  type ActionResult,
  buildErrorResult,
  buildSuccessResult,
  type FieldProblem,
  fromHandlerFailure,
  truncateText,
} from "../core/results";
import {
  type PreparedActionInput,
  useAgentAction,
} from "../core/useAgentAction";
import { Button } from "../ui/Button";
import { joinClassNames } from "../ui/classes";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { StatusMessage, type StatusTone } from "../ui/StatusMessage";

export interface SearchResultItem {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly url: string;
}

export interface SearchFilterOption {
  readonly value: string;
  readonly label: string;
}

export interface SearchFilter {
  readonly id: string;
  readonly label: string;
  readonly options: readonly SearchFilterOption[];
}

export interface SearchData extends Record<string, unknown> {
  readonly query: string;
  readonly totalCount: number;
  readonly results: readonly SearchResultItem[];
}

export interface SearchBoxProps {
  readonly onSearch: (
    query: string,
    filters: Readonly<Record<string, string>>,
  ) =>
    | readonly SearchResultItem[]
    | HandlerFailure
    | Promise<readonly SearchResultItem[] | HandlerFailure>;
  readonly label?: string;
  readonly placeholder?: string;
  readonly buttonLabel?: string;
  readonly filters?: readonly SearchFilter[];
  readonly defaultQuery?: string;
  readonly actionName?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onResult?: (result: ActionResult<SearchData>) => void;
}

interface ActiveSearch {
  readonly caller: "person" | "agent";
  readonly done: Promise<void>;
  readonly finish: () => void;
}

const DEFAULT_ACTION_NAME = "search";
const DEFAULT_LABEL = "Search";
const DEFAULT_BUTTON_LABEL = "Search";
const MAX_RESULTS = 5;
const MAX_TITLE_LENGTH = 80;
const MAX_SUMMARY_LENGTH = 150;
const MAX_URL_LENGTH = 300;
const MAX_ID_LENGTH = 300;
const MAX_QUERY_LENGTH = 1000;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function readResultItems(value: unknown): readonly SearchResultItem[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const items: SearchResultItem[] = [];

  for (const entry of value) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }

    items.push({
      id: readStringProperty(entry, "id") ?? "",
      title: readStringProperty(entry, "title") ?? "",
      summary: readStringProperty(entry, "summary") ?? "",
      url: readStringProperty(entry, "url") ?? "",
    });
  }

  return items;
}

function hasWhitespaceOrControl(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0);

    if (code === undefined) {
      continue;
    }

    if (code <= 0x1f || code === 0x7f) {
      return true;
    }

    if (/\s/.test(character)) {
      return true;
    }
  }

  return false;
}

function isSafeResultUrl(url: string): boolean {
  const trimmed = url.trim();

  if (trimmed.length === 0) {
    return false;
  }

  if (hasWhitespaceOrControl(trimmed)) {
    return false;
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return true;
  }

  if (trimmed.startsWith("//")) {
    return false;
  }

  if (trimmed.startsWith("/")) {
    return true;
  }

  if (
    trimmed.startsWith("./") ||
    trimmed.startsWith("../") ||
    trimmed.startsWith("?") ||
    trimmed.startsWith("#")
  ) {
    return true;
  }

  const colonIndex = trimmed.indexOf(":");
  const separatorIndex = trimmed.search(/[/?#]/);

  if (colonIndex < 0) {
    return true;
  }

  if (separatorIndex < 0) {
    return false;
  }

  return colonIndex > separatorIndex;
}

function buildSearchSchema(filters: readonly SearchFilter[]): JsonObjectSchema {
  const properties: Record<string, JsonSchemaProperty> = {
    query: {
      type: "string",
      description: "Search words to look up.",
    },
  };

  if (filters.length > 0) {
    const filterProperties: Record<string, JsonSchemaProperty> = {};

    for (const filter of filters) {
      filterProperties[filter.id] = {
        type: "string",
        description: filter.label,
        enum: filter.options.map((option) => option.value),
      };
    }

    properties.filters = {
      type: "object",
      description: "Optional filter values to narrow results.",
      properties: filterProperties,
    };
  }

  return {
    type: "object",
    properties,
    required: ["query"],
  };
}

function buildInvalidInputError(
  problems: readonly FieldProblem[],
): ActionError {
  return buildErrorResult("invalid_input", {
    what: "Enter search words and valid filter values.",
    why: "The search query was blank or a filter used an unallowed value.",
    fix: "Send a non-empty query (up to 1000 characters) and only allowed filter values.",
    next: "Call search again with valid inputs.",
    problems,
  });
}

function buildBusyError(): ActionError {
  return buildErrorResult("busy", {
    what: "A search is already running on this box.",
    why: "Only one search can run at a time on this component.",
    fix: "Keep the same query and wait a moment.",
    next: "Wait a moment, then call search again.",
  });
}

function buildUnavailableError(message: string | undefined): ActionError {
  return buildErrorResult("unavailable", {
    what: message ?? "Search is not available right now.",
    why: "The search list cannot be queried right now.",
    fix: "Try again in a moment.",
    next: "Tell the person search is temporarily unavailable.",
  });
}

function buildNotFoundError(message: string | undefined): ActionError {
  return buildErrorResult("not_found", {
    what: message ?? "The selected filter category does not exist.",
    why: "The requested category could not be found.",
    fix: "Run search without filters or choose another filter.",
    next: "Call search again with a different filter.",
  });
}

function buildHandlerFailedError(message: string | undefined): ActionError {
  return buildErrorResult("handler_failed", {
    what: message ?? "Could not finish searching right now.",
    why: "The page failed while looking up results.",
    fix: "Try the search again in a moment.",
    next: "Call search again or tell the person search failed.",
  });
}

function validateSearchInput(
  rawInput: unknown,
  filters: readonly SearchFilter[],
): PreparedActionInput {
  const problems: FieldProblem[] = [];

  if (!isPlainRecord(rawInput)) {
    return {
      ok: false,
      error: buildInvalidInputError([
        {
          field: "input",
          what: "Expected an object of named fields.",
          fix: "Pass an object with query and optional filters.",
        },
      ]),
    };
  }

  const allowedTopLevel = new Set(["query", "filters"]);

  for (const key of Object.keys(rawInput)) {
    if (!allowedTopLevel.has(key)) {
      problems.push({
        field: key,
        what: `Unknown field '${key}'.`,
        fix: "Remove it. Allowed fields: query, filters.",
      });
    }
  }

  const rawQuery = readStringProperty(rawInput, "query");
  const query = rawQuery?.trim() ?? "";

  if (rawQuery === undefined || query.length === 0) {
    problems.push({
      field: "query",
      what: "Search words are required.",
      fix: "Enter at least one word to search.",
    });
  } else if (rawQuery.length > MAX_QUERY_LENGTH) {
    problems.push({
      field: "query",
      what: `Search words are longer than ${String(MAX_QUERY_LENGTH)} characters.`,
      fix: `Shorten the search words to ${String(MAX_QUERY_LENGTH)} characters or fewer.`,
    });
  }

  const rawFilters = readProperty(rawInput, "filters");
  const values: Record<string, string | boolean> = { query };

  if (rawFilters !== undefined && rawFilters !== null) {
    if (!isPlainRecord(rawFilters)) {
      problems.push({
        field: "filters",
        what: "Filters must be a set of named values.",
        fix: "Send filters as an object.",
      });
    } else {
      for (const key of Object.keys(rawFilters)) {
        const filter = filters.find((item) => item.id === key);

        if (filter === undefined) {
          const allowed = filters.map((item) => item.id).join(", ");
          problems.push({
            field: `filters.${key}`,
            what: `Unknown filter '${key}'.`,
            fix:
              allowed.length > 0
                ? `Remove it. Allowed filters: ${allowed}.`
                : "Remove it. This search takes no filters.",
          });
          continue;
        }

        const value = rawFilters[key];

        if (value === undefined || value === "") {
          continue;
        }

        if (typeof value !== "string") {
          problems.push({
            field: `filters.${key}`,
            what: `'${filter.label}' must be text.`,
            fix: `Choose one of: ${filter.options.map((option) => option.value).join(", ")}.`,
          });
          continue;
        }

        const allowedValues = filter.options.map((option) => option.value);

        if (!allowedValues.includes(value)) {
          problems.push({
            field: `filters.${key}`,
            what: `'${value}' is not an allowed choice for '${filter.label}'.`,
            fix: `Choose one of: ${allowedValues.join(", ")}.`,
          });
          continue;
        }

        values[`filter:${key}`] = value;
      }
    }
  }

  if (problems.length > 0) {
    return { ok: false, error: buildInvalidInputError(problems) };
  }

  return { ok: true, values };
}

function filterRecordFromValues(
  values: Readonly<Record<string, string | boolean>>,
  filters: readonly SearchFilter[],
): Readonly<Record<string, string>> {
  const record: Record<string, string> = {};

  for (const filter of filters) {
    const value = values[`filter:${filter.id}`];

    if (typeof value === "string" && value.length > 0) {
      record[filter.id] = value;
    }
  }

  return record;
}

function buildAgentResult(
  query: string,
  items: readonly SearchResultItem[],
): ActionResult {
  const totalCount = items.length;
  const shown = items.slice(0, MAX_RESULTS).map((item) => ({
    id: truncateText(item.id, MAX_ID_LENGTH),
    title: truncateText(item.title, MAX_TITLE_LENGTH),
    summary: truncateText(item.summary, MAX_SUMMARY_LENGTH),
    url: truncateText(item.url, MAX_URL_LENGTH),
  }));

  let summary: string;

  if (totalCount === 0) {
    summary = `No results found for '${query}'.`;
  } else if (totalCount <= MAX_RESULTS) {
    summary = `Found ${String(totalCount)} ${totalCount === 1 ? "result" : "results"} for '${query}'.`;
  } else {
    summary = `Found ${String(totalCount)} results for '${query}' (showing first ${String(MAX_RESULTS)}; ${String(totalCount - MAX_RESULTS)} left out).`;
  }

  return buildSuccessResult(summary, {
    query,
    totalCount,
    results: shown,
  });
}

function buildPersonResult(
  query: string,
  items: readonly SearchResultItem[],
): ActionResult<SearchData> {
  const totalCount = items.length;
  const summary =
    totalCount === 0
      ? `No results found for '${query}'.`
      : `Found ${String(totalCount)} ${totalCount === 1 ? "result" : "results"} for '${query}'.`;

  return {
    ok: true,
    summary: truncateText(summary, 200),
    data: {
      query,
      totalCount,
      results: items,
    },
  };
}

function toSearchResult(
  result: ActionResult,
  fallbackQuery: string,
): ActionResult<SearchData> {
  if (!result.ok) {
    return result;
  }

  const results = readResultItems(readProperty(result.data, "results"));
  const total = readProperty(result.data, "totalCount");

  return {
    ok: true,
    summary: result.summary,
    data: {
      query: readStringProperty(result.data, "query") ?? fallbackQuery,
      totalCount: typeof total === "number" ? total : results.length,
      results,
    },
  };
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

export const SearchBox = React.forwardRef<HTMLElement, SearchBoxProps>(
  function SearchBox(
    {
      onSearch,
      label = DEFAULT_LABEL,
      placeholder,
      buttonLabel = DEFAULT_BUTTON_LABEL,
      filters,
      defaultQuery = "",
      actionName = DEFAULT_ACTION_NAME,
      disabled = false,
      className,
      onResult,
    },
    ref,
  ) {
    const filterList = React.useMemo(() => filters ?? [], [filters]);
    const configuredUnavailable = filterList.some(
      (filter) => filter.options.length === 0,
    );
    const queryField = React.useMemo<FieldDefinition>(
      () => ({
        name: "query",
        kind: "query",
        label,
        description: "Search words to look up.",
        required: true,
      }),
      [label],
    );
    const schema = React.useMemo(
      () => buildSearchSchema(filterList),
      [filterList],
    );
    const description =
      filterList.length > 0
        ? `Searches ${label} by keyword and optional filters. Changes nothing on the page.`
        : `Searches ${label} by keyword. Changes nothing on the page.`;

    const [query, setQuery] = React.useState(defaultQuery);
    const [filterValues, setFilterValues] = React.useState<
      Readonly<Record<string, string>>
    >(() => {
      const initial: Record<string, string> = {};

      for (const filter of filterList) {
        initial[filter.id] = "";
      }

      return initial;
    });
    const [results, setResults] = React.useState<readonly SearchResultItem[]>(
      [],
    );
    const [searchState, setSearchState] =
      React.useState<ActionVisualState>("idle");
    const [personSearching, setPersonSearching] = React.useState(false);
    const [queryError, setQueryError] = React.useState<string | undefined>(
      undefined,
    );
    const [filterErrors, setFilterErrors] = React.useState<
      Readonly<Record<string, string>>
    >({});
    const [statusText, setStatusText] = React.useState("");
    const [statusDetail, setStatusDetail] = React.useState("");
    const [statusProblems, setStatusProblems] = React.useState<
      readonly FieldProblem[]
    >([]);
    const [statusTone, setStatusTone] = React.useState<StatusTone>("neutral");
    const [focusTarget, setFocusTarget] = React.useState<
      "status" | "query" | null
    >(null);

    const queryRef = React.useRef<HTMLInputElement>(null);
    const statusRef = React.useRef<HTMLDivElement>(null);
    const activeSearchRef = React.useRef<ActiveSearch | null>(null);
    const personSearchingRef = React.useRef(false);
    const personActionSeqRef = React.useRef(0);
    const agentStartSeqRef = React.useRef(0);
    const onResultRef = React.useRef(onResult);
    const latestInputRef = React.useRef<{
      readonly query: string;
      readonly filterValues: Readonly<Record<string, string>>;
    }>({ query: defaultQuery, filterValues: {} });

    const effectiveFilterValues = React.useMemo(() => {
      const next: Record<string, string> = {};

      for (const filter of filterList) {
        const current = filterValues[filter.id] ?? "";
        next[filter.id] = filter.options.some(
          (option) => option.value === current,
        )
          ? current
          : "";
      }

      return next;
    }, [filterList, filterValues]);

    React.useEffect(() => {
      onResultRef.current = onResult;
    }, [onResult]);

    React.useEffect(() => {
      latestInputRef.current = {
        query,
        filterValues: effectiveFilterValues,
      };
    }, [query, effectiveFilterValues]);

    React.useEffect(() => {
      if (focusTarget === null) {
        return;
      }

      if (focusTarget === "query") {
        queryRef.current?.focus();
      } else {
        statusRef.current?.focus();
      }

      setFocusTarget(null);
    }, [focusTarget]);

    const requestFocus = React.useCallback((target: "status" | "query") => {
      setFocusTarget(target);
    }, []);

    const beginSearch = React.useCallback(
      (caller: "person" | "agent"): ActiveSearch => {
        const deferred = createDeferred();
        const request: ActiveSearch = {
          caller,
          done: deferred.promise,
          finish: deferred.resolve,
        };
        activeSearchRef.current = request;
        return request;
      },
      [],
    );

    const finishSearch = React.useCallback((request: ActiveSearch) => {
      if (activeSearchRef.current === request) {
        activeSearchRef.current = null;
      }
      request.finish();
    }, []);

    const handleResult = React.useCallback(
      (result: ActionResult, caller: "person" | "agent") => {
        onResultRef.current?.(toSearchResult(result, query));

        if (caller === "agent") {
          if (
            !result.ok &&
            result.code === "busy" &&
            activeSearchRef.current !== null
          ) {
            return;
          }
          if (personActionSeqRef.current > agentStartSeqRef.current) {
            return;
          }
        }

        if (result.ok) {
          const items = readResultItems(readProperty(result.data, "results"));

          setResults(items);
          setSearchState("success");
          setStatusTone("success");
          setStatusText(result.summary);
          setStatusDetail("");
          setStatusProblems([]);
          setQueryError(undefined);
          setFilterErrors({});

          if (caller === "person") {
            requestFocus("status");
          }

          return;
        }

        setResults([]);
        setSearchState(result.code === "unavailable" ? "unavailable" : "error");
        setStatusTone(result.code === "unavailable" ? "unavailable" : "error");
        setStatusText(result.what);
        setStatusDetail(result.fix);
        setStatusProblems(result.problems ?? []);

        const problems = result.problems ?? [];
        const queryProblem = problems.find(
          (problem) => problem.field === "query",
        );
        const nextFilterErrors: Record<string, string> = {};

        for (const problem of problems) {
          if (problem.field.startsWith("filters.")) {
            nextFilterErrors[problem.field.slice("filters.".length)] =
              problem.fix;
          }
        }

        setQueryError(queryProblem?.fix);
        setFilterErrors(nextFilterErrors);

        if (caller === "person") {
          if (queryProblem !== undefined) {
            requestFocus("query");
          } else {
            requestFocus("status");
          }
        }
      },
      [query, requestFocus],
    );

    const invokeSearch = React.useCallback(
      async (
        values: Readonly<Record<string, string | boolean>>,
        caller: "person" | "agent",
      ): Promise<ActionResult> => {
        const queryValue = values.query;

        if (typeof queryValue !== "string") {
          return buildInvalidInputError([
            {
              field: "query",
              what: "Search words are required.",
              fix: "Enter at least one word to search.",
            },
          ]);
        }

        if (activeSearchRef.current !== null) {
          return buildBusyError();
        }

        const request = beginSearch(caller);

        try {
          let raw: unknown;

          try {
            raw = await onSearch(
              queryValue,
              filterRecordFromValues(values, filterList),
            );
          } catch {
            return buildHandlerFailedError(undefined);
          }

          if (isHandlerFailure(raw)) {
            if (raw.code === "unavailable") {
              return buildUnavailableError(raw.message);
            }
            if (raw.code === "not_found") {
              return buildNotFoundError(raw.message);
            }
            if (raw.code === "handler_failed") {
              return buildHandlerFailedError(raw.message);
            }
            return fromHandlerFailure(raw);
          }

          if (!Array.isArray(raw)) {
            return buildHandlerFailedError(undefined);
          }

          const items = readResultItems(raw);

          return caller === "agent"
            ? buildAgentResult(queryValue, items)
            : buildPersonResult(queryValue, items);
        } finally {
          finishSearch(request);
        }
      },
      [beginSearch, finishSearch, filterList, onSearch],
    );

    const preValidate = React.useCallback(
      (_rawInput: unknown): ActionError | null => {
        return activeSearchRef.current !== null ? buildBusyError() : null;
      },
      [],
    );

    const prepareInput = React.useCallback(
      (rawInput: unknown): PreparedActionInput => {
        return validateSearchInput(rawInput, filterList);
      },
      [filterList],
    );

    const handleAgentSearch = React.useCallback(
      async (
        values: Readonly<Record<string, string | boolean>>,
      ): Promise<ActionResult> => {
        if (activeSearchRef.current !== null) {
          return buildBusyError();
        }

        agentStartSeqRef.current = personActionSeqRef.current;
        setSearchState("loading");
        setStatusTone("neutral");
        setStatusText("Searching...");
        setStatusDetail("");
        setStatusProblems([]);
        setQueryError(undefined);
        setFilterErrors({});

        return invokeSearch(values, "agent");
      },
      [invokeSearch],
    );

    useAgentAction({
      name: actionName,
      description,
      risk: "read",
      untrustedContent: true,
      fields: [queryField],
      inputSchemaOverride: schema,
      available: !configuredUnavailable,
      disabled,
      handlerName: "onSearch",
      preValidate,
      prepareInput,
      busyError: () => buildBusyError(),
      handler: async (values) => handleAgentSearch(values),
      onResult: (result) => handleResult(result, "agent"),
    });

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();

      if (disabled || configuredUnavailable || personSearchingRef.current) {
        return;
      }

      personActionSeqRef.current += 1;
      personSearchingRef.current = true;
      setPersonSearching(true);

      try {
        const active = activeSearchRef.current;

        if (active !== null) {
          await active.done;
        }

        const latest = latestInputRef.current;
        const prepared = validateSearchInput(
          {
            query: latest.query,
            filters: latest.filterValues,
          },
          filterList,
        );

        if (!prepared.ok) {
          handleResult(prepared.error, "person");
          return;
        }

        setSearchState("loading");
        setStatusTone("neutral");
        setStatusText("Searching...");
        setStatusDetail("");
        setStatusProblems([]);
        setQueryError(undefined);
        setFilterErrors({});

        const result = await invokeSearch(prepared.values, "person");
        handleResult(result, "person");
      } finally {
        personSearchingRef.current = false;
        setPersonSearching(false);
      }
    };

    const visualState: ActionVisualState = disabled
      ? "disabled"
      : configuredUnavailable
        ? "unavailable"
        : searchState;
    const unavailableMessage = configuredUnavailable
      ? "Search is not available right now."
      : "";
    const displayStatusText =
      unavailableMessage.length > 0 ? unavailableMessage : statusText;
    const displayTone: StatusTone =
      unavailableMessage.length > 0 ? "unavailable" : statusTone;
    const displayDetail = unavailableMessage.length > 0 ? "" : statusDetail;
    const displayProblems = unavailableMessage.length > 0 ? [] : statusProblems;
    const controlsDisabled = disabled || configuredUnavailable;
    const buttonDisabled = controlsDisabled || personSearching;

    return (
      <search
        ref={ref}
        aria-label={label}
        className={joinClassNames("tf-search", "tf-root", className)}
      >
        <form
          noValidate
          className="tf-search-form"
          {...getFallbackAttributes(actionName, "read", visualState)}
          onSubmit={handleSubmit}
        >
          <div className="tf-search-controls">
            <Field
              ref={queryRef}
              label={label}
              type="search"
              value={query}
              placeholder={placeholder}
              disabled={controlsDisabled}
              errorText={queryError}
              onChange={(event) => {
                setQuery(event.target.value);
                setQueryError(undefined);
              }}
            />

            {filterList.length > 0 ? (
              <div className="tf-search-filters">
                {filterList.map((filter) => (
                  <Select
                    key={filter.id}
                    label={filter.label}
                    options={[{ value: "", label: "All" }, ...filter.options]}
                    value={effectiveFilterValues[filter.id] ?? ""}
                    disabled={controlsDisabled}
                    errorText={filterErrors[filter.id]}
                    onChange={(event) => {
                      const next = event.target.value;
                      setFilterValues((current) => ({
                        ...current,
                        [filter.id]: next,
                      }));
                      setFilterErrors((current) => {
                        const updated = { ...current };
                        delete updated[filter.id];
                        return updated;
                      });
                    }}
                  />
                ))}
              </div>
            ) : null}

            <Button type="submit" variant="primary" disabled={buttonDisabled}>
              {personSearching ? "Searching..." : buttonLabel}
            </Button>
          </div>
        </form>

        <StatusMessage ref={statusRef} tabIndex={-1} tone={displayTone}>
          {displayStatusText}
          {displayDetail.length > 0 ? (
            <p className="tf-help">{displayDetail}</p>
          ) : null}
          {displayProblems.length > 0 ? (
            <ul className="tf-error-list">
              {displayProblems.map((problem, index) => (
                <li key={`${problem.field}-${String(index)}`}>
                  {problem.what} {problem.fix}
                </li>
              ))}
            </ul>
          ) : null}
        </StatusMessage>

        {results.length > 0 ? (
          <ul className="tf-search-results">
            {results.map((item, index) => {
              const href = item.url.trim();
              const safe = isSafeResultUrl(item.url);

              return (
                <li
                  className="tf-search-result-item"
                  key={`${item.id}-${String(index)}`}
                >
                  <h3 className="tf-search-result-title">
                    {safe ? (
                      <a className="tf-search-result-link" href={href}>
                        {item.title}
                      </a>
                    ) : (
                      item.title
                    )}
                  </h3>
                  {!safe && item.url.length > 0 ? (
                    <p className="tf-search-result-url">{item.url}</p>
                  ) : null}
                  <p className="tf-search-result-summary">{item.summary}</p>
                </li>
              );
            })}
          </ul>
        ) : null}
      </search>
    );
  },
);
