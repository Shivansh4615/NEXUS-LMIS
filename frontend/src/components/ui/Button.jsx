import { Loader2 } from 'lucide-react';

const VARIANT_CLASSES = {
  primary: 'bg-nexus-primary text-white hover:bg-nexus-primary-hover border border-transparent shadow-sm',
  secondary: 'bg-white text-nexus-text border border-nexus-border hover:bg-slate-50 shadow-sm',
  intelligence: 'bg-nexus-intelligence text-white hover:bg-teal-700 border border-transparent shadow-sm',
  ghost: 'bg-transparent text-nexus-muted hover:bg-slate-100 hover:text-nexus-text border border-transparent',
  danger: 'bg-nexus-danger text-white hover:bg-red-700 border border-transparent shadow-sm'
};

const SIZE_CLASSES = {
  sm: 'px-2.5 py-1.5 text-xs gap-1.5',
  md: 'px-3.5 py-2 text-sm gap-2',
  lg: 'px-4 py-2.5 text-sm gap-2'
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  type = 'button',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-md font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary} ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}
