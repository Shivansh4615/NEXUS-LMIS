import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchDeepHealth } from '../services/lmisService.js';
import { formatRoleLabel } from '../utils/formatters.js';
import { PageHeader } from '../components/dashboard/DashboardWidgets.jsx';
import { ConfirmDialog } from '../components/feedback/Feedback.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Badge, Card } from '../components/ui/Primitives.jsx';

export function SettingsPage() {
  const { user, permissions, logout } = useAuth();
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const healthQuery = useQuery({
    queryKey: ['deep-health'],
    queryFn: ({ signal }) => fetchDeepHealth(signal),
    staleTime: 60 * 1000
  });

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="Account & Settings"
        subtitle="Authenticated session identity, server-enforced RBAC permissions, and API Gateway connectivity."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-nexus-text">Account Profile</h2>
              <p className="text-xs text-nexus-muted mt-0.5">Access token is held strictly in memory; refresh cookie is HttpOnly.</p>
            </div>
            <Badge variant="primary">{formatRoleLabel(user?.role)}</Badge>
          </div>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-nexus-muted">Name</dt>
              <dd className="font-medium text-nexus-text">{user?.name || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-nexus-muted">Email</dt>
              <dd className="font-medium text-nexus-text">{user?.email || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4 pb-1">
              <dt className="text-nexus-muted">Role</dt>
              <dd className="font-medium text-nexus-text">{formatRoleLabel(user?.role)}</dd>
            </div>
          </dl>

          <div className="mt-4 pt-4 border-t border-nexus-border">
            <div className="text-xs font-semibold text-nexus-text mb-2 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-nexus-intelligence" aria-hidden="true" />
              Server-Assigned Permissions
            </div>
            <div className="flex flex-wrap gap-1.5">
              {permissions.length > 0 ? (
                permissions.map((perm) => (
                  <Badge key={perm} variant="neutral">{perm}</Badge>
                ))
              ) : (
                <span className="text-xs text-nexus-muted">No explicit permissions listed.</span>
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-nexus-border">
            <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out & Clear Session
            </Button>
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-nexus-text mb-1">System Connectivity</h2>
          <p className="text-xs text-nexus-muted mb-4">
            Same-origin <code>/api/health?deep=true</code> snapshot from API Gateway.
          </p>
          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-nexus-muted">API Gateway</dt>
              <dd><Badge variant={healthQuery.data?.status === 'ok' ? 'success' : 'warning'}>{healthQuery.data?.status || (healthQuery.isLoading ? 'Checking…' : 'Unavailable')}</Badge></dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-nexus-muted">Intelligence Service</dt>
              <dd><Badge variant={healthQuery.data?.dependencies?.intelligenceService?.status === 'up' ? 'success' : 'warning'}>{healthQuery.data?.dependencies?.intelligenceService?.status || '—'}</Badge></dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-nexus-muted">Redis Cache</dt>
              <dd><Badge variant={healthQuery.data?.dependencies?.redis?.status === 'up' ? 'success' : 'warning'}>{healthQuery.data?.dependencies?.redis?.status || '—'}</Badge></dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-nexus-muted">Kafka Broker</dt>
              <dd><Badge variant={healthQuery.data?.dependencies?.kafka?.status === 'up' ? 'success' : 'warning'}>{healthQuery.data?.dependencies?.kafka?.status || '—'}</Badge></dd>
            </div>
          </dl>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Sign out of NEXUS LMIS?"
        message="This revokes your active refresh session cookie and clears in-memory auth and cached data."
        confirmLabel="Sign out"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}

export default SettingsPage;
