import * as React from "react";
import { joinClassNames } from "./classes";

export type ButtonVariant = "primary" | "secondary" | "danger";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
}

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary: "tf-button-primary",
  secondary: "tf-button-secondary",
  danger: "tf-button-danger",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { variant = "primary", type = "button", className, ...rest },
    ref,
  ) {
    return (
      <button
        {...rest}
        ref={ref}
        type={type}
        className={joinClassNames(
          "tf-button",
          VARIANT_CLASSES[variant],
          className,
        )}
      />
    );
  },
);
