import { NavLink } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LogOut } from 'lucide-react';
import { NAV_GROUPS } from '../../routes/navigation.js';
import { BrandLogo } from '../ui/BrandLogo.jsx';

export function SidebarContent({ collapsed = false, onToggleCollapse, onNavigate, onLogoutClick }) {
  return (
    <div className="flex flex-col h-full bg-nexus-sidebar text-slate-300 select-none">
      <div className={`h-16 flex items-center border-b border-white/10 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        <BrandLogo collapsed={collapsed} theme="dark" />
        {onToggleCollapse && !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-nexus-sidebar-hover transition-colors"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {onToggleCollapse && collapsed && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-nexus-sidebar-hover transition-colors"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto nexus-scrollbar px-2.5 py-4 space-y-5" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <div className="px-2.5 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {group.label}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={onNavigate}
                      title={collapsed ? `${item.label}${item.upcoming ? ' (Day 11)' : ''}` : undefined}
                      className={({ isActive }) =>
                        `group relative flex items-center gap-2 rounded-md text-[13px] font-medium transition-colors duration-150 ${
                          collapsed ? 'justify-center p-2.5' : 'px-2.5 py-2'
                        } ${
                          isActive
                            ? 'bg-nexus-sidebar-active text-white'
                            : item.upcoming
                            ? 'text-slate-400 hover:text-slate-200 hover:bg-nexus-sidebar-hover/70'
                            : 'text-slate-300 hover:text-white hover:bg-nexus-sidebar-hover'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span
                              className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-nexus-intelligence"
                              aria-hidden="true"
                            />
                          )}
                          <Icon
                            className={`h-4 w-4 shrink-0 ${isActive ? 'text-teal-300' : item.upcoming ? 'text-slate-500' : 'text-slate-400 group-hover:text-slate-200'}`}
                            aria-hidden="true"
                          />
                          {!collapsed && (
                            <span className="truncate flex-1">{item.label}</span>
                          )}
                          {!collapsed && item.upcoming && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/5 text-slate-400 border border-white/10">
                              Soon
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-2.5">
        <button
          type="button"
          onClick={onLogoutClick}
          title={collapsed ? 'Sign out' : undefined}
          className={`w-full flex items-center gap-2.5 rounded-md text-sm font-medium text-slate-300 hover:text-white hover:bg-nexus-sidebar-hover transition-colors ${collapsed ? 'justify-center p-2.5' : 'px-2.5 py-2'}`}
        >
          <LogOut className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );
}

export function Sidebar({ collapsed, onToggleCollapse, onLogoutClick }) {
  return (
    <aside
      className={`hidden lg:flex lg:flex-col shrink-0 h-screen sticky top-0 transition-[width] duration-200 ${collapsed ? 'w-[68px]' : 'w-[268px]'}`}
    >
      <SidebarContent
        collapsed={collapsed}
        onToggleCollapse={onToggleCollapse}
        onLogoutClick={onLogoutClick}
      />
    </aside>
  );
}
