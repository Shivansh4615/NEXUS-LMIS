import { useOutletContext } from 'react-router-dom';

export default function SectionPlaceholderPage({ title, description, scheduledPhase, showHealth }) {
  const { apiStatus, healthPayload } = useOutletContext() || {};

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-600">{description}</p>
          </div>
          <span className="inline-flex w-fit items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-nexus-navy">
            {scheduledPhase}
          </span>
        </div>

        {showHealth && (
          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-800">
              API Gateway Live Probe ({apiStatus})
            </h3>
            <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">
              {healthPayload
                ? JSON.stringify(healthPayload, null, 2)
                : 'API Gateway unreachable. Start backend/api-gateway on port 5000 to inspect live status.'}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
