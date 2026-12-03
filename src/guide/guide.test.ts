import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildPromptPack,
  CHECK_SITE_PROMPT,
  COMPONENT_GUIDES,
  COMPONENT_NAMES,
  findComponentGuide,
  PACKAGE_VERSION,
  renderAllComponentDocs,
  renderComponentGuide,
  renderComponentList,
  renderReplacementSteps,
  renderSetupGuide,
  SETUP_GUIDE,
  SETUP_PROMPT,
  validComponentNames,
} from "./index";

function readVersion(value: unknown): string {
  if (typeof value !== "object" || value === null || !("version" in value)) {
    throw new Error("package.json has no version.");
  }
  const version = Reflect.get(value, "version");
  if (typeof version !== "string") {
    throw new Error("package.json version is not text.");
  }
  return version;
}

describe("S9.4 one guide source for the command and MCP server", () => {
  it("S9.4 describes all six components from one ordered list", () => {
    expect(COMPONENT_NAMES).toEqual([
      "BookingForm",
      "CheckoutButton",
      "OptionPicker",
      "SearchBox",
      "SignupForm",
      "ConfirmAction",
    ]);
    expect(COMPONENT_GUIDES.map((guide) => guide.name)).toEqual(
      COMPONENT_NAMES,
    );
    expect(validComponentNames()).toBe(COMPONENT_NAMES.join(", "));
  });

  it("S9.4 gives every component a purpose, replacement, import, actions, props, example, connection and prompt", () => {
    for (const guide of COMPONENT_GUIDES) {
      expect(guide.purpose.length).toBeGreaterThan(0);
      expect(guide.replaces.length).toBeGreaterThan(0);
      expect(guide.importLine).toContain(guide.name);
      expect(guide.actions.length).toBeGreaterThan(0);
      for (const action of guide.actions) {
        expect(["read", "change", "money", "irreversible"]).toContain(
          action.risk,
        );
      }
      expect(guide.props.length).toBeGreaterThan(0);
      for (const prop of guide.props) {
        expect(prop.name.length).toBeGreaterThan(0);
        expect(prop.type.length).toBeGreaterThan(0);
        expect(prop.description.length).toBeGreaterThan(0);
      }
      expect(guide.example).toContain(guide.name);
      expect(guide.connect.length).toBeGreaterThan(0);
      expect(guide.prompt.length).toBeGreaterThan(0);
    }
  });

  it("S9.4 renders the combined components page from the same guides", () => {
    const text = renderAllComponentDocs();

    expect(text).toContain("# Twofold UI components");
    expect(text).toContain("scripts/generate-docs.mjs");
    for (const guide of COMPONENT_GUIDES) {
      expect(text).toContain(`## ${guide.name}`);
      expect(text).toContain(guide.importLine);
    }
  });

  it("S9.4 lists every component with what it replaces and its risk", () => {
    const text = renderComponentList();

    for (const guide of COMPONENT_GUIDES) {
      expect(text).toContain(`## ${guide.name}`);
      expect(text).toContain(`Replaces: ${guide.replaces}`);
      for (const action of guide.actions) {
        expect(text).toContain(
          `${action.displayName ?? action.name} (${action.risk})`,
        );
      }
    }
  });

  it("S9.4 renders the full guide from the same source", () => {
    for (const guide of COMPONENT_GUIDES) {
      const text = renderComponentGuide(guide);

      expect(text).toContain(`# ${guide.name}`);
      expect(text).toContain(guide.importLine);
      expect(text).toContain(guide.example);
      expect(text).toContain(guide.connect);
      expect(text).toContain(guide.prompt);
      for (const prop of guide.props) {
        expect(text).toContain(prop.name);
        expect(text).toContain(prop.description);
      }
    }
  });

  it("S9.4 renders setup, overlay and WebMCP help from the setup source", () => {
    const text = renderSetupGuide();

    expect(text).toContain(SETUP_GUIDE.installCommand);
    expect(text).toContain(SETUP_GUIDE.themeImport);
    expect(text).toContain(SETUP_GUIDE.overlaySetup);
    expect(text).toContain(SETUP_GUIDE.webMcpCheck);
    expect(text).toContain('"modelContext" in document');
  });

  it("S9.4 builds exact replacement steps from the guide and current setup", () => {
    const guide = COMPONENT_GUIDES[0];

    if (guide === undefined) {
      throw new Error("The BookingForm guide is missing.");
    }

    const text = renderReplacementSteps(
      guide,
      "A React booking form with local state.",
    );

    expect(text).toContain("A React booking form with local state.");
    expect(text).toContain(guide.importLine);
    expect(text).toContain(guide.example);
    expect(text).toContain(guide.connect);
    expect(text).toContain('"Try as agent"');
  });

  it("S9.4 builds the prompt pack from the same component prompts", () => {
    const text = buildPromptPack();

    expect(text).toContain("First-time setup");
    expect(text).toContain(SETUP_PROMPT);
    expect(text).toContain("Check my site");
    expect(text).toContain(CHECK_SITE_PROMPT);

    for (const guide of COMPONENT_GUIDES) {
      expect(text).toContain(guide.name);
      expect(text).toContain(guide.prompt);
    }
  });

  it("S9.4 finds component names without regard to case and rejects unknown names", () => {
    expect(findComponentGuide("BookingForm")?.name).toBe("BookingForm");
    expect(findComponentGuide(" bookingform ")?.name).toBe("BookingForm");
    expect(findComponentGuide("MissingForm")).toBeUndefined();
  });

  it("S10 keeps the guide package version equal to package.json", async () => {
    const packageText = await readFile(
      join(process.cwd(), "package.json"),
      "utf8",
    );
    const packageJson: unknown = JSON.parse(packageText);

    expect(PACKAGE_VERSION).toBe(readVersion(packageJson));
  });
});
