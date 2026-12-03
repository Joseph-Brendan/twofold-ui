import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HandlerFailure } from "../core/errors";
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

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.4 SearchBox human view", () => {
  it("S6.4 searches with the keyboard, announces the count and focuses the status", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(() => results);

    render(
      <SearchBox label="Hairstyles" filters={filters} onSearch={onSearch} />,
    );

    const query = screen.getByRole("searchbox", { name: "Hairstyles" });
    const filter = screen.getByRole("combobox", { name: "Length" });
    const button = screen.getByRole("button", { name: "Search" });

    await user.tab();
    expect(document.activeElement).toBe(query);

    await user.type(query, "box");
    await user.tab();
    expect(document.activeElement).toBe(filter);
    await user.tab();
    expect(document.activeElement).toBe(button);

    await user.keyboard("{Enter}");

    await screen.findByText("Found 1 result for 'box'.");
    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(document.activeElement).toBe(status);
    });
    expect(screen.getByRole("link", { name: "Box braids" })).toBeDefined();
    expect(onSearch).toHaveBeenCalledWith("box", {});
  });

  it("S6.4 selects a filter and sends it to onSearch", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(() => results);

    render(
      <SearchBox label="Hairstyles" filters={filters} onSearch={onSearch} />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "braids",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Length" }),
      "long",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      expect(onSearch).toHaveBeenCalledWith("braids", { length: "long" });
    });
  });

  it("S6.4 shows the empty results message and no result list", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(() => []);

    render(<SearchBox label="Hairstyles" onSearch={onSearch} />);

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "zzz",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    await screen.findByText("No results found for 'zzz'.");
    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(document.activeElement).toBe(status);
    });
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("S6.4 shows a blank query error next to the field and focuses the query", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(() => results);

    render(<SearchBox label="Hairstyles" onSearch={onSearch} />);

    await user.click(screen.getByRole("button", { name: "Search" }));

    const query = screen.getByRole("searchbox", { name: "Hairstyles" });
    const error = await screen.findByText("Enter at least one word to search.");

    expect(query.getAttribute("aria-invalid")).toBe("true");
    expect(query.getAttribute("aria-describedby")?.split(" ")).toContain(
      error.id,
    );
    await waitFor(() => {
      expect(document.activeElement).toBe(query);
    });
    expect(onSearch).not.toHaveBeenCalled();
  });

  it("S6.4 shows loading and success without moving focus off a person's result", async () => {
    const user = userEvent.setup();
    const search = createDeferred<readonly SearchResultItem[]>();
    const onSearch = vi.fn(() => search.promise);

    const { container } = render(
      <SearchBox label="Hairstyles" onSearch={onSearch} />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "box",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    const searchingButton = await screen.findByRole("button", {
      name: "Searching...",
    });
    expect(searchingButton.hasAttribute("disabled")).toBe(true);
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("Searching...");
    });
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "loading",
    );

    search.resolve(results);

    await screen.findByText("Found 1 result for 'box'.");
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("status"));
    });
  });

  it("S6.4 shows a thrown search error without leaking its message", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(() => {
      throw new Error("SECRET_SEARCH_DETAILS");
    });

    render(<SearchBox label="Hairstyles" onSearch={onSearch} />);

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "box",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain(
        "Could not finish searching right now.",
      );
    });
    expect(status.textContent).not.toContain("SECRET_SEARCH_DETAILS");
    await waitFor(() => {
      expect(document.activeElement).toBe(status);
    });
  });

  it("S6.4 shows an unavailable search and leaves the controls ready", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(
      (): HandlerFailure => ({
        ok: false,
        code: "unavailable",
        message: "Search is resting.",
      }),
    );

    const { container } = render(
      <SearchBox label="Hairstyles" onSearch={onSearch} />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "box",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain("Search is resting.");
    });
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "unavailable",
    );
    expect(
      screen.getByRole("button", { name: "Search" }).hasAttribute("disabled"),
    ).toBe(false);
    await waitFor(() => {
      expect(document.activeElement).toBe(status);
    });
  });

  it("S6.4 renders safe links only and shows unsafe addresses as plain text", async () => {
    const user = userEvent.setup();
    const unsafeResults: readonly SearchResultItem[] = [
      {
        id: "safe-http",
        title: "Safe HTTP",
        summary: "A safe HTTP link.",
        url: "http://example.com/a",
      },
      {
        id: "safe-https",
        title: "Safe HTTPS",
        summary: "A safe HTTPS link.",
        url: "https://example.com/a",
      },
      {
        id: "safe-relative",
        title: "Safe Relative",
        summary: "A safe relative link.",
        url: "/styles/box",
      },
      {
        id: "safe-dot",
        title: "Safe Dot",
        summary: "A safe dot relative link.",
        url: "./local",
      },
      {
        id: "safe-parent",
        title: "Safe Parent",
        summary: "A safe parent relative link.",
        url: "../up",
      },
      {
        id: "safe-query",
        title: "Safe Query",
        summary: "A safe query link.",
        url: "?tab=1",
      },
      {
        id: "safe-hash",
        title: "Safe Hash",
        summary: "A safe fragment link.",
        url: "#book",
      },
      {
        id: "safe-plain",
        title: "Safe Plain",
        summary: "A plain relative link.",
        url: "page-name",
      },
      {
        id: "safe-colon-after",
        title: "Safe Colon After",
        summary: "A relative link with a colon after the separator.",
        url: "foo/bar:baz",
      },
      {
        id: "unsafe-js",
        title: "Unsafe JS",
        summary: "A javascript link.",
        url: "javascript:alert(1)",
      },
      {
        id: "unsafe-double",
        title: "Unsafe Double",
        summary: "A protocol relative link.",
        url: "//evil.example",
      },
      {
        id: "unsafe-space",
        title: "Unsafe Space",
        summary: "A link with a space.",
        url: "https://exa mple.com",
      },
      {
        id: "unsafe-control",
        title: "Unsafe Control",
        summary: "A link with a control character.",
        url: "https://example.com/\u0001",
      },
      {
        id: "unsafe-tab",
        title: "Unsafe Tab",
        summary: "A link with a tab.",
        url: "https://example.com/\tpath",
      },
      {
        id: "unsafe-backslash",
        title: "Unsafe Backslash",
        summary: "A protocol relative backslash link.",
        url: "\\\\evil.example/path",
      },
      {
        id: "unsafe-backslash-js",
        title: "Unsafe Backslash JS",
        summary: "A backslash javascript link.",
        url: "\\\\javascript:alert(1)",
      },
      {
        id: "unsafe-encoded-backslash",
        title: "Unsafe Encoded Backslash",
        summary: "An encoded backslash link.",
        url: "/%5Cevil.example",
      },
      {
        id: "unsafe-colon-before",
        title: "Unsafe Colon Before",
        summary: "A link with a colon before the separator.",
        url: "foo:bar/baz",
      },
      {
        id: "empty-url",
        title: "Empty URL",
        summary: "No link at all.",
        url: "",
      },
      {
        id: "plain-html",
        title: "<b>Plain</b>",
        summary: "Markup is shown as text.",
        url: "https://example.com/b",
      },
    ];

    render(<SearchBox label="Hairstyles" onSearch={() => unsafeResults} />);

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "safe",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(
      await screen.findByRole("link", { name: "Safe HTTP" }),
    ).toBeDefined();

    for (const safeName of [
      "Safe HTTPS",
      "Safe Relative",
      "Safe Dot",
      "Safe Parent",
      "Safe Query",
      "Safe Hash",
      "Safe Plain",
      "Safe Colon After",
      "<b>Plain</b>",
    ]) {
      expect(screen.getByRole("link", { name: safeName })).toBeDefined();
    }

    for (const unsafeName of [
      "Unsafe JS",
      "Unsafe Double",
      "Unsafe Space",
      "Unsafe Control",
      "Unsafe Tab",
      "Unsafe Backslash",
      "Unsafe Backslash JS",
      "Unsafe Encoded Backslash",
      "Unsafe Colon Before",
      "Empty URL",
    ]) {
      expect(screen.queryByRole("link", { name: unsafeName })).toBeNull();
    }

    expect(screen.getByText("javascript:alert(1)")).toBeDefined();
    expect(screen.getByText("https://exa mple.com")).toBeDefined();
    expect(screen.getByText("foo:bar/baz")).toBeDefined();
  });

  it("S6.4 shows the unavailable state when a filter has no options", () => {
    const { container } = render(
      <SearchBox
        label="Hairstyles"
        filters={[{ id: "length", label: "Length", options: [] }]}
        onSearch={() => []}
      />,
    );

    expect(
      screen.getByText("Search is not available right now."),
    ).toBeDefined();
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "unavailable",
    );
    expect(
      screen
        .getByRole("searchbox", { name: "Hairstyles" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByRole("combobox", { name: "Length" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Search" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S2.4 disables the field, filters and button", () => {
    const { container } = render(
      <SearchBox
        label="Hairstyles"
        filters={filters}
        onSearch={() => results}
        disabled
      />,
    );

    expect(
      screen
        .getByRole("searchbox", { name: "Hairstyles" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByRole("combobox", { name: "Length" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Search" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "disabled",
    );
  });

  it("S2.3 works normally for a person when WebMCP is missing", async () => {
    const user = userEvent.setup();

    expect("modelContext" in document).toBe(false);

    render(<SearchBox label="Hairstyles" onSearch={() => results} />);

    await user.type(
      screen.getByRole("searchbox", { name: "Hairstyles" }),
      "box",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("Found 1 result for 'box'.")).toBeDefined();
  });

  it("S2.5 server renders the search landmark, field and filters", () => {
    const html = renderToString(
      <SearchBox
        label="Hairstyles"
        filters={filters}
        onSearch={() => results}
      />,
    );

    expect(html).toContain("<search");
    expect(html).toContain("Hairstyles");
    expect(html).toContain("Length");
    expect(html).toContain('data-tf-action="search"');
    expect(html).toContain('data-tf-risk="read"');
  });
});
