import type {
  InputHTMLAttributes,
  ButtonHTMLAttributes,
} from "react";

type FieldProps =
  InputHTMLAttributes<HTMLInputElement> & {
    label: string;
    error?: string;
  };

export function FormField({
  label,
  error,
  id,
  ...props
}: FieldProps) {
  const fieldId = id ?? props.name;

  return (
    <div className="space-y-2">
      <label
        htmlFor={fieldId}
        className="block text-sm font-medium"
      >
        {label}
      </label>

      <input
        {...props}
        id={fieldId}
        aria-invalid={Boolean(error)}
        aria-describedby={
          error ? `${fieldId}-error` : undefined
        }
        className="w-full rounded-lg border border-border bg-white px-3 py-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
      />

      {error && (
        <p
          id={`${fieldId}-error`}
          className="text-sm text-danger"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export function PrimaryButton({
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="w-full rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function ErrorAlert({
  message,
}: {
  message: string;
}) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger"
    >
      {message}
    </div>
  );
}