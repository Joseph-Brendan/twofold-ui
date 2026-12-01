import type * as React from "react";
import { joinClassNames } from "./classes";

export interface FieldIds {
  readonly helpId: string | undefined;
  readonly errorId: string | undefined;
  readonly describedBy: string | undefined;
}

export function getFieldIds(
  fieldId: string,
  showHelp: boolean,
  showError: boolean,
): FieldIds {
  const helpId = showHelp ? `${fieldId}-help` : undefined;
  const errorId = showError ? `${fieldId}-error` : undefined;
  const describedBy = [helpId, errorId]
    .filter((part): part is string => part !== undefined)
    .join(" ");

  return {
    helpId,
    errorId,
    describedBy: describedBy.length > 0 ? describedBy : undefined,
  };
}

export interface FieldFrameProps {
  readonly fieldId: string;
  readonly label: React.ReactNode;
  readonly optional: boolean;
  readonly helpText: React.ReactNode;
  readonly errorText: React.ReactNode;
  readonly helpId: string | undefined;
  readonly errorId: string | undefined;
  readonly className: string | undefined;
  readonly children: React.ReactNode;
}

export function FieldFrame({
  fieldId,
  label,
  optional,
  helpText,
  errorText,
  helpId,
  errorId,
  className,
  children,
}: FieldFrameProps) {
  const showHelp = helpText !== undefined && helpText !== null;
  const showError = errorText !== undefined && errorText !== null;

  return (
    <div className={joinClassNames("tf-field", className)}>
      <label className="tf-label" htmlFor={fieldId}>
        {label}
        {optional ? <span className="tf-optional"> (optional)</span> : null}
      </label>
      {children}
      {showHelp ? (
        <p className="tf-help" id={helpId}>
          {helpText}
        </p>
      ) : null}
      {showError ? (
        <p className="tf-field-error" id={errorId}>
          {errorText}
        </p>
      ) : null}
    </div>
  );
}
