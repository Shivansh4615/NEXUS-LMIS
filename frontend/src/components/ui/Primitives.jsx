export function Card({ children, className = '', padding = 'p-5' }) {
  return (
    <div
      className={`bg-white border border-nexus-border rounded-lg shadow-card ${padding} ${className}`}
    >
      {children}
    </div>
  );
}

const BADGE_VARIANTS = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  primary: 'bg-blue-50 text-blue-700 border-blue-200',
  intelligence: 'bg-teal-50 text-teal-800 border-teal-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200'
};

export function Badge({ children, variant = 'neutral', className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap ${BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral} ${className}`}
    >
      {children}
    </span>
  );
}

export function Input({ label, id, error, hint, rightElement, className = '', ...props }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-nexus-text mb-1.5">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-nexus-text placeholder:text-slate-400 transition-colors focus:border-nexus-primary focus:outline-none focus:ring-2 focus:ring-nexus-primary/20 disabled:bg-slate-50 ${error ? 'border-nexus-danger' : 'border-nexus-border'} ${rightElement ? 'pr-10' : ''}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-2">{rightElement}</div>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-nexus-danger">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-nexus-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Select({ label, id, options = [], placeholder = 'All', className = '', ...props }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="block text-[11px] font-medium text-nexus-muted uppercase tracking-wide mb-1">
          {label}
        </label>
      )}
      <select
        id={id}
        className="w-full rounded-md border border-nexus-border bg-white px-2.5 py-1.5 text-sm text-nexus-text transition-colors focus:border-nexus-primary focus:outline-none focus:ring-2 focus:ring-nexus-primary/20 disabled:bg-slate-50 disabled:text-slate-400"
        {...props}
      >
        {placeholder !== null && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
