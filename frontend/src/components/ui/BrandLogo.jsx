export function BrandLogo({ collapsed = false, theme = 'dark' }) {
  const titleColor = theme === 'dark' ? 'text-white' : 'text-nexus-text';
  const subColor = theme === 'dark' ? 'text-slate-400' : 'text-nexus-muted';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#2563EB" />
        <rect x="7" y="17" width="4" height="8" rx="1.2" fill="#E0E7FF" />
        <rect x="14" y="11" width="4" height="14" rx="1.2" fill="#FFFFFF" />
        <rect x="21" y="7" width="4" height="18" rx="1.2" fill="#5EEAD4" />
        <path
          d="M9 14L16 9L23 5.5"
          stroke="#5EEAD4"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!collapsed && (
        <div className="leading-tight min-w-0">
          <div className={`text-sm font-bold tracking-tight ${titleColor}`}>NEXUS LMIS</div>
          <div className={`text-[10px] font-medium tracking-wide uppercase truncate ${subColor}`}>
            Workforce Intelligence
          </div>
        </div>
      )}
    </div>
  );
}
