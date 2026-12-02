import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";
import { clearRegistry, getRegistryActions } from "../core/registry";
import { SearchBox } from "../index.js";
import { AgentOverlay } from "../overlay.js";

async function expectNoSeriousOrCriticalProblems(
  container: HTMLElement,
): Promise<void> {
  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
    },
  });

  const blocking = results.violations.filter(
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
});

describe("S7 and S9.2 axe-core checks for AgentOverlay", () => {
  it("S7 closed overlay has no serious or critical axe problems", async () => {
    const { container } = render(
      <>
        <SearchBox label="Hairstyles" onSearch={() => []} />
        <AgentOverlay enabled />
      </>,
    );

    await screen.findByRole("button", { name: "Developer tools" });
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 open overlay has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <>
        <SearchBox label="Hairstyles" onSearch={() => []} />
        <AgentOverlay enabled />
      </>,
    );

    await waitFor(() => {
      expect(getRegistryActions()).toHaveLength(1);
    });
    await user.click(
      await screen.findByRole("button", { name: "Developer tools" }),
    );
    await screen.findByRole("region", { name: "Developer overlay" });

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
