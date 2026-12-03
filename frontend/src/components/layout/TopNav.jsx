import { Link } from 'react-router-dom';
import { LogOut, Menu, ShieldCheck } from 'lucide-react';

export default function TopNav({ onMenuClick, apiStatus }) {
  const statusStyles = {
    online: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    offline: 'bg-amber-50 text-amber-800 border-amber-200',
    checking: 'bg-slate-100 text-slate-600 border-slate-200'
  };

  const statusLabel = {
    online: 'API Gateway: Online',
    offline: 'API Gateway: Unreachable',
    checking: 'API Gateway: Checking...'
  };

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-sm font-semibold text-slate-900 sm:text-base">
            National Labour Market Intelligence
          </h1>
          <p className="hidden text-xs text-slate-500 sm:block">
            Bridging India&apos;s Skills Today with Tomorrow&apos;s Workforce Demand
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
            statusStyles[apiStatus] || statusStyles.checking
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              apiStatus === 'online'
                ? 'bg-emerald-500'
                : apiStatus === 'offline'
                ? 'bg-amber-500'
                : 'bg-slate-400'
            }`}
          />
          {statusLabel[apiStatus] || statusLabel.checking}
        </span>

        <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 md:flex">
          <ShieldCheck className="h-4 w-4 text-nexus-navy" />
          <span>Planner Shell (RBAC Pending)</span>
        </div>

        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Login View</span>
        </Link>
      </div>
    </header>
  );
}
