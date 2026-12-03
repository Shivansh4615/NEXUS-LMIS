import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopNav from './TopNav';
import { fetchApiHealth } from '../../services/apiClient';

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState('checking');
  const [healthPayload, setHealthPayload] = useState(null);

  useEffect(() => {
    let mounted = true;

    async function checkHealth() {
      try {
        const data = await fetchApiHealth();
        if (mounted) {
          setApiStatus(data?.status === 'ok' ? 'online' : 'offline');
          setHealthPayload(data);
        }
      } catch {
        if (mounted) {
          setApiStatus('offline');
          setHealthPayload(null);
        }
      }
    }

    checkHealth();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav onMenuClick={() => setSidebarOpen(true)} apiStatus={apiStatus} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet context={{ apiStatus, healthPayload }} />
        </main>
      </div>
    </div>
  );
}
