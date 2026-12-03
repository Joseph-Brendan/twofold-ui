export const PACKAGE_VERSION = "0.0.0";

export const SETUP_GUIDE = {
  installCommand: "pnpm add twofold-ui",
  themeImport: 'import "twofold-ui/theme.css";',
  overlaySetup: `import { AgentOverlay } from "twofold-ui/overlay";

const overlayEnabled = import.meta.env.DEV;

<AgentOverlay enabled={overlayEnabled} />`,
  webMcpCheck: `Open the site on http://localhost or https, because WebMCP needs a secure page. In the browser console, run:

"modelContext" in document

true means the browser offers agent tools. In Chrome DevTools, open the Application tab and choose WebMCP to see the actions on the page. The developer overlay shows the same Twofold actions even when the answer is false.`,
} as const;

export const SETUP_PROMPT =
  "Use Twofold UI in this project. Install the package, import the theme once, and add the developer overlay only in development. Then check which of my forms and buttons match the six Twofold components before changing anything.";

export const CHECK_SITE_PROMPT =
  "Check my site for forms and buttons that Twofold UI can replace. List each match from BookingForm, CheckoutButton, OptionPicker, SearchBox, SignupForm and ConfirmAction. Explain what each replacement would change, then wait for my approval before editing.";

export function renderSetupGuide(): string {
  return [
    "# Twofold UI setup",
    "",
    "## Install",
    "",
    "```bash",
    SETUP_GUIDE.installCommand,
    "```",
    "",
    "## Theme",
    "",
    "Import the theme once in your app entry:",
    "",
    "```tsx",
    SETUP_GUIDE.themeImport,
    "```",
    "",
    "## Developer overlay",
    "",
    "The overlay is a separate entry. It is not included in a site that does not import it.",
    "",
    "```tsx",
    SETUP_GUIDE.overlaySetup,
    "```",
    "",
    "The overlay calls your real handlers. Keep it in development only.",
    "",
    "## Check WebMCP in the browser",
    "",
    SETUP_GUIDE.webMcpCheck,
  ].join("\n");
}
