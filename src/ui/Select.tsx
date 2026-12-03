import * as React from "react";
import { joinClassNames } from "./classes";
import { FieldFrame, getFieldIds } from "./field-parts";

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface SelectProps
  extends Omit<
    React.SelectHTMLAttributes<HTMLSelectElement>,
    | "id"
    | "className"
    | "children"
    | "aria-describedby"
    | "aria-invalid"
    | "aria-errormessage"
  > {
  readonly label: React.ReactNode;
  readonly options: readonly SelectOption[];
  readonly placeholder?: string;
  readonly helpText?: React.ReactNode;
  readonly errorText?: React.ReactNode;
  readonly optional?: boolean;
  readonly id?: string;
  readonly className?: string;
  readonly selectClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      label,
      options,
      placeholder,
      helpText,
      errorText,
      optional = false,
      id,
      className,
      selectClassName,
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
        <select
          {...rest}
          ref={ref}
          id={fieldId}
          className={joinClassNames("tf-select", selectClassName)}
          aria-describedby={ids.describedBy}
          aria-invalid={showError ? true : undefined}
          aria-errormessage={ids.errorId}
        >
          {placeholder !== undefined ? (
            <option className="tf-option" value="">
              {placeholder}
            </option>
          ) : null}
          {options.map((option) => (
            <option
              className="tf-option"
              key={option.value}
              value={option.value}
              disabled={option.disabled === true}
            >
              {option.label}
            </option>
          ))}
        </select>
      </FieldFrame>
    );
  },
);
