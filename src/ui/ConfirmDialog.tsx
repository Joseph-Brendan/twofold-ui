import * as React from "react";
import { Button } from "./Button";
import { joinClassNames } from "./classes";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export type ConfirmDialogVariant = "danger" | "primary";

export interface ConfirmDialogProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    | "title"
    | "className"
    | "role"
    | "aria-modal"
    | "aria-labelledby"
    | "aria-describedby"
    | "tabIndex"
    | "onCancel"
    | "onConfirm"
  > {
  readonly open: boolean;
  readonly title: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly cancelLabel?: string;
  readonly confirmLabel: string;
  readonly busy?: boolean;
  readonly busyLabel?: string;
  readonly confirmVariant?: ConfirmDialogVariant;
  readonly className?: string;
  readonly backdropClassName?: string;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

function getFocusableElements(container: HTMLElement): readonly HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
}

function assignRef<T>(
  node: T | null,
  localRef: React.RefObject<T | null>,
  forwardedRef: React.ForwardedRef<T>,
): void {
  localRef.current = node;

  if (typeof forwardedRef === "function") {
    forwardedRef(node);
    return;
  }

  if (forwardedRef !== null) {
    forwardedRef.current = node;
  }
}

export const ConfirmDialog = React.forwardRef<
  HTMLDivElement,
  ConfirmDialogProps
>(function ConfirmDialog(
  {
    open,
    title,
    description,
    cancelLabel = "Cancel",
    confirmLabel,
    busy = false,
    busyLabel = "Working...",
    confirmVariant = "danger",
    className,
    backdropClassName,
    onCancel,
    onConfirm,
    ...rest
  },
  ref,
) {
  const titleId = React.useId();
  const descriptionId = React.useId();
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const onCancelRef = React.useRef(onCancel);

  React.useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  React.useEffect(() => {
    if (!open) {
      return;
    }

    const dialog = dialogRef.current;
    const previous = document.activeElement;
    previousFocusRef.current =
      previous instanceof HTMLElement ? previous : null;

    const cancel = cancelRef.current;

    if (cancel !== null && !cancel.disabled) {
      cancel.focus();
    } else {
      dialog?.focus();
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancelRef.current();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const currentDialog = dialogRef.current;

      if (currentDialog === null) {
        return;
      }

      const focusable = getFocusableElements(currentDialog);

      if (focusable.length === 0) {
        event.preventDefault();
        currentDialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (first === undefined || last === undefined) {
        return;
      }

      const active = document.activeElement;
      const activeIsInside =
        active instanceof Node && currentDialog.contains(active);

      if (event.shiftKey) {
        if (!activeIsInside || active === first) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (!activeIsInside || active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function handleFocusIn(event: FocusEvent): void {
      const currentDialog = dialogRef.current;

      if (currentDialog === null) {
        return;
      }

      const target = event.target;

      if (!(target instanceof Node)) {
        return;
      }

      if (currentDialog.contains(target)) {
        return;
      }

      const focusable = getFocusableElements(currentDialog);
      const fallback = focusable[0] ?? cancelRef.current ?? currentDialog;
      fallback.focus();
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);

      const previousFocus = previousFocusRef.current;
      previousFocusRef.current = null;

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const hasDescription = description !== undefined && description !== null;

  return (
    <div className={joinClassNames("tf-dialog-backdrop", backdropClassName)}>
      <div
        {...rest}
        ref={(node) => {
          assignRef(node, dialogRef, ref);
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hasDescription ? descriptionId : undefined}
        aria-busy={busy ? true : undefined}
        tabIndex={-1}
        className={joinClassNames("tf-dialog", className)}
      >
        <h2 className="tf-dialog-title" id={titleId}>
          {title}
        </h2>
        {hasDescription ? (
          <div className="tf-dialog-body" id={descriptionId}>
            {description}
          </div>
        ) : null}
        <div className="tf-dialog-actions">
          <Button
            ref={cancelRef}
            variant="secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} disabled={busy}>
            {busy ? busyLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
});
