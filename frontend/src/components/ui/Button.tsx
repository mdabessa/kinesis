import { forwardRef, type ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "icon";
export type ButtonSize = "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-dark-primary text-dark-on-primary border border-transparent hover:brightness-105 active:brightness-95",
  secondary:
    "bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:bg-dark-surface-bright active:bg-dark-surface-container",
  ghost:
    "bg-transparent text-dark-on-surface-variant border border-transparent hover:bg-dark-surface-container hover:text-dark-on-surface active:bg-dark-surface-container-high",
  destructive:
    "bg-dark-error-container text-dark-on-error-container border border-transparent hover:brightness-110 active:brightness-95",
  icon:
    "bg-transparent text-dark-on-surface border border-transparent hover:bg-dark-surface-container active:bg-dark-surface-container-high px-0",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-11 px-gutter-lg text-label-lg",
  lg: "min-h-12 px-gutter-lg text-label-lg",
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-11 min-w-11 w-11 h-11 p-0",
  lg: "min-h-12 min-w-12 w-12 h-12 p-0",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    fullWidth = false,
    type = "button",
    className = "",
    children,
    ...rest
  },
  ref,
) {
  const sizeClass = variant === "icon" ? ICON_SIZE_CLASSES[size] : SIZE_CLASSES[size];
  const widthClass = fullWidth && variant !== "icon" ? "w-full" : "";

  return (
    <button
      ref={ref}
      type={type}
      className={[
        "inline-flex items-center justify-center gap-gutter-sm rounded-md font-label",
        "transition-[background-color,transform,opacity] duration-tap-feedback ease-tap-feedback",
        "active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary",
        VARIANT_CLASSES[variant],
        sizeClass,
        widthClass,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </button>
  );
});
