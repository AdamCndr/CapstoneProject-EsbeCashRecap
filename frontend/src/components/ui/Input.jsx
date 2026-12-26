import { forwardRef } from 'react';
import { focusRing } from './Button';

export const inputCls =
  `w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3.5 py-2.5 text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] transition-colors hover:border-[color:var(--royal-300)] focus:border-[color:var(--royal-500)] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

/**
 * Shared text input component with optional label and error message.
 */
const Input = forwardRef(function Input(
  { label, error, hint, id, className = '', ...props },
  ref
) {
  const inputEl = (
    <input
      ref={ref}
      id={id}
      aria-invalid={props['aria-invalid'] ?? (error ? 'true' : undefined)}
      className={`${inputCls} ${
        error ? 'border-rose-400 focus:border-rose-500 focus-visible:ring-rose-300' : ''
      } ${className}`}
      {...props}
    />
  );

  if (!label && !error && !hint) return inputEl;

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="mb-1.5 block text-xs font-medium text-[var(--text-main)]"
        >
          {label}
        </label>
      )}
      {inputEl}
      {error ? (
        <p className="mt-1 text-xs text-rose-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
});

export default Input;

