import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectEveryElementHasTfClass } from "../../test/helpers/tf-classes";
import { clearRegistry } from "../core/registry";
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

async function expectNoSeriousOrCriticalProblems(
  container: HTMLElement,
): Promise<void> {
  expectEveryElementHasTfClass(container);
  const resultsFromAxe = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
    },
  });

  const blocking = resultsFromAxe.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S7, S8.1 and S11 axe and class checks for SearchBox states", () => {
  it("S7 idle state has no serious or critical axe problems", async () => {
    const { container } = render(
      <SearchBox
        label="Hairstyles"
        filters={filters}
        onSearch={() => results}
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 loading state has no serious or critical axe problems", async () => {
    const search = createDeferred<readonly SearchResultItem[]>();
    const user = userEvent.setup();

    const { container } = render(
      <SearchBox label="Hairstyles" onSearch={() => search.promise} />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "box",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByRole("button", { name: "Searching..." });

    await expectNoSeriousOrCriticalProblems(container);

    await act(async () => {
      search.resolve(results);
    });
  }, 10000);

  it("S7 success state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SearchBox label="Hairstyles" onSearch={() => results} />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "box",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByText("Found 1 result for 'box'.");

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 error state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const onSearch = (): never => {
      throw new Error("Search failed.");
    };

    const { container } = render(
      <SearchBox label="Hairstyles" onSearch={onSearch} />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "box",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(
        "Could not finish searching right now.",
      );
    });

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 disabled state has no serious or critical axe problems", async () => {
    const { container } = render(
      <SearchBox
        label="Hairstyles"
        filters={filters}
        onSearch={() => results}
        disabled
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 unavailable state has no serious or critical axe problems", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { container } = render(
      <SearchBox
        label="Hairstyles"
        filters={[{ id: "length", label: "Length", options: [] }]}
        onSearch={() => results}
      />,
    );

    await screen.findByText("Search is not available right now.");
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
