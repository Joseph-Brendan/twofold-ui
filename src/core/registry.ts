import type { RegistryActionStatus } from "./describe";
import type { FieldDefinition, JsonObjectSchema } from "./fields";
import type { ActionResult } from "./results";
import type { RiskLevel, ToolAnnotations } from "./risk";

export interface RegistryActionEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly risk: RiskLevel;
  readonly fields: readonly FieldDefinition[];
  readonly inputSchema: JsonObjectSchema;
  readonly annotations: ToolAnnotations;
  readonly status: RegistryActionStatus;
  readonly handlerName?: string;
  readonly run: (rawInput: unknown) => Promise<ActionResult>;
}

const actionsById = new Map<string, RegistryActionEntry>();
const listeners = new Set<() => void>();
let cachedSnapshot: readonly RegistryActionEntry[] = [];

function refreshSnapshotAndNotify(): void {
  cachedSnapshot = Array.from(actionsById.values());
  for (const listener of listeners) {
    listener();
  }
}

export function upsertRegistryAction(entry: RegistryActionEntry): void {
  actionsById.set(entry.id, entry);
  refreshSnapshotAndNotify();
}

export function removeRegistryAction(id: string): void {
  if (actionsById.delete(id)) {
    refreshSnapshotAndNotify();
  }
}

export function getRegistryActions(): readonly RegistryActionEntry[] {
  return cachedSnapshot;
}

export function subscribeRegistry(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearRegistry(): void {
  actionsById.clear();
  cachedSnapshot = [];
}
