# Twofold UI for vibe coders

This guide is for someone who has never coded. You will use a coding tool to add Twofold UI, then use the developer overlay to check the result.

## Words used here

- A coding tool is an app that writes code for you.
- A terminal is the text window in your coding tool where you type commands.
- A package is code someone else built that you add to your project.
- A component is a ready-made piece of a web page.
- A prop is a setting you give a component.
- React is a JavaScript library for building web pages.
- MCP means Model Context Protocol. It is a way for your coding tool to ask a local helper program for instructions and tools. The helper talks over the command's text input and output.
- An agent is an AI assistant that can use tools.
- The developer overlay is a small panel that lists the page actions and lets you run them.

## Step by step

### 1. Open your project

Open your project folder in your coding tool. Find the terminal panel. This is where you will type the commands below.

### 2. Install Twofold UI

Type this command in the terminal:

```bash
pnpm add twofold-ui
```

This command was not run for these docs because the package is not published yet. The release command is shown for version 0.1.0.

### 3. Add the theme

Open the file that starts your app. It is often called `main.tsx` or `index.tsx`. Add this line near the top:

```tsx
import "twofold-ui/theme.css";
```

The theme file controls the default black, white and grey look. You can change its colours later.

### 4. Add the MCP server to your coding tool

The MCP server gives your coding tool the Twofold component guides and prompts. In your coding tool, open its MCP settings and add a local server with this command:

```bash
pnpm exec twofold-ui mcp
```

This command was not run with the published package because 0.1.0 is not published yet. The built local command was tested with a real MCP client over standard input and output.

If your tool asks for a JSON block, use this shape. JSON is a common text format for settings.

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

The command starts the helper in the project folder. The helper does not read or change your files and does not use the network.

### 5. Ask for the prompts

Type this command:

```bash
pnpm exec twofold-ui prompts
```

The command was not run with the published package because 0.1.0 is not published yet. The same prompt pack was checked with the built local command.

Copy the first-time setup prompt into your coding tool. Then copy one component prompt, such as the BookingForm prompt.

### 6. Let the coding tool replace one form

Paste the prompt and wait for the coding tool to finish. Tell it to keep your existing logic. For a booking form, the important handler is `onBook`. For a contact form, the important handler is `onSubmit`.

Ask the coding tool to show you the changed files before you accept them.

### Payments need approval

If you replace a pay button, onPay must open the payment provider's own checkout where the person approves, or charge only after your server confirms approval. An agent must send confirm: true before onPay runs. If onPay returns HandlerFailure.message, write one plain sentence for the person.

### 7. Add the developer overlay

Open your app entry file again. Add the overlay only for development:

```tsx
import { AgentOverlay } from "twofold-ui/overlay";

const overlayEnabled = import.meta.env.DEV;

<AgentOverlay enabled={overlayEnabled} />;
```

The overlay is a separate package entry. A site that does not import it does not download it. The overlay calls your real handlers, so keep it in development only.

### 8. Start your app

Start your app the same way you did before. Open the address in your browser.

### 9. Check the result

Click "Developer tools" in the corner. The panel lists every Twofold action on the page. Click "Try as agent" to run an action with the form values you enter.

If the status says "not supported", the browser does not offer WebMCP. WebMCP is the browser feature that lets an agent use page actions. The page still works for people. The overlay still runs the same actions so you can check them.

### 10. Check with a person

Close the overlay. Use the form with the keyboard. Check that the labels, errors and success message make sense. Then ask the coding tool to run the project tests.

## If something is unclear

Ask your coding tool to read the component guide:

```bash
pnpm exec twofold-ui prompts
```

Paste the matching prompt again and ask the tool to explain each prop before changing code. The full component reference is in `docs/components.md`.
