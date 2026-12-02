# WebMCP and Twofold UI

## What WebMCP is

WebMCP is a browser feature that lets a web page offer named actions to AI agents. An agent is an AI assistant that can use tools. An action has a name, a plain description, an input shape and a result. A person still uses the normal page. An agent can call the same action directly.

Twofold UI uses WebMCP through the `use-webmcp-tool` package. Each Twofold component registers its actions when the browser supports WebMCP. The component still works for people when the browser does not support it.

## Status on 30 November 2026

WebMCP is a Draft Community Group Report from the W3C Web Machine Learning Community Group. The report says it is not a W3C Standard and is not on the W3C Standards Track.

Chrome runs an origin trial from Chrome 149 through Chrome 156. The trial was approved on the blink-dev list. Chrome's May 2026 intent lists an estimated ship milestone of Chrome 157. The feature can still change.

An origin trial means the browser maker is testing a feature with real sites before a full release. The feature can be behind a flag, can change, and can end. Your site must be ready for the feature to be missing.

Source: https://webmachinelearning.github.io/webmcp/ and https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8/m/OJxuQRP3AAAJ and https://developer.chrome.com/docs/ai/webmcp/updates

## What Twofold UI does with it

- Each action uses the `read`, `change`, `money` or `irreversible` risk level from the component guide.
- Actions use WebMCP annotations. Annotations are hints for the browser and the agent. For example, a read action sets `readOnlyHint: true`. A money or irreversible action sets `consequentialHint: true`.
- The developer overlay reads Twofold's own in-memory action list. It does not read `document.modelContext`, so it works with or without WebMCP.
- The overlay can run the developer's real handler and show the result an agent would get.
- If WebMCP is missing, actions are not registered. The page still works normally, logs nothing to the console, and keeps its fallback attributes. Fallback attributes are the `data-tf-*` values that describe each action in the page HTML.

Source: https://webmachinelearning.github.io/webmcp/ section 3 and 4.2.1 and https://developer.chrome.com/docs/ai/webmcp/secure-tools

## Turn WebMCP on in Chrome for testing

These steps match Chrome 156.0.8078.80, the tested local version on 30 November 2026.

1. Open Chrome.
2. Type `chrome://flags/#enable-webmcp-testing` in the address bar.
3. Set the WebMCP testing flag to Enabled.
4. Click Relaunch.
5. Start your site on `http://localhost` or `https`. WebMCP needs a secure page. It is not available on a plain LAN address or a `file://` page.
6. Open the browser developer tools, then open the Console tab.
7. Run `"modelContext" in document`. The answer is `true` when WebMCP is available.
8. Open the Application tab and choose WebMCP. You can see the page tools and run them there.

If the WebMCP flag is missing in your Chrome build, try `chrome://flags/#enable-experimental-web-platform-features`. Both paths come from the research note. The testing flag was the recommended path.

Source: https://developer.chrome.com/docs/ai/webmcp and https://developer.chrome.com/docs/devtools/application/webmcp and https://developer.chrome.com/docs/ai/webmcp/imperative-api

## What to do when WebMCP is not available

Do nothing special for the page. Twofold UI falls back to normal React forms and buttons. People can still book, pay, search, sign up and cancel. The developer overlay shows each action as "not supported" and can still run it for a developer test.

This is the important promise: a missing agent feature never breaks the page.

## Browser support for Twofold UI

React 18 and later are required. The components work in current browsers that support React. WebMCP actions appear only in browsers with WebMCP switched on. The components render and work without it, including during server rendering.

## Sources

- WebMCP Draft Community Group Report: https://webmachinelearning.github.io/webmcp/
- Chrome WebMCP overview: https://developer.chrome.com/docs/ai/webmcp
- Chrome WebMCP imperative API: https://developer.chrome.com/docs/ai/webmcp/imperative-api
- Chrome WebMCP security guidance: https://developer.chrome.com/docs/ai/webmcp/secure-tools
- Chrome WebMCP updates: https://developer.chrome.com/docs/ai/webmcp/updates
- Chrome DevTools WebMCP panel: https://developer.chrome.com/docs/devtools/application/webmcp
- Blink intent to experiment: https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8/m/OJxuQRP3AAAJ
