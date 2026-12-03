import { type CallToolResult, Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it } from "vitest";
import {
  COMPONENT_GUIDES,
  renderComponentGuide,
  renderComponentList,
  renderReplacementSteps,
  renderSetupGuide,
  validComponentNames,
} from "../guide/index";
import { createMcpServer } from "./server";

interface LinkedClient {
  readonly client: Client;
  readonly server: ReturnType<typeof createMcpServer>;
}

const openClients: LinkedClient[] = [];

async function connectClient(): Promise<Client> {
  const server = createMcpServer();
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client(
    { name: "twofold-ui-test", version: "1.0.0" },
    { capabilities: {} },
  );

  await server.connect(serverTransport);
  await client.connect(clientTransport);
  openClients.push({ client, server });
  return client;
}

function readText(result: CallToolResult): string {
  for (const item of result.content) {
    if (item.type === "text") {
      return item.text;
    }
  }
  throw new Error("The tool returned no text.");
}

afterEach(async () => {
  while (openClients.length > 0) {
    const entry = openClients.pop();
    if (entry !== undefined) {
      await entry.client.close();
      await entry.server.close();
    }
  }
});

describe("S9.3 and S9.4 Twofold MCP tools", () => {
  it("S9.3 registers the four read-only tools with clear descriptions", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name).sort();

    expect(names).toEqual([
      "twofold_get_component_guide",
      "twofold_get_replacement_steps",
      "twofold_get_setup",
      "twofold_list_components",
    ]);

    for (const tool of tools) {
      expect(tool.description?.trim().length ?? 0).toBeGreaterThan(20);
      expect(tool.annotations?.readOnlyHint).toBe(true);
    }
  });

  it("S9.4 lists every component from the guide source", async () => {
    const client = await connectClient();
    const result = await client.callTool({
      name: "twofold_list_components",
      arguments: {},
    });

    expect(result.isError ?? false).toBe(false);
    expect(readText(result)).toBe(renderComponentList());
  });

  it("S9.4 returns the exact guide for every component", async () => {
    const client = await connectClient();

    for (const guide of COMPONENT_GUIDES) {
      const result = await client.callTool({
        name: "twofold_get_component_guide",
        arguments: { component: guide.name },
      });

      expect(result.isError ?? false, guide.name).toBe(false);
      expect(readText(result), guide.name).toBe(renderComponentGuide(guide));
    }
  });

  it("S9.4 returns the setup guide", async () => {
    const client = await connectClient();
    const result = await client.callTool({
      name: "twofold_get_setup",
      arguments: {},
    });

    expect(result.isError ?? false).toBe(false);
    expect(readText(result)).toBe(renderSetupGuide());
  });

  it("S9.4 returns exact replacement steps for every component", async () => {
    const client = await connectClient();
    const current = "A React form with local state and a save function.";

    for (const guide of COMPONENT_GUIDES) {
      const result = await client.callTool({
        name: "twofold_get_replacement_steps",
        arguments: { component: guide.name, current },
      });

      expect(result.isError ?? false, guide.name).toBe(false);
      expect(readText(result), guide.name).toBe(
        renderReplacementSteps(guide, current),
      );
    }
  });

  it("S9.3 lists valid names for unknown components and never calls the guide", async () => {
    const client = await connectClient();
    const guide = await client.callTool({
      name: "twofold_get_component_guide",
      arguments: { component: "MissingForm" },
    });
    const replacement = await client.callTool({
      name: "twofold_get_replacement_steps",
      arguments: {
        component: "MissingForm",
        current: "A form with a save button.",
      },
    });

    for (const result of [guide, replacement]) {
      expect(result.isError).toBe(true);
      expect(readText(result)).toContain('Unknown component "MissingForm".');
      expect(readText(result)).toContain(validComponentNames());
    }
  });

  it("S9.3 caps component names and current descriptions without repeating them", async () => {
    const client = await connectClient();
    const longComponent = "x".repeat(65);
    const longCurrent = "x".repeat(1001);

    const componentResult = await client.callTool({
      name: "twofold_get_component_guide",
      arguments: { component: longComponent },
    });
    const currentResult = await client.callTool({
      name: "twofold_get_replacement_steps",
      arguments: { component: "BookingForm", current: longCurrent },
    });

    expect(componentResult.isError).toBe(true);
    expect(currentResult.isError).toBe(true);

    const componentText = readText(componentResult);
    const currentText = readText(currentResult);
    expect(componentText).toBe(
      "Component name is too long. Use 64 characters or fewer.",
    );
    expect(currentText).toBe(
      "Current setup description is too long. Use 1000 characters or fewer.",
    );
    expect(componentText).not.toContain(longComponent);
    expect(currentText).not.toContain(longCurrent);
  });

  it("S9.3 asks for a current setup when replacement input is empty", async () => {
    const client = await connectClient();
    const result = await client.callTool({
      name: "twofold_get_replacement_steps",
      arguments: { component: "BookingForm", current: "   " },
    });

    expect(result.isError).toBe(true);
    expect(readText(result)).toContain(
      "Describe what you currently have so the replacement steps can keep your existing logic.",
    );
  });
});
