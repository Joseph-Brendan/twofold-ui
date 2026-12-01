import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearRegistry,
  getRegistryActions,
  type RegistryActionEntry,
  removeRegistryAction,
  subscribeRegistry,
  upsertRegistryAction,
} from "./registry";
import { buildSuccessResult } from "./results";

function sampleEntry(
  id: string,
  name: string,
  status: RegistryActionEntry["status"] = "registered",
): RegistryActionEntry {
  return {
    id,
    name,
    description: "Checks free times. Changes nothing.",
    risk: "read",
    fields: [],
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
    status,
    run: async () => buildSuccessResult("Done."),
  };
}

describe("S2.8 internal action registry", () => {
  afterEach(() => {
    clearRegistry();
  });

  it("S2.8 stores, updates, lists, subscribes, and removes registered actions", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeRegistry(listener);

    const first = sampleEntry("inst-1", "check_availability");
    upsertRegistryAction(first);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getRegistryActions()).toEqual([first]);

    const updated = sampleEntry("inst-1", "check_availability", "disabled");
    upsertRegistryAction(updated);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getRegistryActions()[0]?.status).toBe("disabled");

    const runResult = await getRegistryActions()[0]?.run({});
    expect(runResult?.ok).toBe(true);

    removeRegistryAction("missing-id");
    expect(listener).toHaveBeenCalledTimes(2);

    removeRegistryAction("inst-1");
    expect(listener).toHaveBeenCalledTimes(3);
    expect(getRegistryActions()).toEqual([]);

    unsubscribe();
    upsertRegistryAction(first);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
