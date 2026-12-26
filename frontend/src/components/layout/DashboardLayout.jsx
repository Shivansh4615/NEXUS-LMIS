import { Suspense, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { ConfirmDialog, PageLoader } from '../feedback/Feedback.jsx';
import { Sidebar } from './Sidebar.jsx';
import { MobileDrawer, TopNav } from './TopNav.jsx';

export function DashboardLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
      setConfirmLogout(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-nexus-canvas text-nexus-text">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onLogoutClick={() => setConfirmLogout(true)}
      />

      <MobileDrawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onLogoutClick={() => setConfirmLogout(true)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopNav
          onOpenMobileMenu={() => setMobileOpen(true)}
          onLogoutClick={() => setConfirmLogout(true)}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <ConfirmDialog
        open={confirmLogout}
        title="Sign out of NEXUS LMIS?"
        message="Your in-memory session token and cached analytics state will be cleared, and your refresh session cookie will be revoked."
        confirmLabel="Sign out"
        loading={loggingOut}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
}
