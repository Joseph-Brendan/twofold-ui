# Ada's Braids, Abuja

A small one-page salon example for Twofold UI. It shows the optional theme, a hairstyle search, a hair length picker, a booking form, a contact form, a deposit payment button and a cancel booking action. Search results, services, free times, bookings, contact messages, demo cancellations and demo payments live in memory. Nothing is sent to a server and the data resets when the page reloads.

## Run it

From the repository root:

```bash
pnpm install
pnpm example:dev
```

Open the address Vite prints, usually `http://localhost:5173`.

To build the site:

```bash
pnpm example:build
```

The build goes to `examples/salon/dist`.

## Developer overlay

The overlay is enabled in development mode. Use the same pattern in your own app:

```tsx
import { AgentOverlay } from "twofold-ui/overlay";

const overlayEnabled = import.meta.env.DEV;

<AgentOverlay enabled={overlayEnabled} />;
```

The overlay is a separate entry, so it is not included in a site that does not import it. It lists only Twofold actions, shows their status, and runs the developer's real handler when you choose "Try as agent". It never reads browser agent tools and never makes a network request. It calls your real handlers, so keep it in development only.

This example's browser tests use a test-only flag to turn the overlay on in a production build.

## How the library is linked

The example lists `twofold-ui` as a workspace dependency. Its Vite config also points `twofold-ui` and `twofold-ui/theme.css` at the library source in `src/`, so edits in the library show up immediately without a separate build.

## Tests

Install the browser once:

```bash
pnpm exec playwright install chromium
```

Person tests:

```bash
pnpm test:ui
```

This builds the example, serves it at `http://localhost:4173`, and runs the Playwright person tests and axe. It opens the overlay with its test-only flag and runs an action from it.

WebMCP tests:

```bash
pnpm test:webmcp
```

This runs only on macOS. It starts Chromium with `--enable-features=WebMCP`, lists the search, hair length, BookingForm, contact form, cancel booking and deposit payment tools, searches hairstyles, checks availability, books a free time, reads a taken time error, chooses a hair length, sends a contact message, cancels the demo booking and pays the demo deposit. It is never part of CI.

All browser waits have fixed limits and no test has retries.
