const VALID_WEB_MCP_NAME = /^[A-Za-z0-9_.-]{1,128}$/;

export interface FakeToolAnnotations {
  readonly readOnlyHint?: boolean;
  readonly untrustedContentHint?: boolean;
  readonly consequentialHint?: boolean;
  readonly debugging?: boolean;
}

export interface FakeToolExecuteOptions {
  readonly signal: AbortSignal;
}

export interface FakeModelContextTool {
  readonly name: string;
  readonly title?: string;
  readonly description: string;
  readonly inputSchema?: object;
  readonly outputSchema?: object;
  readonly annotations?: FakeToolAnnotations;
  readonly execute: (
    inputObject: Record<string, unknown>,
    options: FakeToolExecuteOptions,
  ) => unknown;
}

export interface FakeRegisterToolOptions {
  readonly signal?: AbortSignal;
  readonly exposedTo?: readonly string[];
}

export interface FakeExecuteToolOptions {
  readonly signal?: AbortSignal;
}

export interface RegisteredToolSnapshot {
  readonly __registrationId: number;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly origin: string;
  readonly inputSchema?: object;
  readonly outputSchema?: object;
  readonly annotations?: FakeToolAnnotations;
}

interface StoredToolEntry {
  readonly id: number;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: object | undefined;
  readonly outputSchema: object | undefined;
  readonly annotations: FakeToolAnnotations | undefined;
  readonly execute: (
    inputObject: Record<string, unknown>,
    options: FakeToolExecuteOptions,
  ) => unknown;
}

function createDomError(message: string, name: string): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

function cloneSchema(schema: object): object {
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
    throw new TypeError("Schema must be a plain JSON-serializable object.");
  }
  const serialized = JSON.stringify(schema);
  if (serialized === undefined) {
    throw new TypeError("Schema could not be serialized to JSON.");
  }
  const parsed: unknown = JSON.parse(serialized);
  if (typeof parsed !== "object" || parsed === null) {
    throw new TypeError("Schema did not parse back to an object.");
  }
  return parsed;
}

export class FakeModelContext extends EventTarget {
  public ontoolchange: ((this: FakeModelContext, ev: Event) => unknown) | null =
    null;
  public ontoolactivated:
    | ((this: FakeModelContext, ev: Event & { toolName: string }) => unknown)
    | null = null;
  public ontoolcancel:
    | ((this: FakeModelContext, ev: Event & { toolName: string }) => unknown)
    | null = null;

  private nextId = 1;
  private readonly toolsById = new Map<number, StoredToolEntry>();
  private readonly rawReturns: unknown[] = [];

  public getRawReturns(): readonly unknown[] {
    return [...this.rawReturns];
  }

  private emitToolChange(): void {
    const event = new Event("toolchange");
    this.ontoolchange?.call(this, event);
    this.dispatchEvent(event);
  }

  private emitToolActivated(toolName: string): void {
    const event = Object.assign(new Event("toolactivated"), { toolName });
    this.ontoolactivated?.call(this, event);
    this.dispatchEvent(event);
  }

  private emitToolCancel(toolName: string): void {
    const event = Object.assign(new Event("toolcancel"), { toolName });
    this.ontoolcancel?.call(this, event);
    this.dispatchEvent(event);
  }

  public async registerTool(
    tool: FakeModelContextTool,
    options?: FakeRegisterToolOptions,
  ): Promise<void> {
    if (options?.signal?.aborted) {
      throw (
        options.signal.reason ??
        createDomError("Tool registration was aborted.", "AbortError")
      );
    }

    if (
      !VALID_WEB_MCP_NAME.test(tool.name) ||
      typeof tool.description !== "string" ||
      tool.description.length === 0
    ) {
      throw createDomError(
        "Invalid tool name or empty description.",
        "InvalidStateError",
      );
    }

    for (const existing of this.toolsById.values()) {
      if (existing.name === tool.name) {
        throw createDomError(
          `A tool named '${tool.name}' is already registered.`,
          "InvalidStateError",
        );
      }
    }

    const clonedInput =
      tool.inputSchema !== undefined
        ? cloneSchema(tool.inputSchema)
        : undefined;
    const clonedOutput =
      tool.outputSchema !== undefined
        ? cloneSchema(tool.outputSchema)
        : undefined;
    const clonedAnnotations = tool.annotations
      ? { ...tool.annotations }
      : undefined;

    const id = this.nextId;
    this.nextId += 1;

    const entry: StoredToolEntry = {
      id,
      name: tool.name,
      title: tool.title ?? "",
      description: tool.description,
      inputSchema: clonedInput,
      outputSchema: clonedOutput,
      annotations: clonedAnnotations,
      execute: (
        inputObj: Record<string, unknown>,
        execOpts: FakeToolExecuteOptions,
      ) => tool.execute(inputObj, execOpts),
    };

    this.toolsById.set(id, entry);

    if (options?.signal) {
      options.signal.addEventListener(
        "abort",
        () => {
          if (this.toolsById.delete(id)) {
            this.emitToolChange();
          }
        },
        { once: true },
      );
    }

    this.emitToolChange();
  }

  public async getTools(): Promise<RegisteredToolSnapshot[]> {
    const snapshots: RegisteredToolSnapshot[] = [];
    for (const entry of this.toolsById.values()) {
      const snapshot: RegisteredToolSnapshot = {
        __registrationId: entry.id,
        name: entry.name,
        title: entry.title,
        description: entry.description,
        origin: "http://localhost",
        ...(entry.inputSchema !== undefined
          ? { inputSchema: cloneSchema(entry.inputSchema) }
          : {}),
        ...(entry.outputSchema !== undefined
          ? { outputSchema: cloneSchema(entry.outputSchema) }
          : {}),
        ...(entry.annotations !== undefined
          ? { annotations: { ...entry.annotations } }
          : {}),
      };
      snapshots.push(snapshot);
    }

    snapshots.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    return snapshots;
  }

  public async executeTool(
    tool: RegisteredToolSnapshot,
    inputObject: Record<string, unknown> = {},
    options?: FakeExecuteToolOptions,
  ): Promise<string> {
    const entry = this.toolsById.get(tool.__registrationId);

    if (entry === undefined) {
      throw createDomError(
        `Tool '${tool.name}' is not registered.`,
        "NotFoundError",
      );
    }

    if (
      typeof inputObject !== "object" ||
      inputObject === null ||
      Array.isArray(inputObject)
    ) {
      throw createDomError(
        "Tool input could not be parsed as an object.",
        "DataError",
      );
    }

    const execController = new AbortController();
    if (options?.signal) {
      if (options.signal.aborted) {
        this.emitToolCancel(entry.name);
        throw createDomError("Tool execution was aborted.", "AbortError");
      }
      options.signal.addEventListener(
        "abort",
        () => {
          execController.abort(options.signal?.reason);
          this.emitToolCancel(entry.name);
        },
        { once: true },
      );
    }

    this.emitToolActivated(entry.name);

    let rawResult: unknown;
    try {
      rawResult = await entry.execute(
        { ...inputObject },
        { signal: execController.signal },
      );
    } catch {
      if (execController.signal.aborted) {
        throw createDomError("Tool execution was aborted.", "AbortError");
      }
      throw createDomError("Tool execution rejected.", "OperationError");
    }

    this.rawReturns.push(rawResult);

    let serialized: string | undefined;
    try {
      serialized = JSON.stringify(rawResult);
    } catch {
      throw createDomError(
        "Tool result could not be serialized to JSON.",
        "OperationError",
      );
    }

    if (serialized === undefined) {
      throw createDomError(
        "Tool result could not be serialized to JSON.",
        "OperationError",
      );
    }

    return serialized;
  }
}

export interface InstalledFakeModelContext {
  readonly modelContext: FakeModelContext;
  readonly uninstall: () => void;
}

export interface ParsedToolEnvelope {
  readonly isError: boolean;
  readonly text: string;
  readonly result: unknown;
}

export function parseToolEnvelope(rawJson: string): ParsedToolEnvelope {
  const outer: unknown = JSON.parse(rawJson);
  if (
    typeof outer !== "object" ||
    outer === null ||
    !("content" in outer) ||
    !Array.isArray(outer.content)
  ) {
    throw new Error("Expected MCP envelope with content array.");
  }
  const firstItem: unknown = outer.content[0];
  const text =
    typeof firstItem === "object" &&
    firstItem !== null &&
    "text" in firstItem &&
    typeof firstItem.text === "string"
      ? firstItem.text
      : "";
  const isError = "isError" in outer && outer.isError === true;
  const result: unknown = text.length > 0 ? JSON.parse(text) : null;
  return { isError, text, result };
}

export function installFakeModelContext(options?: {
  readonly blockPermissionsPolicy?: boolean;
}): InstalledFakeModelContext {
  const modelContext = new FakeModelContext();
  if (options?.blockPermissionsPolicy === true) {
    modelContext.registerTool = async () => {
      throw createDomError(
        "WebMCP is blocked by Permissions Policy.",
        "NotAllowedError",
      );
    };
  }
  Object.defineProperty(document, "modelContext", {
    value: modelContext,
    configurable: true,
    writable: true,
  });

  return {
    modelContext,
    uninstall() {
      Reflect.deleteProperty(document, "modelContext");
    },
  };
}
