import * as React from "react";
import { joinClassNames } from "./classes";
import { FieldFrame, getFieldIds } from "./field-parts";

export interface FieldProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    | "id"
    | "className"
    | "aria-describedby"
    | "aria-invalid"
    | "aria-errormessage"
  > {
  readonly label: React.ReactNode;
  readonly helpText?: React.ReactNode;
  readonly errorText?: React.ReactNode;
  readonly optional?: boolean;
  readonly id?: string;
  readonly className?: string;
  readonly inputClassName?: string;
}

export const Field = React.forwardRef<HTMLInputElement, FieldProps>(
  function Field(
    {
      label,
      helpText,
      errorText,
      optional = false,
      id,
      className,
      inputClassName,
      type,
      ...rest
    },
    ref,
  ) {
    const generatedId = React.useId();
    const fieldId = id ?? generatedId;
    const showHelp = helpText !== undefined && helpText !== null;
    const showError = errorText !== undefined && errorText !== null;
    const ids = getFieldIds(fieldId, showHelp, showError);

    return (
      <FieldFrame
        fieldId={fieldId}
        label={label}
        optional={optional}
        helpText={helpText}
        errorText={errorText}
        helpId={ids.helpId}
        errorId={ids.errorId}
        className={className}
      >
        <input
          {...rest}
          ref={ref}
          id={fieldId}
          type={type ?? "text"}
          className={joinClassNames("tf-input", inputClassName)}
          aria-describedby={ids.describedBy}
          aria-invalid={showError ? true : undefined}
          aria-errormessage={ids.errorId}
        />
      </FieldFrame>
    );
  },
);
