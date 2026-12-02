# Twofold UI

Twofold UI is an open-source React component library where each component works normally for people and offers its actions to visiting AI agents as named WebMCP tools. This project is currently under construction and is not yet ready for production use.

## Developer overlay

The developer overlay is a separate entry. Importing it does not add it to the main component bundle.

```tsx
import { AgentOverlay } from "twofold-ui/overlay";

const overlayEnabled =
  import.meta.env.DEV ||
  new URLSearchParams(window.location.search).has("overlay");

export function App() {
  return (
    <>
      {/* Your components */}
      <AgentOverlay enabled={overlayEnabled} />
    </>
  );
}
```

The overlay lists every Twofold action on the page, shows its status and inputs, and runs the developer's real handler when you choose "Try as agent". It reads only Twofold's internal action list, so it works with or without browser agent support and never makes a network request.
