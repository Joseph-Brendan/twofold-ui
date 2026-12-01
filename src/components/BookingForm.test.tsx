import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRegistry } from "../core/registry";
import {
  type BookingDetails,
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

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.1 BookingForm human view", () => {
  it("S7 fills and submits with the keyboard only, shows loading and success, and never offers a taken time", async () => {
    const user = userEvent.setup();
    const firstSlots = createDeferred<readonly BookingSlot[]>();
    const onBookDeferred = createDeferred<{ readonly reference: string }>();
    let slotCalls = 0;

    const getSlots = vi.fn((): Promise<readonly BookingSlot[]> => {
      slotCalls += 1;
      if (slotCalls === 1) {
        return firstSlots.promise;
      }
      return Promise.resolve(["09:00", "14:00"]);
    });

    const onBook = vi.fn(
      (_booking: BookingDetails): Promise<{ readonly reference: string }> =>
        onBookDeferred.promise,
    );

    const { container } = render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={getSlots}
        onBook={onBook}
      />,
    );

    const availability = container.querySelector(".tf-booking-availability");
    const form = container.querySelector("form");

    const loadingButton = await screen.findByRole("button", {
      name: "Checking free times...",
    });
    expect(loadingButton.hasAttribute("disabled")).toBe(true);
    expect(availability?.getAttribute("data-tf-state")).toBe("loading");
    expect(getSlots).toHaveBeenCalledWith("2026-12-05", "box-braids");

    firstSlots.resolve(["09:00", { time: "11:00", available: false }, "14:00"]);

    const freeNine = await screen.findByRole("radio", { name: "09:00" });
    const freeTwo = screen.getByRole("radio", { name: "14:00" });
    expect(freeNine).toBeDefined();
    expect(freeTwo).toBeDefined();
    expect(screen.queryByRole("radio", { name: "11:00" })).toBeNull();
    expect(availability?.getAttribute("data-tf-state")).toBe("success");

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("combobox", { name: "Service" }),
    );
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText("Date"));
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Check free times" }),
    );
    await user.tab();
    expect(document.activeElement).toBe(freeNine);

    await user.keyboard(" ");
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Your name" }),
    );
    await user.keyboard("Ada Obi");
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Email address" }),
    );
    await user.keyboard("ada@example.com");
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Book appointment" }),
    );

    await user.keyboard("{Enter}");

    const bookingButton = await screen.findByRole("button", {
      name: "Booking appointment...",
    });
    expect(bookingButton.hasAttribute("disabled")).toBe(true);
    expect(form?.getAttribute("data-tf-state")).toBe("loading");

    onBookDeferred.resolve({ reference: "BK-104" });

    const confirmation = await screen.findByText(
      "Appointment booked: Box braids on 2026-12-05 at 09:00. Reference: BK-104.",
    );
    expect(document.activeElement).toBe(confirmation);
    expect(form?.getAttribute("data-tf-state")).toBe("success");
    expect(availability?.getAttribute("data-tf-state")).toBe("success");

    expect(onBook).toHaveBeenCalledTimes(1);
    expect(onBook).toHaveBeenCalledWith({
      service: "box-braids",
      date: "2026-12-05",
      time: "09:00",
      name: "Ada Obi",
      email: "ada@example.com",
    });
  });

  it("S5.2 shows field errors next to the right fields and focuses the first invalid field", async () => {
    const user = userEvent.setup();
    const onBook = vi.fn(() => ({ reference: "BK-104" }));

    const { container } = render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00", "14:00"]}
        onBook={onBook}
      />,
    );

    const slot = await screen.findByRole("radio", { name: "09:00" });
    await user.click(slot);

    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    const nameError = await screen.findByText("Enter your name.");
    const emailError = screen.getByText(
      "Enter an email address such as ada@example.com.",
    );
    const nameInput = screen.getByRole("textbox", { name: "Your name" });
    const emailInput = screen.getByRole("textbox", {
      name: "Email address",
    });

    expect(nameInput.getAttribute("aria-describedby")?.split(" ")).toContain(
      nameError.id,
    );
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");
    expect(emailInput.getAttribute("aria-describedby")?.split(" ")).toContain(
      emailError.id,
    );
    expect(emailInput.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(nameInput);
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "error",
    );
    expect(onBook).not.toHaveBeenCalled();
  });

  it("S6.1 rejects a selected time that was taken before submit and lists the next free times", async () => {
    const user = userEvent.setup();
    let sameDay: readonly BookingSlot[] = ["14:00", "15:30"];
    const nextDay: readonly BookingSlot[] = ["09:00", "11:00"];
    const getSlots = vi.fn((date: string) =>
      date === "2026-12-05" ? sameDay : nextDay,
    );
    const onBook = vi.fn(() => ({ reference: "BK-104" }));

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={getSlots}
        onBook={onBook}
      />,
    );

    const slot = await screen.findByRole("radio", { name: "14:00" });
    await user.click(slot);
    await user.type(
      screen.getByRole("textbox", { name: "Your name" }),
      "Ada Obi",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "ada@example.com",
    );
    sameDay = ["15:30", "16:00"];

    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    const message = await screen.findByText(
      "14:00 on 2026-12-05 is no longer free.",
    );
    expect(message).toBeDefined();
    expect(
      screen.getByText(
        "Next free times: 2026-12-05 at 15:30, 2026-12-05 at 16:00, 2026-12-06 at 09:00.",
      ),
    ).toBeDefined();
    expect(onBook).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(message.closest('[role="status"]'));
  });

  it("S6.1 removes a time marked taken even if it also appears as a plain free string", async () => {
    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00", { time: "09:00", available: false }, "10:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    expect(await screen.findByRole("radio", { name: "10:00" })).toBeDefined();
    expect(screen.queryByRole("radio", { name: "09:00" })).toBeNull();
  });

  it("S6.1 shows no radios and a clear message when no free times remain", async () => {
    const { container } = render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => []}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    expect(
      await screen.findByText("No free times on 2026-12-05. Try another date."),
    ).toBeDefined();
    expect(
      container
        .querySelector(".tf-booking-availability")
        ?.getAttribute("data-tf-state"),
    ).toBe("success");
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(
      screen.queryByText("Pick a service and date, then check free times."),
    ).toBeNull();
  });

  it("S5.3 shows a date field error when check is pressed with no date", async () => {
    const user = userEvent.setup();
    const getSlots = vi.fn(() => ["09:00"]);

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        getSlots={getSlots}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Check free times" }));

    const dateError = await screen.findByText("Pick a date as YYYY-MM-DD.");
    const dateInput = screen.getByLabelText("Date");
    expect(dateInput.getAttribute("aria-describedby")?.split(" ")).toContain(
      dateError.id,
    );
    expect(document.activeElement).toBe(dateInput);
    expect(getSlots).not.toHaveBeenCalled();
  });

  it("S5.6 shows a plain message when free times cannot be loaded", async () => {
    const getSlots = vi.fn(() => {
      throw new Error("SECRET_DATABASE_DETAILS");
    });

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        getSlots={getSlots}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-12-05" },
    });

    const message = await screen.findByText(
      "Could not load free times right now.",
    );
    expect(message.textContent).not.toContain("SECRET_DATABASE_DETAILS");
  });

  it("S2.3 works normally for a person when WebMCP is missing", async () => {
    const user = userEvent.setup();
    const onBook = vi.fn(() => ({ reference: "BK-200" }));

    expect("modelContext" in document).toBe(false);

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["10:00"]}
        onBook={onBook}
      />,
    );

    await user.click(await screen.findByRole("radio", { name: "10:00" }));
    await user.type(
      screen.getByRole("textbox", { name: "Your name" }),
      "Ada Obi",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "ada@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    expect(
      await screen.findByText(
        "Appointment booked: Box braids on 2026-12-05 at 10:00. Reference: BK-200.",
      ),
    ).toBeDefined();
    expect(onBook).toHaveBeenCalledTimes(1);
  });

  it("S2.5 server renders without throwing", () => {
    const html = renderToString(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    expect(html).toContain("Book an appointment");
    expect(html).toContain("tf-booking-form");
    expect(html).toContain('data-tf-action="book_appointment"');
    expect(html).toContain('data-tf-action="check_availability"');
  });

  it("S2.4 disables every control and both actions when disabled", async () => {
    const { container } = render(
      <BookingForm
        services={services}
        defaultDate="2026-12-05"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
        disabled
      />,
    );

    const form = container.querySelector("form");
    const availability = container.querySelector("fieldset");
    expect(form?.getAttribute("data-tf-state")).toBe("disabled");
    expect(availability?.getAttribute("data-tf-state")).toBe("disabled");

    expect(
      screen
        .getByRole("combobox", { name: "Service" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.getByLabelText("Date").hasAttribute("disabled")).toBe(true);
    expect(
      screen
        .getByRole("textbox", { name: "Your name" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen
        .getByRole("textbox", { name: "Email address" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "Check free times" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "Book appointment" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S6.1 lets a newer date check replace a slower older check", async () => {
    const firstCheck = createDeferred<readonly BookingSlot[]>();
    let slotCalls = 0;
    const getSlots = vi.fn(
      (): readonly BookingSlot[] | Promise<readonly BookingSlot[]> => {
        slotCalls += 1;
        if (slotCalls === 1) {
          return firstCheck.promise;
        }
        return ["10:00"];
      },
    );

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={getSlots}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await screen.findByRole("button", { name: "Checking free times..." });

    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-12-06" },
    });

    expect(
      await screen.findByText("1 free time found on 2026-12-06."),
    ).toBeDefined();
    expect(screen.getByRole("radio", { name: "10:00" })).toBeDefined();

    await act(async () => {
      firstCheck.resolve(["09:00"]);
      await Promise.resolve();
    });

    expect(screen.queryByRole("radio", { name: "09:00" })).toBeNull();
    expect(screen.getByText("1 free time found on 2026-12-06.")).toBeDefined();
  });

  it("S6.1 checks a real date and focuses the first free time after a missing date error", async () => {
    const user = userEvent.setup();

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    const dateInput = screen.getByLabelText("Date");

    fireEvent.change(dateInput, { target: { value: "2026-02-29" } });
    await user.click(screen.getByRole("button", { name: "Check free times" }));

    expect(await screen.findByText("Pick a date as YYYY-MM-DD.")).toBeDefined();
    expect(document.activeElement).toBe(dateInput);

    fireEvent.change(dateInput, { target: { value: "2026-12-05" } });

    const freeTime = await screen.findByRole("radio", { name: "09:00" });
    const checkButton = screen.getByRole("button", {
      name: "Check free times",
    });

    await waitFor(() => {
      expect(checkButton.hasAttribute("disabled")).toBe(false);
    });

    await user.click(checkButton);

    await waitFor(() => {
      expect(document.activeElement).toBe(freeTime);
    });
  });

  it("S5.2 focuses the first free time when the person submits without choosing a time", async () => {
    const user = userEvent.setup();

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    const freeTime = await screen.findByRole("radio", { name: "09:00" });

    await user.type(
      screen.getByRole("textbox", { name: "Your name" }),
      "Ada Obi",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "ada@example.com",
    );

    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    expect(await screen.findByText("Choose a free time.")).toBeDefined();
    expect(document.activeElement).toBe(freeTime);
  });

  it("S6.1 clears a previous confirmation when the person changes the time, name, email, service or date", async () => {
    const user = userEvent.setup();
    let referenceCount = 0;
    const editableServices: readonly BookingService[] = [
      { id: "box-braids", label: "Box braids" },
      { id: "knotless", label: "Knotless braids" },
    ];

    render(
      <BookingForm
        services={editableServices}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00", "14:00"]}
        onBook={() => {
          referenceCount += 1;
          return { reference: `BK-${String(referenceCount)}` };
        }}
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
    await screen.findByText(/Reference: BK-1\./);

    await user.click(screen.getByRole("radio", { name: "14:00" }));
    expect(screen.queryByText(/Appointment booked:/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Book appointment" }));
    await screen.findByText(/Reference: BK-2\./);

    await user.type(screen.getByRole("textbox", { name: "Your name" }), " Jr");
    expect(screen.queryByText(/Appointment booked:/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Book appointment" }));
    await screen.findByText(/Reference: BK-3\./);

    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      ".uk",
    );
    expect(screen.queryByText(/Appointment booked:/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Book appointment" }));
    await screen.findByText(/Reference: BK-4\./);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Service" }),
      "knotless",
    );
    expect(screen.queryByText(/Appointment booked:/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-12-06" },
    });
    expect(screen.queryByText(/Appointment booked:/)).toBeNull();
  });

  it("S6.1 disables the form and unregisters both actions when no service is available", () => {
    render(
      <BookingForm
        services={[
          { id: "knotless", label: "Knotless braids", available: false },
        ]}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    expect(
      screen.getByText("No services are available to book right now."),
    ).toBeDefined();
    expect(
      screen
        .getByRole("button", { name: "Book appointment" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByText("Knotless braids: Unavailable right now"),
    ).toBeDefined();
  });
});
