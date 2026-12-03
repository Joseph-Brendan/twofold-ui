import {
  type CallToolResult,
  fromJsonSchema,
  McpServer,
} from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import {
  findComponentGuide,
  PACKAGE_VERSION,
  renderComponentGuide,
  renderComponentList,
  renderReplacementSteps,
  renderSetupGuide,
  validComponentNames,
} from "../guide/index.js";

const MAX_COMPONENT_NAME_LENGTH = 64;
const MAX_CURRENT_DESCRIPTION_LENGTH = 1000;
const EMPTY_INPUT = fromJsonSchema({ type: "object", properties: {} });

const COMPONENT_INPUT = fromJsonSchema<{ component: string }>({
  type: "object",
  properties: {
    component: {
      type: "string",
      description: `Component name (${String(MAX_COMPONENT_NAME_LENGTH)} characters or fewer). Valid names: ${validComponentNames()}.`,
    },
  },
  required: ["component"],
});

const REPLACEMENT_INPUT = fromJsonSchema<{
  component: string;
  current: string;
}>({
  type: "object",
  properties: {
    component: {
      type: "string",
      description: `Component name (${String(MAX_COMPONENT_NAME_LENGTH)} characters or fewer). Valid names: ${validComponentNames()}.`,
    },
    current: {
      type: "string",
      description: `A short plain description of the current form or button that this component should replace (${String(MAX_CURRENT_DESCRIPTION_LENGTH)} characters or fewer).`,
    },
  },
  required: ["component", "current"],
});

function textResult(text: string, isError = false): CallToolResult {
  return {
    content: [{ type: "text", text }],
    ...(isError ? { isError: true } : {}),
  };
}

function unknownComponentResult(name: string): CallToolResult {
  return textResult(
    `Unknown component "${name}". Valid names: ${validComponentNames()}.`,
    true,
  );
}

function longComponentResult(): CallToolResult {
  return textResult(
    `Component name is too long. Use ${String(MAX_COMPONENT_NAME_LENGTH)} characters or fewer.`,
    true,
  );
}

function longCurrentResult(): CallToolResult {
  return textResult(
    `Current setup description is too long. Use ${String(MAX_CURRENT_DESCRIPTION_LENGTH)} characters or fewer.`,
    true,
  );
}

export function createMcpServer(): McpServer {
  const server = new McpServer(
    { name: "twofold-ui", version: PACKAGE_VERSION },
    { capabilities: { tools: {} } },
  );

  server.registerTool(
    "twofold_list_components",
    {
      description:
        "Lists every Twofold UI component, what it replaces, and the risk level of each action it creates. Use this first when choosing a component.",
      inputSchema: EMPTY_INPUT,
      annotations: { readOnlyHint: true },
    },
    async () => textResult(renderComponentList()),
  );

  server.registerTool(
    "twofold_get_component_guide",
    {
      description:
        "Returns the full coding-agent guide for one Twofold UI component: what it replaces, its import line, its props, a usage example, and how to connect it to existing logic.",
      inputSchema: COMPONENT_INPUT,
      annotations: { readOnlyHint: true },
    },
    async ({ component }) => {
      if (component.length > MAX_COMPONENT_NAME_LENGTH) {
        return longComponentResult();
      }

      const guide = findComponentGuide(component);

      if (guide === undefined) {
        return unknownComponentResult(component);
      }

      return textResult(renderComponentGuide(guide));
    },
  );

  server.registerTool(
    "twofold_get_setup",
    {
      description:
        "Returns the Twofold UI setup steps: install command, theme import, developer overlay setup, and how to check WebMCP in the browser.",
      inputSchema: EMPTY_INPUT,
      annotations: { readOnlyHint: true },
    },
    async () => textResult(renderSetupGuide()),
  );

  server.registerTool(
    "twofold_get_replacement_steps",
    {
      description:
        "Given a component name and a plain description of what the developer has now, returns the exact steps to replace it without losing existing logic.",
      inputSchema: REPLACEMENT_INPUT,
      annotations: { readOnlyHint: true },
    },
    async ({ component, current }) => {
      if (component.length > MAX_COMPONENT_NAME_LENGTH) {
        return longComponentResult();
      }

      if (current.length > MAX_CURRENT_DESCRIPTION_LENGTH) {
        return longCurrentResult();
      }

      const guide = findComponentGuide(component);

      if (guide === undefined) {
        return unknownComponentResult(component);
      }

      if (current.trim().length === 0) {
        return textResult(
          "Describe what you currently have so the replacement steps can keep your existing logic.",
          true,
        );
      }

      return textResult(renderReplacementSteps(guide, current));
    },
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createMcpServer();
  const transport = new StdioServerTransport();

  transport.onerror = (error) => {
    console.error(`twofold-ui mcp: ${error.message}`);
  };

  await server.connect(transport);
}
