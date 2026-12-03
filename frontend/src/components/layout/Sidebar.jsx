import { NavLink } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  FileSpreadsheet,
  LayoutDashboard,
  Lightbulb,
  MapPin,
  TrendingUp,
  X
} from 'lucide-react';

export const NAV_ITEMS = [
  { to: '/dashboard', label: 'National Overview', icon: LayoutDashboard },
  { to: '/districts', label: 'State & District Analytics', icon: MapPin },
  { to: '/sectors', label: 'Sector & Trade Analytics', icon: BarChart3 },
  { to: '/forecasts', label: 'Skill Demand Forecasts', icon: TrendingUp },
  { to: '/alerts', label: 'Shortage & Oversupply Alerts', icon: AlertTriangle },
  { to: '/recommendations', label: 'Capacity Recommendations', icon: Lightbulb },
  { to: '/reports', label: 'Reports & Exports', icon: FileSpreadsheet },
  { to: '/system-health', label: 'System Health', icon: Activity }
];

export default function Sidebar({ isOpen, onClose }) {
  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-20 bg-slate-900/50 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-72 flex-col bg-nexus-navy text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div>
            <span className="text-base font-bold tracking-wide text-white">NEXUS LMIS</span>
            <p className="text-[11px] text-slate-300">MSDE • NCVET Planning Suite</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-nexus-navy-light text-white shadow-sm ring-1 ring-white/15'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4 text-xs text-slate-300">
          <p className="font-semibold text-white">Day 1 Foundation Shell</p>
          <p className="mt-1 text-slate-400">
            Analytics modules unlock progressively across the 20-day roadmap.
          </p>
        </div>
      </aside>
    </>
  );
}
