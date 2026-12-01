interface WebMCPRegisteredTool {
  readonly name: string;
  readonly description: string;
  readonly annotations?: {
    readonly readOnlyHint?: boolean;
    readonly consequentialHint?: boolean;
    readonly untrustedContentHint?: boolean;
  };
  readonly inputSchema?: object;
}

interface WebMCPModelContext {
  getTools(): Promise<WebMCPRegisteredTool[]>;
  executeTool(
    tool: WebMCPRegisteredTool,
    inputObject?: Record<string, unknown>,
  ): Promise<string>;
}

interface Document {
  readonly modelContext?: WebMCPModelContext;
}
