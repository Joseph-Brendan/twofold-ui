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

This builds the example, serves it at `http://localhost:4173`, and runs the Playwright person tests and axe.

WebMCP tests:

```bash
pnpm test:webmcp
```

This runs only on macOS. It starts Chromium with `--enable-features=WebMCP`, lists the search, hair length, BookingForm, contact form, cancel booking and deposit payment tools, searches hairstyles, checks availability, books a free time, reads a taken time error, chooses a hair length, sends a contact message, cancels the demo booking and pays the demo deposit. It is never part of CI.

All browser waits have fixed limits and no test has retries.
