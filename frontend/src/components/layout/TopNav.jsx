import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, ChevronDown, LogOut, Menu, Settings, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { ROUTE_META } from '../../routes/navigation.js';
import { fetchAlerts } from '../../services/lmisService.js';
import { formatRoleLabel } from '../../utils/formatters.js';
import { FreshnessBadge } from '../dashboard/DashboardWidgets.jsx';
import { SidebarContent } from './Sidebar.jsx';

export function TopNav({ onOpenMobileMenu, onLogoutClick, lastUpdatedAt }) {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const meta = ROUTE_META[location.pathname] || { title: 'Dashboard', section: 'NEXUS LMIS' };

  const alertsCountQuery = useQuery({
    queryKey: ['topbar-alerts-count'],
    queryFn: ({ signal }) => fetchAlerts({ limit: 1 }, signal),
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000
  });

  const totalAlerts = alertsCountQuery.data?.data?.summary?.totalAlerts;

  useEffect(() => {
    function handleOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const initials = (user?.name || user?.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-nexus-border px-4 sm:px-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-md text-nexus-muted hover:text-nexus-text hover:bg-slate-100"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-[11px] text-nexus-muted">
            <span>{meta.section}</span>
            <span aria-hidden="true">/</span>
            <span className="text-nexus-text font-medium truncate">{meta.title}</span>
          </nav>
          <div className="text-sm font-semibold text-nexus-text truncate sm:hidden">{meta.title}</div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <div className="hidden md:block">
          <FreshnessBadge generatedAt={lastUpdatedAt || alertsCountQuery.data?.meta?.generatedAt} />
        </div>

        <Link
          to="/alerts"
          aria-label={typeof totalAlerts === 'number' ? `${totalAlerts} indicator alerts` : 'Alerts console'}
          title="Pilot indicator alerts (non-verified heuristic indicators)"
          className="relative p-2 rounded-md text-nexus-muted hover:text-nexus-text hover:bg-slate-100 transition-colors"
        >
          <Bell className="h-4.5 w-4.5" aria-hidden="true" />
          {typeof totalAlerts === 'number' && totalAlerts > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-amber-600 text-white text-[10px] font-semibold tabular-nums">
              {totalAlerts > 99 ? '99+' : totalAlerts}
            </span>
          )}
        </Link>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="flex items-center gap-2 rounded-md py-1 px-1.5 hover:bg-slate-100 transition-colors"
          >
            <div className="h-8 w-8 rounded-full bg-nexus-sidebar text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <div className="text-xs font-semibold text-nexus-text max-w-[140px] truncate">
                {user?.name || 'Authenticated User'}
              </div>
              <div className="text-[11px] text-nexus-muted">{formatRoleLabel(user?.role)}</div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-nexus-muted hidden sm:block" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-56 rounded-lg bg-white border border-nexus-border shadow-lg py-1.5 z-40"
            >
              <div className="px-3 py-2 border-b border-nexus-border">
                <div className="text-xs font-semibold text-nexus-text truncate">{user?.name}</div>
                <div className="text-[11px] text-nexus-muted truncate">{user?.email}</div>
                <div className="text-[10px] font-medium text-nexus-primary mt-1 uppercase tracking-wide">
                  {formatRoleLabel(user?.role)}
                </div>
              </div>
              <Link
                to="/settings"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-xs text-nexus-text hover:bg-slate-50"
              >
                <Settings className="h-3.5 w-3.5 text-nexus-muted" aria-hidden="true" />
                Account & Settings
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onLogoutClick();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-nexus-danger hover:bg-red-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export function MobileDrawer({ open, onClose, onLogoutClick }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Mobile navigation">
      <div
        className="fixed inset-0 bg-slate-950/60"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-72 max-w-[82vw] h-full shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="absolute top-3.5 right-3 z-20 p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
        <SidebarContent
          collapsed={false}
          onNavigate={onClose}
          onLogoutClick={() => {
            onClose();
            onLogoutClick();
          }}
        />
      </div>
    </div>
  );
}
