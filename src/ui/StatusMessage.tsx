import * as React from "react";
import { joinClassNames } from "./classes";

export type StatusTone = "neutral" | "success" | "error" | "unavailable";

export interface StatusMessageProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    "role" | "aria-live" | "aria-atomic"
  > {
  readonly tone?: StatusTone;
}

const TONE_CLASSES: Readonly<Record<StatusTone, string | undefined>> = {
  neutral: undefined,
  success: "tf-success",
  error: "tf-error",
  unavailable: "tf-unavailable-note",
};

export const StatusMessage = React.forwardRef<
  HTMLDivElement,
  StatusMessageProps
>(function StatusMessage({ tone = "neutral", className, ...rest }, ref) {
  return (
    <div
      {...rest}
      ref={ref}
      className={joinClassNames(
        "tf-status",
        "tf-live-region",
        TONE_CLASSES[tone],
        className,
      )}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    />
  );
});
