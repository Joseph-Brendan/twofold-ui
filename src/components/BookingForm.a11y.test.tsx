import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";
import { expectEveryElementHasTfClass } from "../../test/helpers/tf-classes";
import { clearRegistry } from "../core/registry";
import {
  BookingForm,
  type BookingService,
  type BookingSlot,
} from "./BookingForm";

const services: readonly BookingService[] = [
  { id: "box-braids", label: "Box braids" },
  { id: "knotless", label: "Knotless braids", available: false },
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

describe("S7, S8.1 and S11 axe and class checks for BookingForm states", () => {
  it("S7 idle state has no serious or critical axe problems", async () => {
    const { container } = render(
      <BookingForm
        services={services}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 loading state has no serious or critical axe problems", async () => {
    const slots = createDeferred<readonly BookingSlot[]>();

    const { container } = render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => slots.promise}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await screen.findByRole("button", { name: "Checking free times..." });
    await expectNoSeriousOrCriticalProblems(container);

    slots.resolve(["09:00"]);
    await screen.findByRole("radio", { name: "09:00" });
  }, 10000);

  it("S7 error state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await screen.findByRole("radio", { name: "09:00" });
    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    await screen.findByText("Choose a free time.");
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 success state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await user.click(await screen.findByRole("radio", { name: "09:00" }));
    await user.type(
      screen.getByRole("textbox", { name: "Your name" }),
      "Ada Obi",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "ada@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    await screen.findByText(
      "Appointment booked: Box braids on 2026-12-05 at 09:00. Reference: BK-104.",
    );
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 disabled state has no serious or critical axe problems", async () => {
    const { container } = render(
      <BookingForm
        services={services}
        defaultDate="2026-12-05"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
        disabled
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 unavailable state has no serious or critical axe problems", async () => {
    const { container } = render(
      <BookingForm
        services={[
          { id: "knotless", label: "Knotless braids", available: false },
        ]}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await screen.findByText("No services are available to book right now.");
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
