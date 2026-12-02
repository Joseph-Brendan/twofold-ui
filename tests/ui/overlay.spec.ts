import { expect, test } from "@playwright/test";

test("S9.2 a developer opens the overlay and runs an action", async ({
  page,
}) => {
  await page.goto("/?overlay=1");

  const overlay = page.locator(".tf-overlay");
  const toggle = overlay.getByRole("button", { name: "Developer tools" });

  await expect(toggle).toBeVisible();
  await toggle.click();

  const panel = page.getByRole("region", { name: "Developer overlay" });
  await expect(panel).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "What the risk levels mean" }),
  ).toBeVisible();

  const searchItem = panel.locator(".tf-overlay-item").filter({
    hasText: "Searches Hairstyles by keyword and optional filters.",
  });

  await expect(searchItem).toBeVisible();
  await expect(searchItem).toContainText("Status: not supported");
  await expect(searchItem).toContainText("Search words to look up.");

  await searchItem.getByLabel(/Search words to look up/).fill("box");
  await searchItem.getByRole("button", { name: "Try as agent" }).click();

  const output = searchItem.locator(".tf-overlay-output");
  await expect(output).toContainText('"ok": true');
  await expect(output).toContainText("Found 1 result for 'box'.");
  await expect(output).toContainText("Box braids");

  await panel.getByRole("button", { name: "Close developer overlay" }).click();
  await expect(panel).toBeHidden();
  await expect(toggle).toBeFocused();
});
