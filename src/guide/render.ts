import {
  COMPONENT_GUIDES,
  COMPONENT_NAMES,
  type ComponentGuide,
} from "./components";
import { CHECK_SITE_PROMPT, SETUP_PROMPT } from "./setup";

function riskLines(guide: ComponentGuide): string {
  const levelWord = guide.actions.length === 1 ? "Risk level" : "Risk levels";
  return `${levelWord}: ${guide.actions
    .map((action) => `${action.displayName ?? action.name} (${action.risk})`)
    .join(", ")}`;
}

export function renderComponentList(): string {
  const sections = COMPONENT_GUIDES.map((guide) =>
    [
      `## ${guide.name}`,
      `Replaces: ${guide.replaces}`,
      riskLines(guide),
      guide.purpose,
    ].join("\n"),
  );

  return [
    "# Twofold UI components",
    "",
    "Each component works for people and also gives visiting agents a named action.",
    "",
    sections.join("\n\n"),
  ].join("\n");
}

function demoteHeadings(text: string): string {
  return text.replace(/^(#{1,6}) /gm, (_match, hashes: string) => {
    return `#${hashes} `;
  });
}

export function renderAllComponentDocs(): string {
  const sections = COMPONENT_GUIDES.map((guide) =>
    demoteHeadings(renderComponentGuide(guide)),
  );

  return [
    "# Twofold UI components",
    "",
    "This page is generated from `src/guide` by `scripts/generate-docs.mjs`. Do not edit it by hand.",
    "",
    "Every component works normally for people and also offers named actions to visiting AI agents.",
    "",
    sections.join("\n\n---\n\n"),
  ].join("\n");
}

export function renderComponentGuide(guide: ComponentGuide): string {
  const propLines = guide.props.map((prop) => {
    const required = prop.required ? "required" : "optional";
    const defaultText =
      prop.defaultValue !== undefined ? ` Default: ${prop.defaultValue}.` : "";
    return `- ${prop.name} (${prop.type}, ${required}): ${prop.description}${defaultText}`;
  });

  return [
    `# ${guide.name}`,
    "",
    guide.purpose,
    "",
    `Replaces: ${guide.replaces}`,
    "",
    `Import: \`${guide.importLine}\``,
    "",
    riskLines(guide),
    "",
    "## Props",
    "",
    ...propLines,
    "",
    "## Example",
    "",
    "```tsx",
    guide.example,
    "```",
    "",
    "## Connect it to your existing logic",
    "",
    guide.connect,
    "",
    "## Prompt for a coding agent",
    "",
    guide.prompt,
  ].join("\n");
}

export function renderReplacementSteps(
  guide: ComponentGuide,
  currentSetup: string,
): string {
  return [
    `# Replace your current ${guide.name} setup`,
    "",
    "What you have now:",
    "",
    currentSetup.trim(),
    "",
    "Exact steps:",
    "",
    `1. Keep your existing logic. Do not rewrite the handler behind ${guide.name}.`,
    `2. Install Twofold UI and import the component: \`${guide.importLine}\``,
    `3. Remove only the old markup for: ${guide.replaces}`,
    `4. Render the component. Start from this example:`,
    "",
    "```tsx",
    guide.example,
    "```",
    "",
    `5. Connect the existing logic. ${guide.connect}`,
    `6. Keep your current labels, choices, currency and action names by passing them as props instead of hard coding new ones.`,
    `7. Run the app and open the developer overlay. Use "Try as agent" to check the new action with people and agents.`,
  ].join("\n");
}

export function buildPromptPack(): string {
  const componentPrompts = COMPONENT_GUIDES.map(
    (guide) => `${guide.name}\n${guide.prompt}`,
  );

  return [
    "Twofold UI prompt pack",
    "",
    "First-time setup",
    SETUP_PROMPT,
    "",
    ...componentPrompts.flatMap((prompt) => [prompt, ""]),
    "Check my site",
    CHECK_SITE_PROMPT,
  ].join("\n");
}

export function validComponentNames(): string {
  return COMPONENT_NAMES.join(", ");
}
