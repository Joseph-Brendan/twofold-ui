import { expect } from "vitest";

export function expectEveryElementHasTfClass(container: HTMLElement): void {
  const missing: string[] = [];

  for (const element of Array.from(
    container.querySelectorAll<HTMLElement>("*"),
  )) {
    const classes = Array.from(element.classList);
    if (!classes.some((name) => name.startsWith("tf-"))) {
      missing.push(element.tagName.toLowerCase());
    }
  }

  expect(missing).toEqual([]);
}
