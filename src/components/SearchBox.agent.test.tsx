import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installFakeModelContext,
  type ParsedToolEnvelope,
  parseToolEnvelope,
  type RegisteredToolSnapshot,
} from "../../test/helpers/fake-model-context";
import type { HandlerFailure } from "../core/errors";
import { clearRegistry, getRegistryActions } from "../core/registry";
import {
  SearchBox,
  type SearchFilter,
  type SearchResultItem,
} from "./SearchBox";

const filters: readonly SearchFilter[] = [
  {
    id: "length",
    label: "Length",
    options: [
      { value: "short", label: "Short" },
      { value: "long", label: "Long" },
    ],
  },
  {
    id: "style",
    label: "Style",
    options: [
      { value: "braids", label: "Braids" },
      { value: "twists", label: "Twists" },
    ],
  },
];

const results: readonly SearchResultItem[] = [
  {
    id: "box-braids",
    title: "Box braids",
    summary: "A neat braided style.",
    url: "#services",
  },
];

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolveFn: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    resolveFn = resolve;
  });
  return { promise, resolve: resolveFn };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getResultData(parsed: ParsedToolEnvelope): Record<string, unknown> {
  const result = parsed.result;

  if (!isPlainRecord(result)) {
    throw new Error("Expected a result object.");
  }

  const data = result.data;

  if (!isPlainRecord(data)) {
    throw new Error("Expected a data object.");
  }

  return data;
}

function getResultItems(
  parsed: ParsedToolEnvelope,
): readonly Record<string, unknown>[] {
  const data = getResultData(parsed);
  const items = data.results;

  if (!Array.isArray(items)) {
    throw new Error("Expected a results array.");
  }

  return items.filter(isPlainRecord);
}

function getResultSummary(parsed: ParsedToolEnvelope): string {
  const result = parsed.result;

  if (!isPlainRecord(result) || typeof result.summary !== "string") {
    throw new Error("Expected a result summary.");
  }

  return result.summary;
}

async function getSearchTool(
  modelContext: ReturnType<typeof installFakeModelContext>["modelContext"],
): Promise<RegisteredToolSnapshot> {
  await waitFor(async () => {
    expect(await modelContext.getTools()).toHaveLength(1);
  });

  const tools = await modelContext.getTools();
  const tool = tools[0];

  if (tool === undefined) {
    throw new Error("The search tool is not registered.");
  }

  return tool;
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.4 SearchBox agent action", () => {
  it("S6.4 registers search as read-only and marks its output as untrusted", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <SearchBox
        label="Hairstyles"
        filters={filters}
        onSearch={() => results}
      />,
    );

    const tool = await getSearchTool(modelContext);

    expect(tool).toMatchObject({
      name: "search",
      description:
        "Searches Hairstyles by keyword and optional filters. Changes nothing on the page.",
      annotations: {
        readOnlyHint: true,
        untrustedContentHint: true,
      },
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search words to look up.",
          },
          filters: {
            type: "object",
            description: "Optional filter values to narrow results.",
            properties: {
              length: {
                type: "string",
                description: "Length",
                enum: ["short", "long"],
              },
              style: {
                type: "string",
                description: "Style",
                enum: ["braids", "twists"],
              },
            },
          },
        },
        required: ["query"],
      },
    });
  });

  it("S6.4 returns at most five results, only the four fields and a count summary", async () => {
    const { modelContext } = installFakeModelContext();
    const many = Array.from({ length: 7 }, (_, index) => ({
      id: `result-${String(index)}`,
      title: `Result ${String(index)}`,
      summary: `Summary ${String(index)}`,
      url: "#services",
      secretExtra: "do not send",
    }));
    const onSearch = vi.fn(() => many);

    render(<SearchBox label="Hairstyles" onSearch={onSearch} />);

    const tool = await getSearchTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "braids" }),
    );
    const items = getResultItems(parsed);

    expect(parsed.isError).toBe(false);
    expect(getResultSummary(parsed)).toBe(
      "Found 7 results for 'braids' (showing first 5; 2 left out).",
    );
    expect(getResultData(parsed).totalCount).toBe(7);
    expect(items).toHaveLength(5);
    expect(Object.keys(items[0] ?? {}).sort()).toEqual([
      "id",
      "summary",
      "title",
      "url",
    ]);
    expect(JSON.stringify(parsed.result)).not.toContain("secretExtra");
    expect(JSON.stringify(parsed.result).length).toBeLessThanOrEqual(1400);
    expect(onSearch).toHaveBeenCalledWith("braids", {});
  });

  it("S6.4 cuts long title, summary, id and url fields", async () => {
    const { modelContext } = installFakeModelContext();
    const long = [
      {
        id: "i".repeat(400),
        title: "t".repeat(100),
        summary: "s".repeat(200),
        url: `/${"u".repeat(400)}`,
      },
    ];

    render(<SearchBox label="Hairstyles" onSearch={() => long} />);

    const tool = await getSearchTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "long" }),
    );
    const item = getResultItems(parsed)[0];

    expect(item).toBeDefined();
    if (item === undefined) {
      return;
    }

    expect(String(item.title).length).toBeLessThanOrEqual(80);
    expect(String(item.title).endsWith("...")).toBe(true);
    expect(String(item.summary).length).toBeLessThanOrEqual(150);
    expect(String(item.summary).endsWith("...")).toBe(true);
    expect(String(item.id).length).toBeLessThanOrEqual(300);
    expect(String(item.id).endsWith("...")).toBe(true);
    expect(String(item.url).length).toBeLessThanOrEqual(300);
    expect(String(item.url).endsWith("...")).toBe(true);
  });

  it("S5.4 drops trailing results and states how many were left out", async () => {
    const { modelContext } = installFakeModelContext();
    const long = Array.from({ length: 5 }, (_, index) => ({
      id: `${String(index)}-${"i".repeat(400)}`,
      title: `${String(index)}-${"t".repeat(100)}`,
      summary: `${String(index)}-${"s".repeat(200)}`,
      url: `/${String(index)}-${"u".repeat(400)}`,
    }));

    render(<SearchBox label="Hairstyles" onSearch={() => long} />);

    const tool = await getSearchTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "big" }),
    );
    const items = getResultItems(parsed);
    const summary = getResultSummary(parsed);

    expect(parsed.isError).toBe(false);
    expect(JSON.stringify(parsed.result).length).toBeLessThanOrEqual(1400);
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThan(5);
    expect(summary).toContain("left out.");
    expect(getResultData(parsed).totalCount).toBe(5);

    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual([
        "id",
        "summary",
        "title",
        "url",
      ]);
    }
  });

  it("S5.2 returns every invalid filter problem and never calls onSearch", async () => {
    const { modelContext } = installFakeModelContext();
    const onSearch = vi.fn(() => results);

    render(
      <SearchBox label="Hairstyles" filters={filters} onSearch={onSearch} />,
    );

    const tool = await getSearchTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "braids",
        filters: {
          length: "huge",
          style: "round",
        },
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Enter search words and valid filter values.",
      why: "The search query was blank or a filter used an unallowed value.",
      problems: [{ field: "filters.length" }, { field: "filters.style" }],
    });
    expect(onSearch).not.toHaveBeenCalled();
  });

  it("S5.2 rejects malformed search input and ignores an empty filter", async () => {
    const { modelContext } = installFakeModelContext();
    const onSearch = vi.fn(() => results);

    render(
      <SearchBox label="Hairstyles" filters={filters} onSearch={onSearch} />,
    );

    const tool = await getSearchTool(modelContext);

    const extra = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "box",
        extra: "unexpected",
      }),
    );
    expect(extra.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [{ field: "extra" }],
    });

    const longQuery = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "q".repeat(1001),
      }),
    );
    expect(longQuery.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [{ field: "query" }],
    });

    const badFilters = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "box",
        filters: "not an object",
      }),
    );
    expect(badFilters.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [{ field: "filters" }],
    });

    const unknownFilter = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "box",
        filters: { colour: "red" },
      }),
    );
    expect(unknownFilter.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [{ field: "filters.colour" }],
    });

    const nonTextFilter = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "box",
        filters: { length: 5 },
      }),
    );
    expect(nonTextFilter.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [{ field: "filters.length" }],
    });

    expect(onSearch).not.toHaveBeenCalled();

    const emptyFilter = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "box",
        filters: { length: undefined },
      }),
    );
    expect(emptyFilter.isError).toBe(false);
    expect(onSearch).toHaveBeenCalledWith("box", {});
  });

  it("S6.4 returns the no-results summary for an agent search", async () => {
    const { modelContext } = installFakeModelContext();

    render(<SearchBox label="Hairstyles" onSearch={() => []} />);

    const tool = await getSearchTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "none" }),
    );

    expect(parsed.isError).toBe(false);
    expect(getResultSummary(parsed)).toBe("No results found for 'none'.");
    expect(getResultData(parsed)).toMatchObject({
      query: "none",
      totalCount: 0,
      results: [],
    });
  });

  it("S6.4 sends only valid filters to onSearch", async () => {
    const { modelContext } = installFakeModelContext();
    const onSearch = vi.fn(() => results);

    render(
      <SearchBox label="Hairstyles" filters={filters} onSearch={onSearch} />,
    );

    const tool = await getSearchTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        query: "box",
        filters: {
          length: "long",
          style: "",
        },
      }),
    );

    expect(parsed.isError).toBe(false);
    expect(onSearch).toHaveBeenCalledWith("box", { length: "long" });
  });

  it("S2.6 returns busy to a second agent search while the first is running", async () => {
    const { modelContext } = installFakeModelContext();
    const search = createDeferred<readonly SearchResultItem[]>();
    const onSearch = vi.fn(() => search.promise);

    render(<SearchBox label="Hairstyles" onSearch={onSearch} />);

    const tool = await getSearchTool(modelContext);
    const firstSearch = modelContext.executeTool(tool, { query: "box" });
    const second = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "twists" }),
    );

    expect(second.isError).toBe(true);
    expect(second.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "A search is already running on this box.",
      why: "Only one search can run at a time on this component.",
    });
    expect(onSearch).toHaveBeenCalledTimes(1);

    search.resolve(results);
    const first = parseToolEnvelope(await firstSearch);

    expect(first.isError).toBe(false);
    expect(getResultSummary(first)).toBe("Found 1 result for 'box'.");
  });

  it("S5.5 and S5.6 maps handler failures and hides thrown messages", async () => {
    const { modelContext } = installFakeModelContext();
    let mode:
      | "throw"
      | "unavailable"
      | "unavailable_default"
      | "not_found"
      | "handler_failed" = "throw";
    const onSearch = vi.fn((): readonly SearchResultItem[] | HandlerFailure => {
      if (mode === "throw") {
        throw new Error("SECRET_SEARCH_DETAILS");
      }
      if (mode === "unavailable") {
        return {
          ok: false,
          code: "unavailable",
          message: "Search is resting.",
        };
      }
      if (mode === "unavailable_default") {
        return { ok: false, code: "unavailable" };
      }
      if (mode === "not_found") {
        return { ok: false, code: "not_found" };
      }
      return {
        ok: false,
        code: "handler_failed",
        message: "The style list failed.",
      };
    });

    render(<SearchBox label="Hairstyles" onSearch={onSearch} />);

    const tool = await getSearchTool(modelContext);

    const thrown = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "box" }),
    );
    expect(thrown.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Could not finish searching right now.",
    });
    expect(thrown.text).not.toContain("SECRET_SEARCH_DETAILS");

    mode = "unavailable";
    const unavailable = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "box" }),
    );
    expect(unavailable.result).toMatchObject({
      ok: false,
      code: "unavailable",
      what: "Search is resting.",
      next: "Tell the person search is temporarily unavailable.",
    });

    mode = "unavailable_default";
    const defaultUnavailable = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "box" }),
    );
    expect(defaultUnavailable.result).toMatchObject({
      ok: false,
      code: "unavailable",
      what: "Search is not available right now.",
    });

    mode = "not_found";
    const notFound = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "box" }),
    );
    expect(notFound.result).toMatchObject({
      ok: false,
      code: "not_found",
      what: "The selected filter category does not exist.",
    });

    mode = "handler_failed";
    const failed = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "box" }),
    );
    expect(failed.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "The style list failed.",
    });
  });

  it("S2.4 removes the action and disables the controls when disabled", async () => {
    const { modelContext } = installFakeModelContext();

    render(<SearchBox label="Hairstyles" onSearch={() => results} disabled />);

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("disabled");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(
      screen
        .getByRole("searchbox", { name: "Hairstyles" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Search" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S6.4 removes the action when a filter has no options", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { modelContext } = installFakeModelContext();

    render(
      <SearchBox
        label="Hairstyles"
        filters={[{ id: "length", label: "Length", options: [] }]}
        onSearch={() => results}
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("unavailable");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(
      screen.getByText("Search is not available right now."),
    ).toBeDefined();
  });

  it("S2.6 lets a person replace an agent search after the agent search finishes", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const agentResults = createDeferred<readonly SearchResultItem[]>();
    const personResults = createDeferred<readonly SearchResultItem[]>();
    let callCount = 0;
    const onSearch = vi.fn((query: string) => {
      callCount += 1;
      if (callCount === 1) {
        return agentResults.promise;
      }
      return query === "person" ? personResults.promise : results;
    });

    render(
      <SearchBox
        label="Hairstyles"
        defaultQuery="person"
        onSearch={onSearch}
      />,
    );

    const tool = await getSearchTool(modelContext);
    const agentSearch = modelContext.executeTool(tool, { query: "agent" });

    await waitFor(() => {
      expect(onSearch).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole("button", { name: "Search" }));

    await act(async () => {
      agentResults.resolve(results);
      await agentSearch;
    });

    await waitFor(() => {
      expect(onSearch).toHaveBeenCalledTimes(2);
    });
    expect(onSearch).toHaveBeenLastCalledWith("person", {});

    personResults.resolve([
      {
        id: "person-result",
        title: "Person result",
        summary: "The person's own result.",
        url: "#services",
      },
    ]);

    await screen.findByText("Found 1 result for 'person'.");
    expect(screen.getByText("Person result")).toBeDefined();
  });
});
