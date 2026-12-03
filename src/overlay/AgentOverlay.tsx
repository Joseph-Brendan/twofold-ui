import * as React from "react";
import type { JsonObjectSchema, JsonSchemaProperty } from "../core/fields";
import {
  getRegistryActions,
  type RegistryActionEntry,
  subscribeRegistry,
} from "../core/registry";
import type { ActionResult } from "../core/results";
import type { RiskLevel } from "../core/risk";

export interface AgentOverlayProps {
  readonly enabled: boolean;
  readonly allowInProduction?: boolean;
}

type FieldValue = string | boolean | Readonly<Record<string, string>>;
type FieldValues = Readonly<Record<string, FieldValue>>;

const EMPTY_ACTIONS: readonly RegistryActionEntry[] = [];
const RUNNABLE_STATUSES = new Set<RegistryActionEntry["status"]>([
  "registered",
  "not supported",
  "name already used",
]);

function isProductionBuild(): boolean {
  return (
    typeof process !== "undefined" &&
    process.env !== undefined &&
    process.env.NODE_ENV === "production"
  );
}

const RISK_EXPLANATIONS: Readonly<Record<RiskLevel, string>> = {
  read: "Looks something up and changes nothing.",
  change: "Changes something that can be changed back.",
  money: "Moves money.",
  irreversible: "Cannot be undone.",
};

const OVERLAY_STYLES = `
.tf-overlay {
  position: fixed;
  left: 1rem;
  bottom: 1rem;
  z-index: 1200;
  color: var(--tf-fg, #111111);
  font-family: var(--tf-font, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 0.875rem;
  line-height: 1.5;
}
.tf-overlay .tf-overlay-toggle {
  min-height: 2.5rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--tf-button-bg, #111111);
  border-radius: 0.375rem;
  background: var(--tf-button-bg, #111111);
  color: var(--tf-button-fg, #ffffff);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.tf-overlay .tf-overlay-panel {
  position: fixed;
  top: 1rem;
  right: 1rem;
  width: min(28rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  overflow: auto;
  padding: 1rem;
  border: 2px solid var(--tf-border-strong, #111111);
  border-radius: 0.5rem;
  background: var(--tf-bg, #ffffff);
  color: var(--tf-fg, #111111);
  box-shadow: 0 8px 24px var(--tf-bg-backdrop, rgba(17, 17, 17, 0.55));
}
.tf-overlay .tf-overlay-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-block-end: 0.75rem;
}
.tf-overlay .tf-overlay-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tf-overlay .tf-overlay-item {
  padding: 0.75rem;
  border: 1px solid var(--tf-border, #737373);
  border-radius: 0.25rem;
  background: var(--tf-bg, #ffffff);
}
.tf-overlay .tf-overlay-badge {
  display: inline-block;
  padding: 0 0.5rem;
  border: 1px solid var(--tf-border-strong, #111111);
  border-radius: 0.25rem;
  background: var(--tf-bg-subtle, #f5f5f5);
  color: var(--tf-fg, #111111);
  font-family: var(--tf-font-mono, ui-monospace, monospace);
  font-size: 0.75rem;
}
.tf-overlay .tf-overlay-form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-block-start: 0.75rem;
}
.tf-overlay .tf-overlay-output {
  margin-block-start: 0.75rem;
  padding: 0.75rem;
  border: 1px solid var(--tf-border, #737373);
  border-radius: 0.25rem;
  background: var(--tf-bg-subtle, #f5f5f5);
  color: var(--tf-fg, #111111);
  font-family: var(--tf-font-mono, ui-monospace, monospace);
  font-size: 0.75rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.tf-overlay .tf-button {
  min-height: 2.25rem;
  padding: 0.375rem 0.75rem;
  border: 1px solid var(--tf-border-strong, #111111);
  border-radius: 0.375rem;
  background: var(--tf-button-bg, #111111);
  color: var(--tf-button-fg, #ffffff);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.tf-overlay .tf-button-secondary {
  background: var(--tf-button-secondary-bg, #ffffff);
  color: var(--tf-button-secondary-fg, #111111);
}
.tf-overlay .tf-field,
.tf-overlay .tf-fieldset {
  margin: 0;
  padding: 0;
  border: 0;
}
.tf-overlay .tf-input,
.tf-overlay .tf-select,
.tf-overlay .tf-textarea {
  width: 100%;
  min-height: 2.25rem;
  padding: 0.375rem 0.5rem;
  border: 1px solid var(--tf-border, #737373);
  border-radius: 0.25rem;
  background: var(--tf-bg, #ffffff);
  color: var(--tf-fg, #111111);
  font: inherit;
}
.tf-overlay .tf-checkbox-row {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}
.tf-overlay .tf-checkbox {
  width: 1rem;
  height: 1rem;
  accent-color: var(--tf-button-bg, #111111);
}
.tf-overlay .tf-label {
  font-weight: 600;
}
.tf-overlay .tf-help {
  margin: 0;
  color: var(--tf-fg-muted, #525252);
}
.tf-overlay .tf-legend {
  font-weight: 700;
}
.tf-overlay :focus-visible {
  outline: 2px solid var(--tf-focus-color, #111111);
  outline-offset: 2px;
}
`;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function initialValues(schema: JsonObjectSchema): Record<string, FieldValue> {
  const values: Record<string, FieldValue> = {};
  const required = new Set(schema.required ?? []);

  for (const [name, property] of Object.entries(schema.properties)) {
    if (property.type === "boolean") {
      values[name] = false;
    } else if (property.type === "object") {
      const nested: Record<string, string> = {};
      for (const key of Object.keys(property.properties ?? {})) {
        nested[key] = "";
      }
      values[name] = nested;
    } else if (property.enum !== undefined && required.has(name)) {
      values[name] = property.enum[0] ?? "";
    } else {
      values[name] = "";
    }
  }

  return values;
}

function readNestedValue(
  values: FieldValues,
  name: string,
  key: string,
): string {
  const current = values[name];

  if (!isPlainRecord(current)) {
    return "";
  }

  const value = current[key];
  return typeof value === "string" ? value : "";
}

function buildRawInput(
  schema: JsonObjectSchema,
  values: FieldValues,
): Record<string, unknown> {
  const required = new Set(schema.required ?? []);
  const input: Record<string, unknown> = {};

  for (const [name, property] of Object.entries(schema.properties)) {
    const value = values[name];

    if (property.type === "boolean") {
      input[name] = value === true;
      continue;
    }

    if (property.type === "object") {
      const nested: Record<string, string> = {};
      for (const key of Object.keys(property.properties ?? {})) {
        const nestedValue = readNestedValue(values, name, key);
        if (nestedValue.length > 0) {
          nested[key] = nestedValue;
        }
      }
      if (Object.keys(nested).length > 0 || required.has(name)) {
        input[name] = nested;
      }
      continue;
    }

    const text = typeof value === "string" ? value : "";
    if (text.length > 0 || required.has(name)) {
      input[name] = text;
    }
  }

  return input;
}

function statusExplanation(status: RegistryActionEntry["status"]): string {
  switch (status) {
    case "registered":
      return "Registered with this browser's agent support.";
    case "not supported":
      return "This browser does not offer WebMCP, so agents cannot call this action here. You can still try it below.";
    case "unavailable":
      return "The component says this action is not available right now.";
    case "disabled":
      return "The developer disabled this action.";
    case "name already used":
      return "Another action on this page is using this name.";
    case "invalid name":
      return "The action name is not allowed.";
    case "invalid setup":
      return "The component setup is not valid.";
  }
}

function annotationsText(action: RegistryActionEntry): string {
  return [
    `Read only: ${action.annotations.readOnlyHint ? "yes" : "no"}.`,
    `Consequential: ${action.annotations.consequentialHint === true ? "yes" : "no"}.`,
    `Untrusted content: ${action.annotations.untrustedContentHint === true ? "yes" : "no"}.`,
  ].join(" ");
}

interface ActionRunnerProps {
  readonly action: RegistryActionEntry;
  readonly idPrefix: string;
}

function ActionRunner({ action, idPrefix }: ActionRunnerProps) {
  const canRun = RUNNABLE_STATUSES.has(action.status);
  const cannotRunReason = canRun ? null : statusExplanation(action.status);
  const [values, setValues] = React.useState<Record<string, FieldValue>>(() =>
    initialValues(action.inputSchema),
  );
  const [pending, setPending] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [runError, setRunError] = React.useState<string | null>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const tryRef = React.useRef<HTMLButtonElement>(null);
  const focusTryRef = React.useRef(false);

  React.useEffect(() => {
    if (pending) {
      cancelRef.current?.focus();
    }
  }, [pending]);

  React.useEffect(() => {
    if (!pending && focusTryRef.current) {
      focusTryRef.current = false;
      tryRef.current?.focus();
    }
  }, [pending]);

  const updateValue = (name: string, value: FieldValue) => {
    setValues((current) => ({ ...current, [name]: value }));
  };

  const updateNestedValue = (name: string, key: string, value: string) => {
    setValues((current) => {
      const existing = current[name];
      const nested = isPlainRecord(existing) ? { ...existing } : {};
      nested[key] = value;
      return { ...current, [name]: nested };
    });
  };

  const runAction = async () => {
    if (running || !canRun) {
      return;
    }

    setRunning(true);
    setPending(false);
    setResult(null);
    setRunError(null);

    try {
      const outcome = await action.run(
        buildRawInput(action.inputSchema, values),
      );
      setResult(outcome);
    } catch {
      setRunError("The action could not run.");
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (running || !canRun) {
      return;
    }

    if (
      (action.risk === "money" || action.risk === "irreversible") &&
      !pending
    ) {
      setPending(true);
      return;
    }

    void runAction();
  };

  const cancelPending = () => {
    focusTryRef.current = true;
    setPending(false);
  };

  const confirmText =
    action.handlerName !== undefined
      ? `Yes, call your real ${action.handlerName}`
      : "Yes, call your real handler";
  const required = new Set(action.inputSchema.required ?? []);
  const properties = Object.entries(action.inputSchema.properties);

  const renderProperty = (
    name: string,
    property: JsonSchemaProperty,
    parentId: string,
    isRequired: boolean,
    nestedIn: string | undefined,
  ): React.ReactNode => {
    const fieldId = `${parentId}-${name}`;
    const label =
      property.description.trim().length > 0 ? property.description : name;

    if (property.type === "object") {
      return (
        <fieldset className="tf-fieldset" key={name}>
          <legend className="tf-legend">
            {label} ({name}){isRequired ? " (required)" : ""}
          </legend>
          {Object.entries(property.properties ?? {}).map(([key, nested]) =>
            renderProperty(key, nested, fieldId, false, nestedIn ?? name),
          )}
        </fieldset>
      );
    }

    if (property.type === "boolean") {
      return (
        <div className="tf-checkbox-row" key={name}>
          <input
            id={fieldId}
            className="tf-checkbox"
            type="checkbox"
            checked={values[name] === true}
            onChange={(event) => {
              updateValue(name, event.target.checked);
            }}
            disabled={running}
          />
          <label className="tf-label" htmlFor={fieldId}>
            {label} ({name}){isRequired ? " (required)" : ""}
          </label>
        </div>
      );
    }

    const current =
      nestedIn === undefined && typeof values[name] === "string"
        ? values[name]
        : "";
    const nestedValue =
      nestedIn !== undefined ? readNestedValue(values, nestedIn, name) : "";
    const selectedValue = nestedIn === undefined ? current : nestedValue;

    if (property.enum !== undefined) {
      return (
        <div className="tf-field" key={name}>
          <label className="tf-label" htmlFor={fieldId}>
            {label} ({name}){isRequired ? " (required)" : ""}
          </label>
          <select
            id={fieldId}
            className="tf-select"
            value={selectedValue}
            onChange={(event) => {
              if (nestedIn === undefined) {
                updateValue(name, event.target.value);
              } else {
                updateNestedValue(nestedIn, name, event.target.value);
              }
            }}
            disabled={running}
          >
            {!isRequired ? (
              <option className="tf-overlay-option" value="">
                Choose...
              </option>
            ) : null}
            {property.enum.map((choice) => (
              <option className="tf-overlay-option" value={choice} key={choice}>
                {choice}
              </option>
            ))}
          </select>
        </div>
      );
    }

    return (
      <div className="tf-field" key={name}>
        <label className="tf-label" htmlFor={fieldId}>
          {label} ({name}){isRequired ? " (required)" : ""}
        </label>
        <input
          id={fieldId}
          className="tf-input"
          type="text"
          value={selectedValue}
          onChange={(event) => {
            if (nestedIn === undefined) {
              updateValue(name, event.target.value);
            } else {
              updateNestedValue(nestedIn, name, event.target.value);
            }
          }}
          disabled={running}
        />
      </div>
    );
  };

  return (
    <form className="tf-overlay-form" noValidate onSubmit={handleSubmit}>
      <h4 className="tf-label">Inputs</h4>
      {properties.length === 0 ? (
        <p className="tf-help">This action takes no inputs.</p>
      ) : (
        properties.map(([name, property]) =>
          renderProperty(
            name,
            property,
            `${idPrefix}-${name}`,
            required.has(name),
            undefined,
          ),
        )
      )}

      {!canRun ? (
        <p className="tf-help">
          This action cannot be run from the overlay. {cannotRunReason}
        </p>
      ) : null}

      {pending ? (
        <div className="tf-overlay-form">
          <p className="tf-help">This calls your real handler on the page.</p>
          <div className="tf-overlay-header">
            <button
              ref={cancelRef}
              className="tf-button tf-button-secondary"
              type="button"
              onClick={cancelPending}
            >
              Cancel
            </button>
            <button
              className="tf-button"
              type="button"
              onClick={() => {
                void runAction();
              }}
              disabled={running || !canRun}
            >
              {confirmText}
            </button>
          </div>
        </div>
      ) : (
        <div className="tf-overlay-header">
          <button
            ref={tryRef}
            className="tf-button"
            type="submit"
            disabled={running || !canRun}
          >
            {running ? "Running..." : "Try as agent"}
          </button>
        </div>
      )}

      {runError !== null ? <p className="tf-help">{runError}</p> : null}
      {result !== null ? (
        <>
          <p className="tf-label">
            {result.ok
              ? "Success. This is the result an agent would get."
              : "Error. This is the result an agent would get."}
          </p>
          <pre className="tf-overlay-output" aria-live="polite">
            {JSON.stringify(result, null, 2)}
          </pre>
        </>
      ) : null}
    </form>
  );
}

export function AgentOverlay({
  enabled,
  allowInProduction = false,
}: AgentOverlayProps) {
  const actions = React.useSyncExternalStore(
    subscribeRegistry,
    getRegistryActions,
    () => EMPTY_ACTIONS,
  );
  const [mounted, setMounted] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const toggleRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLElement>(null);
  const focusToggleRef = React.useRef(false);
  const panelId = React.useId();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (open) {
      panelRef.current?.focus();
    }
  }, [open]);

  React.useEffect(() => {
    if (!open && focusToggleRef.current) {
      focusToggleRef.current = false;
      toggleRef.current?.focus();
    }
  }, [open]);

  React.useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        focusToggleRef.current = true;
        setOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!enabled || !mounted || (isProductionBuild() && !allowInProduction)) {
    return null;
  }

  const orderedActions = [...actions].sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  const hasUnsupported = orderedActions.some(
    (action) => action.status === "not supported",
  );

  const closePanel = () => {
    focusToggleRef.current = true;
    setOpen(false);
  };

  return (
    <div className="tf-overlay">
      <style className="tf-overlay-style">{OVERLAY_STYLES}</style>
      <button
        ref={toggleRef}
        className="tf-overlay-toggle"
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (open) {
            closePanel();
          } else {
            setOpen(true);
          }
        }}
      >
        Developer tools
      </button>

      {open ? (
        <section
          ref={panelRef}
          id={panelId}
          className="tf-overlay-panel"
          aria-label="Developer overlay"
          tabIndex={-1}
        >
          <div className="tf-overlay-header">
            <h2 className="tf-heading">Developer overlay</h2>
            <button
              className="tf-button tf-button-secondary"
              type="button"
              onClick={closePanel}
            >
              Close developer overlay
            </button>
          </div>

          <p className="tf-help">
            An action is one job an agent can do on this page, such as search,
            book or cancel. This panel reads only Twofold's own action list. It
            does not read the browser's agent tools, so it works in every
            browser.
          </p>

          <h3 className="tf-label">What the risk levels mean</h3>
          <ul className="tf-overlay-list">
            {Object.entries(RISK_EXPLANATIONS).map(([risk, explanation]) => (
              <li className="tf-help" key={risk}>
                <span className="tf-overlay-badge">{risk}</span> {explanation}
              </li>
            ))}
          </ul>

          <h3 className="tf-label">If agent support is missing</h3>
          <p className="tf-help">
            Some browsers do not offer WebMCP. The page still works for people.
            You can use this panel to run the same actions and see the results
            an agent would see.
          </p>

          {hasUnsupported ? (
            <p className="tf-help">
              This browser does not offer WebMCP, so agents cannot call these
              actions here. You can still try each action below.
            </p>
          ) : null}

          {orderedActions.length === 0 ? (
            <p className="tf-help">No Twofold actions are on this page yet.</p>
          ) : (
            <ul className="tf-overlay-list">
              {orderedActions.map((action) => (
                <li className="tf-overlay-item" key={action.id}>
                  <h3 className="tf-label">{action.name}</h3>
                  <p className="tf-help">{action.description}</p>
                  <p className="tf-help">
                    <span className="tf-overlay-badge">
                      Risk: {action.risk}
                    </span>{" "}
                    {RISK_EXPLANATIONS[action.risk]}
                  </p>
                  <p className="tf-help">
                    <span className="tf-overlay-badge">
                      Status: {action.status}
                    </span>{" "}
                    {statusExplanation(action.status)}
                  </p>
                  <p className="tf-help">{annotationsText(action)}</p>
                  <ActionRunner
                    action={action}
                    idPrefix={`${panelId}-${action.id}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
