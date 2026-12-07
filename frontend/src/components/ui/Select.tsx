import React, { forwardRef } from "react";
import { ChevronDown } from "lucide-react";

export type SelectSize = "sm" | "md" | "lg";

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  label?: string;
  helperText?: string;
  error?: string;
  selectSize?: SelectSize;
  options: SelectOption[];
  placeholder?: string;
  fullWidth?: boolean;
}

const sizeStyles: Record<SelectSize, string> = {
  sm: "text-xs pl-2.5 pr-8 py-1.5",
  md: "text-sm pl-3 pr-9 py-2",
  lg: "text-base pl-4 pr-10 py-2.5",
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      helperText,
      error,
      selectSize = "md",
      options,
      placeholder,
      fullWidth = true,
      className = "",
      id,
      disabled,
      ...props
    },
    ref
  ) => {
    const selectId = id || `select-${Math.random().toString(36).slice(2, 7)}`;

    const baseSelect = [
      "block rounded-lg border appearance-none transition-colors duration-150 outline-none",
      "bg-[var(--dm-input-bg,#fff)] text-[var(--dm-input-text,#0f172a)]",
      "border-[var(--dm-input-border,#cbd5e1)]",
      "focus:ring-2 focus:ring-[var(--color-primary,#4f46e5)] focus:ring-opacity-40 focus:border-[var(--color-primary,#4f46e5)]",
      error ? "border-red-500 focus:ring-red-500 focus:border-red-500" : "",
      disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer",
      sizeStyles[selectSize],
      fullWidth ? "w-full" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <div className={fullWidth ? "w-full" : "inline-block"}>
        {label && (
          <label
            htmlFor={selectId}
            className="block text-sm font-medium text-[var(--color-text-main)] mb-1"
          >
            {label}
          </label>
        )}

        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            className={baseSelect}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((opt) => (
              <option
                key={opt.value}
                value={opt.value}
                disabled={opt.disabled}
              >
                {opt.label}
              </option>
            ))}
          </select>
          <span className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400 pointer-events-none">
            <ChevronDown className="w-4 h-4" />
          </span>
        </div>

        {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        {!error && helperText && (
          <p className="mt-1 text-xs text-slate-400">{helperText}</p>
        )}
      </div>
    );
  }
);

Select.displayName = "Select";
