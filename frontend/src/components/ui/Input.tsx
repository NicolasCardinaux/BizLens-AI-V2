import React, { forwardRef } from "react";

export type InputSize = "sm" | "md" | "lg";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  inputSize?: InputSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const sizeStyles: Record<InputSize, string> = {
  sm: "text-xs px-2.5 py-1.5",
  md: "text-sm px-3 py-2",
  lg: "text-base px-4 py-2.5",
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      error,
      inputSize = "md",
      leftIcon,
      rightIcon,
      fullWidth = true,
      className = "",
      id,
      disabled,
      ...props
    },
    ref
  ) => {
    const inputId = id || `input-${Math.random().toString(36).slice(2, 7)}`;

    const baseInput = [
      "block rounded-lg border transition-colors duration-150 outline-none",
      "bg-[var(--dm-input-bg,#fff)] text-[var(--dm-input-text,#0f172a)]",
      "border-[var(--dm-input-border,#cbd5e1)]",
      "placeholder:text-[var(--dm-input-placeholder,#94a3b8)]",
      "focus:ring-2 focus:ring-[var(--color-primary,#4f46e5)] focus:ring-opacity-40 focus:border-[var(--color-primary,#4f46e5)]",
      error
        ? "border-red-500 focus:ring-red-500 focus:border-red-500"
        : "",
      disabled ? "opacity-60 cursor-not-allowed" : "",
      leftIcon ? "pl-9" : "",
      rightIcon ? "pr-9" : "",
      sizeStyles[inputSize],
      fullWidth ? "w-full" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <div className={fullWidth ? "w-full" : "inline-block"}>
        {label && (
          <label
            htmlFor={inputId}
            className="block text-sm font-medium text-[var(--color-text-main)] mb-1"
          >
            {label}
          </label>
        )}

        <div className="relative">
          {leftIcon && (
            <span className="absolute inset-y-0 left-0 flex items-center pl-2.5 text-slate-400 pointer-events-none">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            className={baseInput}
            {...props}
          />
          {rightIcon && (
            <span className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400 pointer-events-none">
              {rightIcon}
            </span>
          )}
        </div>

        {error && (
          <p className="mt-1 text-xs text-red-500">{error}</p>
        )}
        {!error && helperText && (
          <p className="mt-1 text-xs text-slate-400">{helperText}</p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
