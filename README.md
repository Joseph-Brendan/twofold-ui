# Twofold UI

Twofold UI is a React component library that works normally for people and also lets visiting AI agents use the same actions. React is a JavaScript library for building user interfaces. An agent is an AI assistant that can use tools.

## The Abuja salon story

- Ada runs a small braiding salon in Abuja.
- Her page works for people, but a visiting agent cannot understand her forms.
- She replaces six forms and buttons with Twofold UI and keeps her own booking logic.
- People see the same page, and the agent gets named, safe actions.

## Install

```bash
pnpm add twofold-ui
```

You also need React 18 or later.

## Quick start in two minutes

### 1. Install the package

Run the install command above.

### 2. Import the theme once

Add this line to the file that starts your app:

```tsx
import "twofold-ui/theme.css";
```

The theme is optional. If you skip it, the components still work without styles.

### 3. Replace one form

Keep your existing save function. Pass it to the matching Twofold handler. This example replaces a contact form:

```tsx
import { SignupForm } from "twofold-ui";

const fields = [
  {
    name: "email",
    type: "email",
    label: "Email address",
    required: true,
  },
];

<SignupForm label="Contact us" fields={fields} onSubmit={saveContact} />;
```

### 4. Open the developer overlay

Add the overlay to your app entry:

```tsx
import { AgentOverlay } from "twofold-ui/overlay";

const overlayEnabled = import.meta.env.DEV;

<AgentOverlay enabled={overlayEnabled} />;
```

Start your app the same way you did before. Click "Developer tools". The panel lists every Twofold action. Use "Try as agent" to run the action with test values.

The overlay calls your real handlers. Keep it in development only.

## Components

Every component accepts `className`, `disabled` and `onResult`. The full prop lists are in [docs/components.md](docs/components.md).

### BookingForm

Replaces a booking form. Keep your free time lookup and booking save functions.

```tsx
import { BookingForm } from "twofold-ui";

<BookingForm
  services={services}
  getSlots={getSlots}
  onBook={onBook}
  defaultService="box-braids"
/>;
```

### CheckoutButton

Replaces a payment button. The amount is a whole number in the smallest currency unit.

```tsx
import { CheckoutButton } from "twofold-ui";

<CheckoutButton
  amount={2500000}
  currency="NGN"
  itemLabel="Braids deposit"
  onPay={onPay}
/>;
```

`onPay` must open the payment provider's own checkout where the person approves, or charge only after your server confirms approval. An agent must send `confirm: true` before `onPay` runs. If it returns `HandlerFailure.message`, write one plain sentence for the person.

### OptionPicker

Replaces a radio group or choice picker. Keep your selected value state.

```tsx
import { OptionPicker } from "twofold-ui";

<OptionPicker
  label="Braids length"
  options={lengths}
  value={length}
  onChange={setLength}
/>;
```

### SearchBox

Replaces a search field and results list. Keep your search function.

```tsx
import { SearchBox } from "twofold-ui";

<SearchBox
  label="Hairstyles"
  filters={searchFilters}
  onSearch={searchHairstyles}
/>;
```

### SignupForm

Replaces a contact or sign-up form. Phone numbers are checked and stored in one format.

```tsx
import { SignupForm } from "twofold-ui";

<SignupForm label="Contact us" fields={contactFields} onSubmit={saveContact} />;
```

### ConfirmAction

Replaces a destructive button. People confirm in a dialog. Agents must also confirm and give a short reason.

```tsx
import { ConfirmAction } from "twofold-ui";

<ConfirmAction
  actionName="cancel_booking"
  buttonLabel="Cancel my booking"
  consequence="This cancels the appointment on 5 December at 14:00."
  onConfirm={cancelBooking}
/>;
```

## Theme

Import the theme once:

```tsx
import "twofold-ui/theme.css";
```

The theme uses CSS variables, which are named values you can change, on `:root`. Override the ones you need in your own stylesheet:

```css
:root {
  --tf-button-bg: #0b3d2e;
  --tf-button-fg: #ffffff;
  --tf-font: "Your font", system-ui, sans-serif;
}
```

The theme keeps the default look black, white and grey. Every text and background pair meets the Web Content Accessibility Guidelines level AA contrast level of 4.5 to 1.

## Developer overlay

The overlay is a separate entry. A site that does not import it does not include it in its build.

```tsx
import { AgentOverlay } from "twofold-ui/overlay";

const overlayEnabled = import.meta.env.DEV;

<AgentOverlay enabled={overlayEnabled} />;
```

The overlay reads only Twofold's internal action list. It works without WebMCP. It shows each action's name, description, inputs, risk level, annotations and status. "Try as agent" runs the real handler. Money and irreversible actions need a second click before they run.

The overlay calls your real handlers. Keep it in development only.

## Coding agents and MCP

MCP means Model Context Protocol. It is a way for a coding tool to ask a local helper program for guides and tools. The Twofold command runs that helper over standard input and output.

The command has two useful parts:

```bash
pnpm exec twofold-ui prompts
pnpm exec twofold-ui mcp
```

`prompts` prints ready-to-paste prompts for a coding agent. `mcp` starts the local MCP server with four read-only tools:

- `twofold_list_components`: lists every component, what it replaces and its risk levels.
- `twofold_get_component_guide`: returns the full guide for one component.
- `twofold_get_setup`: returns install, theme, overlay and WebMCP check steps.
- `twofold_get_replacement_steps`: returns the steps to replace an existing form or button.

Add the server to your coding tool's MCP settings. If the tool asks for a JSON block, use this shape:

```json
{
  "mcpServers": {
    "twofold-ui": {
      "command": "pnpm",
      "args": ["exec", "twofold-ui", "mcp"]
    }
  }
}
```

The command never reads or changes your project files and never uses the network. New users should start with [docs/for-vibe-coders.md](docs/for-vibe-coders.md).

## Prompt pack

The prompt pack prints one setup prompt, one prompt for each component, and one prompt that asks a coding agent to inspect a site for replacements.

```bash
pnpm exec twofold-ui prompts
```

Paste the setup prompt first. Then paste the prompt for the component you want to replace. The prompt tells the agent to keep your existing handler.

The prompts and the MCP guides come from the same source in `src/guide`, so they cannot disagree.

## WebMCP status

WebMCP is a browser feature that lets a page offer actions to AI agents.

On 30 November 2026, WebMCP was a Draft Community Group Report from the W3C Web Machine Learning Community Group. The W3C is the group that writes web standards. WebMCP was not a W3C Standard and not on the W3C Standards Track. Chrome ran an origin trial from Chrome 149 through Chrome 156 and estimated a ship milestone of Chrome 157.

An origin trial is a test period. The feature can be behind a flag, can change and can end. You should not rely on it being present.

Twofold UI handles both cases. When WebMCP is present, the components register actions. When it is missing, the page still works for people, registers nothing, logs nothing and keeps its normal React behaviour. The developer overlay still works without WebMCP.

To test WebMCP in Chrome, read [docs/webmcp.md](docs/webmcp.md).

## Browser support

- React 18 and later.
- The human interface targets current Chrome, Firefox, Safari and Edge. Automated browser tests use Chromium. Other browsers are not part of CI.
- WebMCP actions only in browsers where WebMCP is available. A secure page is required: `https`, `http://localhost` or `http://127.0.0.1`.
- Server rendering works. Server rendering means building the page HTML on a server before the browser receives it. The overlay renders nothing on the server.

## Documentation

- [Component reference](docs/components.md)
- [Guide for vibe coders](docs/for-vibe-coders.md)
- [WebMCP status and testing](docs/webmcp.md)

## Licence

MIT, a short open source licence that allows use, change and sharing. See [LICENSE](LICENSE).
