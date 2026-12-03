import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

async function tabTo(page: Page, target: Locator, maxTabs = 12): Promise<void> {
  for (let index = 0; index < maxTabs; index += 1) {
    await page.keyboard.press("Tab");
    const focused = await target.evaluate(
      (element) => element === document.activeElement,
    );
    if (focused) {
      return;
    }
  }

  throw new Error("The target could not be reached with Tab.");
}

async function focusSection(page: Page, selector: string): Promise<void> {
  const section = page.locator(selector);
  await expect(section).toBeVisible();
  await section.focus();
  await expect(section).toBeFocused();
}

test("S6.1 a person books an appointment with the keyboard", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "Ada's Braids, Abuja" }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: "09:00" })).toBeVisible();

  const service = page.getByRole("combobox", { name: "Service" });
  const checkTimes = page.getByRole("button", { name: "Check free times" });
  const firstTime = page.getByRole("radio", { name: "09:00" });

  await expect(checkTimes).toBeEnabled();

  await focusSection(page, ".salon-booking");
  await tabTo(page, service);
  await expect(service).toBeFocused();

  await tabTo(page, checkTimes);
  await expect(checkTimes).toBeFocused();

  await tabTo(page, firstTime);
  await expect(firstTime).toBeFocused();

  await page.keyboard.press("Space");
  await expect(firstTime).toBeChecked();

  const name = page.getByRole("textbox", { name: "Your name" });
  await tabTo(page, name);
  await expect(name).toBeFocused();
  await page.keyboard.type("Ada Obi");

  const email = page.getByRole("textbox", { name: "Email address" });
  await tabTo(page, email);
  await expect(email).toBeFocused();
  await page.keyboard.type("ada@example.com");

  const submit = page.getByRole("button", { name: "Book appointment" });
  await tabTo(page, submit);
  await expect(submit).toBeFocused();

  await page.keyboard.press("Enter");

  const status = page.locator(".tf-booking-form").getByRole("status");
  await expect(status).toContainText(
    "Appointment booked: Box braids on 2026-12-05 at 09:00. Reference: AB-1001.",
  );
  await expect(status).toBeFocused();
});

test("S6.1 a taken time is never offered and a fully booked day shows no times", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("radio", { name: "09:00" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "11:00" })).toHaveCount(0);

  await page.getByLabel("Date").fill("2026-12-06");

  await expect(
    page.locator(".tf-booking-form").getByRole("status"),
  ).toContainText("No free times on 2026-12-06. Try another date.");
  await expect(page.locator(".tf-booking-form").getByRole("radio")).toHaveCount(
    0,
  );
});

test("S6.4 a person searches for a hairstyle with the keyboard", async ({
  page,
}) => {
  await page.goto("/");

  const search = page.locator(".tf-search");
  const query = search.getByRole("searchbox", { name: "Hairstyles" });

  await focusSection(page, ".salon-search");
  await page.keyboard.press("Tab");
  await expect(query).toBeFocused();

  await page.keyboard.type("box");
  await page.keyboard.press("Tab");
  await expect(search.getByRole("combobox", { name: "Length" })).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(search.getByRole("button", { name: "Search" })).toBeFocused();

  await page.keyboard.press("Enter");

  const status = search.getByRole("status");
  await expect(status).toContainText("Found 1 result for 'box'.");
  await expect(status).toBeFocused();
  await expect(search.getByRole("link", { name: "Box braids" })).toBeVisible();
});

test("S6.3 a person chooses a hair length with the keyboard", async ({
  page,
}) => {
  await page.goto("/");

  const picker = page.locator(".tf-option-picker");
  const midBack = picker.getByRole("radio", { name: "Mid-back" });

  await expect(midBack).toBeChecked();
  await expect(
    picker.getByRole("radio", { name: "Waist length" }),
  ).toBeDisabled();
  await expect(
    picker.getByText("Unavailable: Fully booked this week"),
  ).toBeVisible();

  await focusSection(page, ".salon-booking");
  await tabTo(page, midBack);
  await expect(midBack).toBeFocused();

  await page.keyboard.press("ArrowDown");

  const shoulder = picker.getByRole("radio", {
    name: "Shoulder length",
  });

  await expect(shoulder).toBeFocused();
  await expect(shoulder).toBeChecked();
  await expect(picker.getByRole("status")).toContainText(
    "Selected Shoulder length for Braids length.",
  );
});

test("S6.5 a person sends the contact form in the example site", async ({
  page,
}) => {
  await page.goto("/");

  const form = page.locator(".tf-signup-form");

  await form.getByRole("textbox", { name: "Contact name" }).fill("Ada Obi");
  await form
    .getByRole("textbox", { name: "Contact email" })
    .fill("ada@example.com");
  await form
    .getByRole("textbox", { name: "Phone number" })
    .fill("0803 123 4567");
  await form
    .getByRole("textbox", { name: "Message" })
    .fill("Do you have space on Saturday?");
  await form.getByRole("checkbox", { name: /Send me style tips/ }).check();
  await form.getByRole("button", { name: "Send message" }).click();

  const status = form.getByRole("status");
  await expect(status).toContainText("Thank you, Ada Obi. We will reply soon.");
  await expect(status).toBeFocused();
});

test("S6.6 a person cancels a booking in the example site", async ({
  page,
}) => {
  await page.goto("/");

  const action = page.locator(".tf-confirm-action");
  const trigger = action.getByRole("button", { name: "Cancel my booking" });

  await trigger.click();

  const dialog = page.getByRole("dialog", {
    name: "Confirm: Cancel my booking",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText(
      "This cancels Ada Obi's demo appointment on 5 December 2026 at 12:00. This cannot be undone.",
    ),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeFocused();

  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(action.getByRole("status")).not.toContainText(
    "Your demo booking has been cancelled.",
  );

  await trigger.click();
  await page
    .getByRole("dialog", { name: "Confirm: Cancel my booking" })
    .getByRole("button", { name: "Yes, cancel my booking" })
    .click();

  const status = action.getByRole("status");
  await expect(status).toContainText("Your demo booking has been cancelled.");
  await expect(status).toBeFocused();
  await expect(
    action.getByRole("button", { name: "Cancel my booking complete" }),
  ).toBeDisabled();
});

test("S6.2 a person pays the deposit in the example site", async ({ page }) => {
  await page.goto("/");

  const checkout = page.locator(".tf-checkout");

  await expect(
    checkout.getByText("Deposit for your appointment - ₦5,000.00"),
  ).toBeVisible();

  const payButton = checkout.getByRole("button", { name: "Pay deposit" });
  await expect(payButton).toBeEnabled();
  await payButton.click();

  await expect(
    checkout.getByRole("button", { name: "Paying ₦5,000.00..." }),
  ).toBeDisabled();

  const status = checkout.getByRole("status");
  await expect(status).toContainText(
    "Payment of ₦5,000.00 complete. Reference: DEP-1001.",
  );
  await expect(status).toBeFocused();
});

test("S7 the example page has no serious or critical axe problems and loads no outside resources", async ({
  page,
}) => {
  const outsideRequests: string[] = [];

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      outsideRequests.push(request.url());
    }
  });

  await page.goto("/");
  await expect(page.getByRole("radio", { name: "09:00" })).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      targets: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
  expect(outsideRequests).toEqual([]);
});
