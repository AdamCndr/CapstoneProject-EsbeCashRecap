export const focusRing =
  'outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)]';

const VARIANTS = {
  primary:
    'bg-[var(--royal-600)] text-white shadow-[var(--shadow-btn-primary)] hover:bg-[var(--royal-700)]',
  secondary:
    'border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-main)] hover:bg-[var(--surface-muted)]',
  ghost:
    'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-main)]',
  danger:
    'bg-rose-600 text-white hover:bg-rose-700'
};

/**
 * Shared button component with consistent focus ring and variants.
 */
export default function Button({
  variant = 'primary',
  type = 'button',
  className = '',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${VARIANTS[variant] || VARIANTS.primary} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

